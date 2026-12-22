// Account dashboard: member pass, profile photo, tickets, replies, account delete.
import { auth, db, isConfigured } from "./firebase.js";
import {
  onAuthStateChanged, signOut, updateProfile, deleteUser,
  sendEmailVerification, EmailAuthProvider, reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  query, where, serverTimestamp, runTransaction, writeBatch, onSnapshot
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { allocateMemberNo } from "./pass.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let isStaff = false;
let canManageRoles = false;
let tickets = [];
let activeId = null;
let ticketFilter = "all";
let threadUnsub = null;
let ticketsUnsub = null;
let chatUnsub = null;
let chatMessages = [];
let broadcastUnsub = null;
let broadcastData = null;
let openReplyId = null;
const replyDraft = { postId: null, text: "" };
let profile = { displayName: "", email: "", avatar: "", memberNo: "", role: "member", createdAt: null };

const STATUS_BADGE = { open: "badge-open", answered: "badge-answered", closed: "badge-closed" };

const ROLE_INFO = {
  owner: { label: "Owner Pass", badge: "Owner", cls: "role-owner" },
  admin: { label: "Admin Pass", badge: "Admin", cls: "role-admin" },
  moderator: { label: "Moderator Pass", badge: "Moderator", cls: "role-moderator" },
  "vip+": { label: "VIP+ Pass", badge: "VIP+", cls: "role-vip-plus" },
  vip: { label: "VIP Pass", badge: "VIP", cls: "role-vip" },
  team: { label: "Team Pass", badge: "Team", cls: "role-team" },
  member: { label: "Member Pass", badge: "Member", cls: "role-member" }
};
const ROLE_OPTIONS = ["member", "team", "vip", "vip+", "moderator", "admin"];
const ROLE_CLASSES = ["role-owner", "role-admin", "role-moderator", "role-vip-plus", "role-vip", "role-team", "role-member"];

function roleInfo(role) {
  return ROLE_INFO[role] || ROLE_INFO.member;
}

/* ---------- Helpers ---------- */
function tsMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  return 0;
}

function formatDate(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

// A pending server timestamp reads as 0 in the same session. Treat it as the newest value.
function tsNewest(v) {
  return tsMillis(v) || Number.MAX_SAFE_INTEGER;
}

function showMsg(el, text, kind = "") {
  el.textContent = text;
  el.className = "form-msg" + (kind ? " " + kind : "");
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function toast(text) {
  document.querySelectorAll(".toast").forEach((n) => n.remove());
  const t = el("div", "toast", text);
  document.body.appendChild(t);
  setTimeout(() => {
    t.classList.add("out");
    setTimeout(() => t.remove(), 320);
  }, 2600);
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "F";
  return parts.slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

function renderAvatar(node, avatar, name) {
  node.innerHTML = "";
  if (avatar) {
    const img = document.createElement("img");
    img.src = avatar;
    img.alt = "";
    node.appendChild(img);
  } else {
    node.textContent = initials(name);
  }
}

/* ---------- Auth gate ---------- */
// When the page comes back from the browser back/forward cache, load it fresh.
// This makes the login check run again, so no old dashboard stays on screen.
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});

if (!isConfigured) {
  $("dashMain").hidden = false;
  $("configNotice").classList.remove("hidden");
  $("whoami").textContent = "Not available right now.";
  $("dashGrid").classList.add("hidden");
  $("chatPanel").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
} else {
  onAuthStateChanged(auth, async (user) => {
    // No login: go to the login page. The dashboard stays hidden.
    if (!user) {
      location.href = "login.html";
      return;
    }
    currentUser = user;

    // A member removed by the Owner cannot use the site.
    // If the check fails, stop here (fail closed) and ask the member to log in again.
    try {
      const removedSnap = await getDoc(doc(db, "removed", user.uid));
      if (removedSnap.exists()) {
        await signOut(auth);
        location.href = "login.html?removed=1";
        return;
      }
    } catch (err) {
      console.error("Removed check failed:", err);
      try { await signOut(auth); } catch (e) { console.error(e); }
      location.href = "login.html?check=1";
      return;
    }

    try {
      await loadProfile();
    } catch (err) {
      console.error("Profile load failed:", err);
      profile = {
        displayName: user.displayName || user.email,
        email: user.email,
        avatar: "",
        memberNo: "",
        role: "member",
        createdAt: null
      };
      showMsg($("profileMsg"), "Could not load your profile. Please try again later.", "error");
    }

    // The login is checked and the profile is loaded: show the dashboard now.
    $("dashMain").hidden = false;

    applyRole();
    renderHeader();
    renderPass();
    renderProfile();

    // Ask for email verification until the address is confirmed.
    const verifyBox = $("verifyNotice");
    if (verifyBox) verifyBox.classList.toggle("hidden", !!user.emailVerified);

    // Remember the last login for the Owner's account list.
    try {
      await updateDoc(doc(db, "users", user.uid), { lastLoginAt: serverTimestamp() });
    } catch (err) {
      console.error("Last login update failed:", err);
    }

    if (canManageRoles) {
      $("membersPanel").classList.remove("hidden");
      loadMembers();
    }
    await loadTickets();
    watchTickets();
    watchChat();
    watchBroadcast();
  });
}

async function loadProfile() {
  const user = currentUser;
  const ref = doc(db, "users", user.uid);
  const ownerRef = doc(db, "meta", "owner");

  // Finish setup for accounts that have no profile or no member pass yet.
  // A member pass is kept only when the number is saved under this account in "passes".
  // A missing number, or a number that belongs to another account, is replaced with a new free number.
  // The same transaction also claims Owner for the first account when it is free.
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const ownerSnap = await tx.get(ownerRef);
    const existing = snap.exists() ? snap.data() : null;
    const name = (existing && existing.displayName) || user.displayName || (user.email || "").split("@")[0];

    const fresh = { displayName: name, email: user.email, createdAt: serverTimestamp(), role: "member" };
    const updates = {};

    if (existing && !existing.displayName) updates.displayName = name;

    // Check that the current pass number really belongs to this account.
    let passIsMine = false;
    if (existing && typeof existing.memberNo === "string" && /^[0-9A-F]{8}$/.test(existing.memberNo)) {
      const passSnap = await tx.get(doc(db, "passes", existing.memberNo));
      passIsMine = passSnap.exists() && passSnap.data().uid === user.uid;
    }

    // No pass yet, or a number that is not saved for this account: take the next free number.
    // allocateMemberNo also reserves the number and moves the counter up.
    if (!passIsMine) {
      const memberNo = await allocateMemberNo(tx, user.uid);
      if (!existing) fresh.memberNo = memberNo;
      else updates.memberNo = memberNo;
    }

    // The first account that opens the dashboard becomes the Owner.
    if (!ownerSnap.exists()) {
      tx.set(ownerRef, { uid: user.uid, email: user.email || "", createdAt: serverTimestamp() });
      if (!existing) fresh.role = "owner";
      else updates.role = "owner";
    }

    if (!existing) {
      tx.set(ref, fresh);
    } else if (Object.keys(updates).length) {
      tx.update(ref, updates);
    }
  });

  const snap = await getDoc(ref);
  const data = snap.exists() ? snap.data() : {};
  profile = {
    displayName: data.displayName || user.displayName || user.email,
    email: user.email,
    avatar: data.avatar || "",
    memberNo: data.memberNo || "",
    role: data.role || "member",
    createdAt: data.createdAt || null
  };
}

function applyRole() {
  const role = profile.role;
  isStaff = ["owner", "admin", "moderator"].includes(role);
  canManageRoles = ["owner", "admin"].includes(role);

  $("roleBadge").textContent = roleInfo(role).badge;
  $("roleBadge").className = "badge badge-" + roleInfo(role).cls;
  $("staffControls").classList.toggle("hidden", !isStaff);

  // Only the Owner and Admin write or delete the broadcast news.
  const bForm = $("broadcastForm");
  if (bForm) bForm.classList.toggle("hidden", !canManageRoles);
  const bFoot = $("broadcastFoot");
  if (bFoot) bFoot.classList.toggle("hidden", !canManageRoles);
}

function renderHeader() {
  $("whoami").textContent = `${profile.displayName} · ${profile.email}`;
  renderAvatar($("headAvatar"), profile.avatar, profile.displayName);
}

function renderPass() {
  const info = roleInfo(profile.role);
  const card = $("passCard");
  card.classList.remove(...ROLE_CLASSES);
  card.classList.add(info.cls);
  $("passLabel").textContent = info.label;
  $("passHex").textContent = profile.memberNo || "--------";
  $("passName").textContent = String(profile.displayName || "MEMBER").toUpperCase();
  const ms = tsMillis(profile.createdAt);
  $("passSince").textContent = ms
    ? "Member since " + new Date(ms).toLocaleDateString([], { month: "short", year: "numeric" })
    : "";
}

function renderProfile() {
  $("displayName").value = profile.displayName;
  renderAvatar($("profileAvatar"), profile.avatar, profile.displayName);
  const chatMe = $("chatMe");
  if (chatMe) renderAvatar(chatMe, profile.avatar, profile.displayName);
  $("removeAvatarBtn").classList.toggle("hidden", !profile.avatar);
}

async function logout() {
  if (isConfigured) await signOut(auth);
  location.href = "index.html";
}

// Resend the verification link.
const resendVerifyBtn = $("resendVerifyBtn");
if (resendVerifyBtn) {
  resendVerifyBtn.addEventListener("click", async () => {
    if (!currentUser || !isConfigured) return;
    resendVerifyBtn.disabled = true;
    try {
      await sendEmailVerification(currentUser);
      toast("Verification email sent. Check your inbox.");
    } catch (err) {
      console.error(err);
      toast("Could not send the email. Try again later.");
    }
    resendVerifyBtn.disabled = false;
  });
}

$("logoutBtn").addEventListener("click", logout);
$("logoutLink").addEventListener("click", (e) => {
  e.preventDefault();
  logout();
});

// Copy the member pass code (for example 0x00000001) to the clipboard.
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (err) {
    console.error(err);
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (err) {
    console.error(err);
    return false;
  }
}

const copyPassBtn = $("copyPassBtn");
if (copyPassBtn) {
  copyPassBtn.addEventListener("click", async () => {
    if (!profile.memberNo) {
      toast("Your pass code is not ready yet.");
      return;
    }
    const ok = await copyText("0x" + profile.memberNo);
    if (!ok) {
      toast("Could not copy the code.");
      return;
    }
    copyPassBtn.textContent = "Copied";
    copyPassBtn.classList.add("copied");
    toast("Pass code copied.");
    setTimeout(() => {
      copyPassBtn.textContent = "Copy";
      copyPassBtn.classList.remove("copied");
    }, 1600);
  });
}

/* ---------- Member roles (Owner and Admin) ---------- */
let membersCache = [];

// Sorting order for the member list: Owner first, then down to Member, then by name.
const ROLE_RANK = { owner: 0, admin: 1, moderator: 2, "vip+": 3, vip: 4, team: 5, member: 6 };

async function loadMembers() {
  const list = $("memberList");
  try {
    const snap = await getDocs(collection(db, "users"));
    membersCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    membersCache.sort((a, b) => {
      const ra = ROLE_RANK[a.role] ?? 9;
      const rb = ROLE_RANK[b.role] ?? 9;
      if (ra !== rb) return ra - rb;
      return String(a.displayName || "").localeCompare(String(b.displayName || ""), undefined, { sensitivity: "base" });
    });
    renderMembers();
  } catch (err) {
    console.error(err);
    list.innerHTML = "";
    list.appendChild(el("p", "empty", "Could not load members. Please try again later."));
  }
}

function assignableRoles(target, myRole) {
  if (myRole === "owner") return ROLE_OPTIONS.slice();
  if (["owner", "admin"].includes(target.role || "member")) return [];
  return ROLE_OPTIONS.filter((r) => r !== "admin");
}

// Search by member code (with or without 0x), display name or email.
function memberMatches(u, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  const code = String(u.memberNo || "").toLowerCase();
  const qCode = q.replace(/^0x/, "").replace(/[\s-]/g, "");
  if (qCode && code.includes(qCode)) return true;
  if (String(u.displayName || "").toLowerCase().includes(q)) return true;
  if (String(u.email || "").toLowerCase().includes(q)) return true;
  return false;
}

function renderMembers() {
  const list = $("memberList");
  const query = $("memberSearch") ? $("memberSearch").value : "";
  const users = membersCache.filter((u) => memberMatches(u, query));

  const count = $("membersCount");
  if (count) {
    const n = membersCache.length;
    count.textContent = `${n} ${n === 1 ? "account" : "accounts"} · open to manage roles`;
  }

  list.innerHTML = "";
  if (!membersCache.length) {
    list.appendChild(el("p", "empty", "No members yet."));
    return;
  }
  if (!users.length) {
    list.appendChild(el("p", "empty", `No member matches "${query.trim()}".`));
    return;
  }

  for (const u of users) {
    const currentRole = ROLE_INFO[u.role] ? u.role : "member";
    const row = el("div", "member-row" + (u.id === currentUser.uid ? " self" : ""));

    // Who: avatar, name and email.
    const who = el("div", "member-who");
    const avatar = el("div", "avatar");
    renderAvatar(avatar, u.avatar || "", u.displayName || u.email || "?");
    who.appendChild(avatar);
    const info = el("div", "member-info");
    info.appendChild(el("strong", "", (u.displayName || "Member") + (u.id === currentUser.uid ? " (you)" : "")));
    info.appendChild(el("span", "", u.email || "No email"));
    who.appendChild(info);
    row.appendChild(who);

    // Pass code.
    const passCell = el("div", "member-cell");
    passCell.appendChild(el("span", "cell-label", "Pass"));
    passCell.appendChild(el("span", "member-code", "0x" + (u.memberNo || "--------")));
    row.appendChild(passCell);

    // Last login.
    const lastMs = tsMillis(u.lastLoginAt);
    const lastCell = el("div", "member-cell");
    lastCell.appendChild(el("span", "cell-label", "Last login"));
    lastCell.appendChild(el("span", "", lastMs ? formatDate(lastMs) : "Not seen yet"));
    row.appendChild(lastCell);

    // Join date.
    const joinedMs = tsMillis(u.createdAt);
    const joinedCell = el("div", "member-cell");
    joinedCell.appendChild(el("span", "cell-label", "Joined"));
    joinedCell.appendChild(el("span", "", joinedMs ? formatDate(joinedMs) : "—"));
    row.appendChild(joinedCell);

    // Controls: custom role dropdown, plus Remove for the Owner.
    const controls = el("div", "member-controls");
    const allowed = assignableRoles(u, profile.role);
    const locked = u.id === currentUser.uid || allowed.length === 0;
    const options = locked ? [currentRole] : allowed;

    const roleWrap = el("div", "role-select");
    const trigger = el("button", "role-btn");
    trigger.type = "button";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    trigger.setAttribute("aria-label", "Role for " + (u.displayName || "member"));
    trigger.appendChild(el("span", "badge badge-" + roleInfo(currentRole).cls, roleInfo(currentRole).badge));
    if (locked) {
      trigger.disabled = true;
      trigger.title = u.id === currentUser.uid ? "You cannot change your own role." : "Only the Owner can change this role.";
    } else {
      const chev = el("span", "role-chev");
      chev.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
      trigger.appendChild(chev);
    }
    roleWrap.appendChild(trigger);

    if (!locked) {
      const menu = el("div", "role-menu hidden");
      menu.setAttribute("role", "listbox");
      menu.setAttribute("aria-label", "Roles");
      for (const r of options) {
        const opt = el("button", "role-opt" + (r === currentRole ? " selected" : ""));
        opt.type = "button";
        opt.setAttribute("role", "option");
        opt.setAttribute("aria-selected", String(r === currentRole));
        opt.appendChild(el("span", "badge badge-" + roleInfo(r).cls, roleInfo(r).badge));
        if (r === currentRole) opt.appendChild(el("span", "role-check", "✓"));
        opt.addEventListener("click", async (e) => {
          e.stopPropagation();
          closeAllRoleMenus();
          if (r === currentRole) return;
          try {
            await updateDoc(doc(db, "users", u.id), { role: r });
            toast(`Role updated for ${u.displayName || "member"}.`);
          } catch (err) {
            console.error(err);
            toast("Could not change the role.");
          }
          await loadMembers();
        });
        menu.appendChild(opt);
      }
      roleWrap.appendChild(menu);
      trigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = !menu.classList.contains("hidden");
        closeAllRoleMenus();
        if (!isOpen) {
          menu.classList.remove("hidden");
          trigger.setAttribute("aria-expanded", "true");
          roleWrap.classList.add("open");
        }
      });
    }
    controls.appendChild(roleWrap);

    if (profile.role === "owner" && u.id !== currentUser.uid) {
      const delBtn = el("button", "btn btn-danger btn-sm member-delete", "Remove");
      delBtn.type = "button";
      delBtn.title = "Delete this account and block its login";
      delBtn.addEventListener("click", () => removeMember(u, delBtn));
      controls.appendChild(delBtn);
    }

    row.appendChild(controls);
    list.appendChild(row);
  }
}

// Search box: filter while typing and on the Search button.
(function initMemberSearch() {
  const form = $("memberSearchForm");
  const input = $("memberSearch");
  if (!form || !input) return;
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    renderMembers();
  });
  input.addEventListener("input", () => renderMembers());
})();

// Close any open role dropdown.
function closeAllRoleMenus() {
  document.querySelectorAll(".role-menu").forEach((m) => m.classList.add("hidden"));
  document.querySelectorAll(".role-btn").forEach((b) => {
    if (!b.disabled) b.setAttribute("aria-expanded", "false");
  });
  document.querySelectorAll(".role-select.open").forEach((w) => w.classList.remove("open"));
}
document.addEventListener("click", (e) => {
  if (!e.target.closest || !e.target.closest(".role-select")) closeAllRoleMenus();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAllRoleMenus();
});

// The Manage members panel starts small and opens on click.
(function initMembersToggle() {
  const btn = $("membersToggle");
  const body = $("membersBody");
  const label = $("membersToggleLabel");
  if (!btn || !body) return;
  btn.addEventListener("click", () => {
    const open = body.classList.toggle("hidden") === false;
    btn.setAttribute("aria-expanded", String(open));
    if (label) label.textContent = open ? "Close" : "Open";
  });
})();

// Owner removes another member: delete the profile, tickets and replies now, then block the login.
async function removeMember(u, btn) {
  const label = u.displayName || u.email || "this member";
  if (!window.confirm(`Remove ${label}? This deletes the profile, tickets and replies now and blocks this login.`)) return;

  btn.disabled = true;
  try {
    // Tickets and replies of this member. The Owner can read all tickets.
    const allTickets = await getDocs(collection(db, "tickets"));
    for (const t of allTickets.docs) {
      const ticketAuthor = t.data().authorId;
      const rSnap = await getDocs(collection(db, "tickets", t.id, "replies"));
      for (const r of rSnap.docs) {
        if (ticketAuthor === u.id || r.data().authorId === u.id) await deleteDoc(r.ref);
      }
      if (ticketAuthor === u.id) await deleteDoc(t.ref);
    }

    // Chat messages and replies of this member.
    const chatSnap = await getDocs(collection(db, "chat"));
    for (const m of chatSnap.docs) {
      if (m.data().authorId === u.id) await deleteDoc(m.ref);
    }

    // Block the login, then delete the profile. The member pass number stays taken in "passes".
    await setDoc(doc(db, "removed", u.id), { at: serverTimestamp(), by: currentUser.uid });
    await deleteDoc(doc(db, "users", u.id));
    toast(`${label} was removed.`);
  } catch (err) {
    console.error(err);
    toast("Could not remove this member. Please try again later.");
  }
  await loadMembers();
}

/* ---------- Profile photo ---------- */
// Shrink the photo to a small square JPEG so it fits in the free Firestore tier.
function resizeImage(file, size) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const side = Math.min(img.width, img.height);
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the image."));
    };
    img.src = url;
  });
}

$("avatarInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file || !currentUser) return;
  const msg = $("profileMsg");

  if (!file.type.startsWith("image/")) {
    showMsg(msg, "Choose an image file (JPG or PNG).", "error");
    e.target.value = "";
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    showMsg(msg, "The image is too big. Use an image below 8 MB.", "error");
    e.target.value = "";
    return;
  }

  try {
    showMsg(msg, "Saving photo...", "info");
    const dataUrl = await resizeImage(file, 256);
    await updateDoc(doc(db, "users", currentUser.uid), { avatar: dataUrl });
    profile.avatar = dataUrl;
    renderHeader();
    renderProfile();
    showMsg(msg, "Photo updated.", "ok");
    toast("Profile photo updated.");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not save the photo. Try again.", "error");
  }
  e.target.value = "";
});

$("removeAvatarBtn").addEventListener("click", async () => {
  if (!currentUser || !profile.avatar) return;
  const msg = $("profileMsg");
  try {
    await updateDoc(doc(db, "users", currentUser.uid), { avatar: "" });
    profile.avatar = "";
    renderHeader();
    renderProfile();
    showMsg(msg, "Photo removed.", "ok");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not remove the photo. Try again.", "error");
  }
});

$("saveProfileBtn").addEventListener("click", async () => {
  if (!currentUser) return;
  const msg = $("profileMsg");
  const name = $("displayName").value.trim();

  if (name.length < 2 || name.length > 32) {
    showMsg(msg, "The display name must have 2 to 32 characters.", "error");
    return;
  }

  $("saveProfileBtn").disabled = true;
  try {
    await updateProfile(currentUser, { displayName: name });
    await updateDoc(doc(db, "users", currentUser.uid), { displayName: name });
    profile.displayName = name;
    renderHeader();
    renderPass();
    renderProfile();
    showMsg(msg, "Name saved.", "ok");
    toast("Display name saved.");
    await loadTickets();
    if (activeId) await openTicket(activeId);
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not save the name. Try again.", "error");
  } finally {
    $("saveProfileBtn").disabled = false;
  }
});

/* ---------- Member pass tilt ---------- */
(function initPassTilt() {
  const pass = $("passCard");
  if (!pass) return;
  pass.addEventListener("mousemove", (e) => {
    const r = pass.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    pass.style.transform = `perspective(700px) rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg)`;
  });
  pass.addEventListener("mouseleave", () => {
    pass.style.transform = "";
  });
})();

/* ---------- Delete account (instant) ---------- */
function openDeleteModal() {
  $("deletePassword").value = "";
  showMsg($("deleteMsg"), "");
  $("confirmDeleteBtn").disabled = false;
  $("deleteModal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  setTimeout(() => $("deletePassword").focus(), 60);
}

function closeDeleteModal() {
  $("deleteModal").classList.add("hidden");
  document.body.style.overflow = "";
}

$("openDeleteBtn").addEventListener("click", openDeleteModal);
$("cancelDeleteBtn").addEventListener("click", closeDeleteModal);
$("deleteModal").addEventListener("click", (e) => {
  if (e.target === $("deleteModal")) closeDeleteModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("deleteModal").classList.contains("hidden")) closeDeleteModal();
});

async function deleteAccount(password) {
  const uid = currentUser.uid;

  // 1. Confirm the password (Firebase asks for a fresh login before delete).
  const cred = EmailAuthProvider.credential(currentUser.email, password);
  await reauthenticateWithCredential(currentUser, cred);

  // 2. Delete tickets and replies.
  //    Members see only their own tickets. Staff see all tickets, so their replies on other tickets go too.
  const ticketsSnap = isStaff
    ? await getDocs(collection(db, "tickets"))
    : await getDocs(query(collection(db, "tickets"), where("authorId", "==", uid)));

  for (const t of ticketsSnap.docs) {
    const ownTicket = t.data().authorId === uid;
    const repliesSnap = await getDocs(collection(db, "tickets", t.id, "replies"));
    for (const r of repliesSnap.docs) {
      if (ownTicket || r.data().authorId === uid) await deleteDoc(r.ref);
    }
    if (ownTicket) await deleteDoc(t.ref);
  }

  // 2b. Team chat messages and replies written by this account.
  const chatSnap = await getDocs(query(collection(db, "chat"), where("authorId", "==", uid)));
  for (const m of chatSnap.docs) await deleteDoc(m.ref);

  // 3. When the Owner leaves, free the Owner spot so the next account can claim it.
  //    This is best effort: a blocked step here must not stop the account deletion.
  if (profile.role === "owner") {
    try {
      await deleteDoc(doc(db, "meta", "owner"));
    } catch (err) {
      console.error("Owner hand-over failed:", err);
    }
  }

  // 4. Delete the profile and the login account.
  //    The member pass document stays in "passes", so the number stays taken.
  await deleteDoc(doc(db, "users", uid));
  await deleteUser(currentUser);
}

$("deleteForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const password = $("deletePassword").value;
  const msg = $("deleteMsg");
  const btn = $("confirmDeleteBtn");

  if (!password) {
    showMsg(msg, "Enter your password.", "error");
    return;
  }

  btn.disabled = true;
  showMsg(msg, "Deleting your account...", "info");

  try {
    await deleteAccount(password);
    location.href = "index.html?deleted=1";
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    const code = err && err.code;
    if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
      showMsg(msg, "Wrong password. Your account was not deleted.", "error");
    } else if (code === "auth/too-many-requests") {
      showMsg(msg, "Too many tries. Wait a minute and try again.", "error");
    } else if (code === "auth/requires-recent-login") {
      showMsg(msg, "Log out and log in again, then try once more.", "error");
    } else {
      showMsg(msg, "Could not delete the account. Please try again later.", "error");
    }
  }
});

/* ---------- Tickets ---------- */
async function loadTickets() {
  const list = $("ticketList");
  try {
    let snap;
    if (isStaff) {
      snap = await getDocs(collection(db, "tickets"));
    } else {
      snap = await getDocs(query(collection(db, "tickets"), where("authorId", "==", currentUser.uid)));
    }
    tickets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    tickets.sort((a, b) => tsNewest(b.updatedAt || b.createdAt) - tsNewest(a.updatedAt || a.createdAt));
    $("ticketsTitle").textContent = isStaff
      ? `All tickets (${tickets.length})`
      : `Your tickets (${tickets.length})`;
    renderTicketList();
  } catch (err) {
    console.error(err);
    list.innerHTML = "";
    list.appendChild(el("p", "empty", "Could not load tickets. Please try again later."));
  }
}

// Live ticket list: new tickets and status changes show up without a page refresh.
function watchTickets() {
  if (ticketsUnsub || !currentUser) return;
  const base = collection(db, "tickets");
  const q = isStaff ? base : query(base, where("authorId", "==", currentUser.uid));
  ticketsUnsub = onSnapshot(q, (snap) => {
    tickets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    tickets.sort((a, b) => tsNewest(b.updatedAt || b.createdAt) - tsNewest(a.updatedAt || a.createdAt));
    $("ticketsTitle").textContent = isStaff
      ? `All tickets (${tickets.length})`
      : `Your tickets (${tickets.length})`;
    renderTicketList();

    // Keep the open thread header in sync when staff change the status or delete the ticket.
    if (activeId) {
      const open = tickets.find((t) => t.id === activeId);
      if (open) syncThreadStatus(open);
      else closeThread();
    }
  }, (err) => {
    console.error(err);
    const list = $("ticketList");
    list.innerHTML = "";
    list.appendChild(el("p", "empty", "Could not load tickets. Please try again later."));
  });
}

function renderTicketList() {
  const list = $("ticketList");
  list.innerHTML = "";
  if (!tickets.length) {
    list.appendChild(el("p", "empty", isStaff ? "No tickets yet. Tickets from all members appear here." : "You have no tickets yet. Open one to contact the team."));
    return;
  }
  const shown = ticketFilter === "all"
    ? tickets
    : tickets.filter((t) => (t.status || "open") === ticketFilter);
  if (!shown.length) {
    list.appendChild(el("p", "empty", `No ${ticketFilter} tickets.`));
    return;
  }
  for (const t of shown) {
    const item = el("button", "ticket-item" + (t.id === activeId ? " active" : ""));
    item.type = "button";
    item.appendChild(el("strong", "", t.title || "(no title)"));

    const meta = el("div", "meta");
    const badge = el("span", "badge " + (STATUS_BADGE[t.status] || "badge-open"), t.status || "open");
    meta.appendChild(badge);
    if (isStaff) meta.appendChild(el("span", "", t.authorName || "Member"));
    meta.appendChild(el("span", "", formatDate(tsMillis(t.updatedAt || t.createdAt))));
    item.appendChild(meta);

    item.addEventListener("click", () => openTicket(t.id));
    list.appendChild(item);
  }
}

// Ticket filter chips: All / Open / Answered / Closed.
(function initTicketFilters() {
  const wrap = $("ticketFilters");
  if (!wrap) return;
  wrap.addEventListener("click", (e) => {
    const btn = e.target.closest ? e.target.closest(".filter-chip") : null;
    if (!btn) return;
    ticketFilter = btn.dataset.filter || "all";
    wrap.querySelectorAll(".filter-chip").forEach((b) => {
      const on = b === btn;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
    renderTicketList();
  });
})();

$("newTicketForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;

  const title = $("ticketTitle").value.trim();
  const category = $("ticketCategory").value;
  const body = $("ticketBody").value.trim();
  const msg = $("newTicketMsg");
  const btn = $("newTicketBtn");

  if (title.length < 3) return showMsg(msg, "The title needs 3 or more characters.", "error");
  if (body.length < 5) return showMsg(msg, "Write a message with 5 or more characters.", "error");

  btn.disabled = true;
  showMsg(msg, "Opening ticket...", "info");

  try {
    const ticketRef = doc(collection(db, "tickets"));
    const firstReplyRef = doc(collection(db, "tickets", ticketRef.id, "replies"));
    const authorName = profile.displayName || currentUser.email;

    // Ticket and first message are saved together, or not at all.
    const batch = writeBatch(db);
    batch.set(ticketRef, {
      title,
      category,
      status: "open",
      authorId: currentUser.uid,
      authorName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    batch.set(firstReplyRef, {
      authorId: currentUser.uid,
      authorName,
      authorAvatar: profile.avatar || "",
      body,
      isStaff: false,
      createdAt: serverTimestamp()
    });
    await batch.commit();

    $("newTicketForm").reset();
    showMsg(msg, "Ticket created.", "ok");
    await loadTickets();
    await openTicket(ticketRef.id);
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not create the ticket. Try again.", "error");
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Thread ---------- */
function closeThread() {
  if (threadUnsub) {
    threadUnsub();
    threadUnsub = null;
  }
  activeId = null;
  $("thread").classList.add("hidden");
  $("threadEmpty").classList.remove("hidden");
}

// Update the status badge and the close/reopen/delete buttons of the open ticket.
function syncThreadStatus(ticket) {
  const status = ticket.status || "open";
  $("threadStatus").textContent = status;
  $("threadStatus").className = "badge " + (STATUS_BADGE[status] || "badge-open");
  const isMine = ticket.authorId === currentUser.uid;
  $("btnOwnClose").classList.toggle("hidden", !isMine || isStaff || status === "closed");
  $("btnOwnReopen").classList.toggle("hidden", !isMine || isStaff || status !== "closed");
  $("btnDeleteTicket").classList.toggle("hidden", !(isMine || isStaff));
}

// Draw the messages of the open ticket. Every message shows name, time and photo.
function renderReplies(snap) {
  const box = $("replies");
  const replies = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  replies.sort((a, b) => tsNewest(a.createdAt) - tsNewest(b.createdAt));

  // Keep the view at the newest message when the reader is already near the bottom.
  const firstRender = !!box.querySelector(".empty");
  const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 90;

  box.innerHTML = "";
  if (!replies.length) {
    box.appendChild(el("p", "empty", "No replies yet."));
    return;
  }
  for (const r of replies) {
    const wrap = el("div", "reply" + (r.isStaff ? " staff" : ""));
    const avatar = el("div", "avatar reply-avatar");
    renderAvatar(avatar, r.authorAvatar || "", r.authorName || "Member");
    wrap.appendChild(avatar);

    const main = el("div", "reply-main");
    const meta = el("div", "reply-meta");
    meta.appendChild(el("strong", "", r.authorName || "Member"));
    if (r.isStaff) meta.appendChild(el("span", "badge badge-admin", "Staff"));
    meta.appendChild(el("span", "reply-time", formatDate(tsMillis(r.createdAt))));
    // A member can delete only the own messages. Staff can delete any message.
    if (r.authorId === currentUser.uid || isStaff) {
      const del = el("button", "reply-del", "Delete");
      del.type = "button";
      del.title = "Delete this message";
      del.setAttribute("aria-label", "Delete message from " + (r.authorName || "Member"));
      del.addEventListener("click", () => deleteReply(r, del));
      meta.appendChild(del);
    }
    main.appendChild(meta);
    main.appendChild(el("p", "", r.body || ""));
    wrap.appendChild(main);
    box.appendChild(wrap);
  }
  if (firstRender || nearBottom) box.scrollTop = box.scrollHeight;
}

// Delete one message of the open ticket. The live listener redraws the thread.
async function deleteReply(reply, btn) {
  if (!activeId) return;
  if (!window.confirm("Delete this message? This cannot be undone.")) return;
  btn.disabled = true;
  try {
    await deleteDoc(doc(db, "tickets", activeId, "replies", reply.id));
    toast("Message deleted.");
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    toast("Could not delete the message. Please try again later.");
  }
}

function openTicket(id) {
  activeId = id;
  renderTicketList();

  const ticket = tickets.find((t) => t.id === id);
  if (!ticket) return;

  $("threadEmpty").classList.add("hidden");
  $("thread").classList.remove("hidden");
  $("threadTitle").textContent = ticket.title;
  $("threadSub").textContent =
    `${ticket.category || "General"} · by ${ticket.authorName || "Member"} · ${formatDate(tsMillis(ticket.createdAt))}`;
  syncThreadStatus(ticket);
  showMsg($("replyMsg"), "");

  if (threadUnsub) {
    threadUnsub();
    threadUnsub = null;
  }
  const box = $("replies");
  box.innerHTML = "";
  box.appendChild(el("p", "empty", "Loading replies..."));

  // Live replies: new messages appear at once, with no page refresh.
  threadUnsub = onSnapshot(collection(db, "tickets", id, "replies"), (snap) => {
    if (activeId !== id) return;
    renderReplies(snap);
  }, (err) => {
    console.error(err);
    if (activeId !== id) return;
    box.innerHTML = "";
    box.appendChild(el("p", "empty", "Could not load the replies."));
  });
}

$("replyForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !activeId) return;

  const body = $("replyBody").value.trim();
  const msg = $("replyMsg");
  const btn = $("replyBtn");
  if (body.length < 1) return showMsg(msg, "Write a reply first.", "error");

  btn.disabled = true;
  showMsg(msg, "Sending...", "info");

  try {
    await addDoc(collection(db, "tickets", activeId, "replies"), {
      authorId: currentUser.uid,
      authorName: profile.displayName || currentUser.email,
      authorAvatar: profile.avatar || "",
      body,
      isStaff,
      createdAt: serverTimestamp()
    });

    const ticket = tickets.find((t) => t.id === activeId);
    const nextStatus = isStaff && ticket && ticket.authorId !== currentUser.uid ? "answered" : "open";
    await updateDoc(doc(db, "tickets", activeId), {
      updatedAt: serverTimestamp(),
      status: nextStatus
    });

    // The live listeners update the messages, the ticket list and the status.
    $("replyBody").value = "";
    showMsg(msg, "", "");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not send the reply. Try again.", "error");
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Staff status controls ---------- */
async function setStatus(status) {
  if (!isStaff || !activeId) return;
  try {
    await updateDoc(doc(db, "tickets", activeId), { status, updatedAt: serverTimestamp() });
    const ticket = tickets.find((t) => t.id === activeId);
    if (ticket) syncThreadStatus({ ...ticket, status });
  } catch (err) {
    console.error(err);
    showMsg($("replyMsg"), "Could not change the status. Try again.", "error");
  }
}

$("btnAnswered").addEventListener("click", () => setStatus("answered"));
$("btnClosed").addEventListener("click", () => setStatus("closed"));
$("btnReopen").addEventListener("click", () => setStatus("open"));

// The ticket author can close and reopen the own ticket.
async function setOwnStatus(status) {
  if (!activeId) return;
  try {
    await updateDoc(doc(db, "tickets", activeId), { status, updatedAt: serverTimestamp() });
    const ticket = tickets.find((t) => t.id === activeId);
    if (ticket) syncThreadStatus({ ...ticket, status });
  } catch (err) {
    console.error(err);
    showMsg($("replyMsg"), "Could not change the ticket. Please try again later.", "error");
  }
}

$("btnOwnClose").addEventListener("click", () => setOwnStatus("closed"));
$("btnOwnReopen").addEventListener("click", () => setOwnStatus("open"));

// Delete the open ticket and all its replies (author or staff).
$("btnDeleteTicket").addEventListener("click", async () => {
  if (!activeId) return;
  const ticket = tickets.find((t) => t.id === activeId);
  if (!ticket) return;
  if (!window.confirm("Delete this ticket and all replies? This cannot be undone.")) return;

  const btn = $("btnDeleteTicket");
  btn.disabled = true;
  try {
    const rSnap = await getDocs(collection(db, "tickets", activeId, "replies"));
    for (const r of rSnap.docs) await deleteDoc(r.ref);
    const closedId = activeId;
    await deleteDoc(doc(db, "tickets", closedId));
    if (activeId === closedId) closeThread();
    await loadTickets();
    toast("Ticket deleted.");
  } catch (err) {
    console.error(err);
    toast("Could not delete the ticket. Please try again later.");
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Broadcast: latest news for all members ---------- */
// One document holds the latest news. Every signed-in member reads it live.
// Only the Owner and Admin write or delete it.
function watchBroadcast() {
  if (broadcastUnsub || !currentUser) return;
  broadcastUnsub = onSnapshot(doc(db, "broadcasts", "latest"), (snap) => {
    broadcastData = snap.exists() ? snap.data() : null;
    renderBroadcast();
  }, (err) => {
    console.error(err);
    const bodyEl = $("broadcastBody");
    if (bodyEl) {
      bodyEl.textContent = "Could not load the news.";
      bodyEl.classList.add("none");
    }
  });
}

function renderBroadcast() {
  const bodyEl = $("broadcastBody");
  if (!bodyEl) return;
  const has = !!(broadcastData && broadcastData.body);
  bodyEl.textContent = has ? broadcastData.body : "No news yet.";
  bodyEl.classList.toggle("none", !has);
  $("broadcastTime").textContent = has ? formatDate(tsMillis(broadcastData.createdAt)) : "";
  const byEl = $("broadcastBy");
  byEl.textContent = has ? "by " + (broadcastData.authorName || "Staff") : "";
  byEl.classList.toggle("hidden", !has);
  // Delete is for Owner and Admin only, and only when news exists.
  $("broadcastDeleteBtn").classList.toggle("hidden", !(has && canManageRoles));
}

$("broadcastForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !canManageRoles) return;
  const input = $("broadcastInput");
  const body = input.value.trim();
  const msg = $("broadcastMsg");
  const btn = $("broadcastSendBtn");
  if (!body) return showMsg(msg, "Write the news first.", "error");

  btn.disabled = true;
  showMsg(msg, "", "");
  try {
    await setDoc(doc(db, "broadcasts", "latest"), {
      authorId: currentUser.uid,
      authorName: profile.displayName || currentUser.email,
      authorRole: profile.role,
      body,
      createdAt: serverTimestamp()
    });
    input.value = "";
    showMsg(msg, "", "");
    toast("Broadcast sent to all members.");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not send the broadcast. Try again.", "error");
  } finally {
    btn.disabled = false;
  }
});

$("broadcastDeleteBtn").addEventListener("click", async () => {
  if (!currentUser || !canManageRoles) return;
  if (!window.confirm("Delete the broadcast news? This cannot be undone.")) return;
  const btn = $("broadcastDeleteBtn");
  btn.disabled = true;
  try {
    await deleteDoc(doc(db, "broadcasts", "latest"));
    toast("Broadcast deleted.");
  } catch (err) {
    console.error(err);
    toast("Could not delete the broadcast. Please try again later.");
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Team chat ---------- */
// All signed-in members read the same chat. New posts and replies show up at once.
function watchChat() {
  if (chatUnsub || !currentUser) return;
  chatUnsub = onSnapshot(collection(db, "chat"), (snap) => {
    chatMessages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderChat();
  }, (err) => {
    console.error(err);
    const list = $("chatList");
    list.innerHTML = "";
    list.appendChild(el("p", "empty", "Could not load the chat. Please try again later."));
  });
}

// Name, role badge and time of one chat message.
function chatMeta(msg) {
  const meta = el("div", "chat-meta");
  meta.appendChild(el("strong", "", msg.authorName || "Member"));
  const role = msg.authorRole || "member";
  if (role !== "member" && ROLE_INFO[role]) {
    meta.appendChild(el("span", "badge badge-" + roleInfo(role).cls, roleInfo(role).badge));
  }
  meta.appendChild(el("span", "chat-time", formatDate(tsMillis(msg.createdAt))));
  return meta;
}

function renderChat() {
  const list = $("chatList");
  if (!list) return;
  const posts = chatMessages.filter((m) => !m.parentId);
  const replies = chatMessages.filter((m) => m.parentId);
  posts.sort((a, b) => tsNewest(b.createdAt) - tsNewest(a.createdAt));

  // Count on the small bar stays live, also while the chat is closed.
  const count = $("chatCount");
  if (count) {
    const n = chatMessages.length;
    count.textContent = n
      ? `${n} ${n === 1 ? "message" : "messages"} · chat with all FYNX members`
      : "Open to chat with all FYNX members";
  }

  list.innerHTML = "";
  if (!posts.length) {
    list.appendChild(el("p", "empty", "No messages yet. Say hello to the team!"));
    return;
  }

  for (const post of posts) {
    const card = el("article", "chat-post" + (post.authorId === currentUser.uid ? " own" : ""));
    const avatar = el("div", "avatar chat-avatar");
    renderAvatar(avatar, post.authorAvatar || "", post.authorName || "Member");
    card.appendChild(avatar);

    const main = el("div", "chat-main");
    main.appendChild(chatMeta(post));
    main.appendChild(el("p", "chat-text", post.body || ""));

    const actions = el("div", "chat-actions");
    const replyBtn = el("button", "chat-link", "Reply");
    replyBtn.type = "button";
    replyBtn.addEventListener("click", () => {
      openReplyId = openReplyId === post.id ? null : post.id;
      replyDraft.postId = openReplyId;
      replyDraft.text = "";
      renderChat();
    });
    actions.appendChild(replyBtn);

    if (post.authorId === currentUser.uid || isStaff) {
      const del = el("button", "chat-link danger", "Delete");
      del.type = "button";
      del.title = "Delete this message";
      del.addEventListener("click", () => deleteChatMessage(post, del));
      actions.appendChild(del);
    }
    main.appendChild(actions);

    // Replies to this post, oldest first.
    const kids = replies.filter((r) => r.parentId === post.id);
    kids.sort((a, b) => tsNewest(a.createdAt) - tsNewest(b.createdAt));
    if (kids.length) {
      const box = el("div", "chat-replies");
      for (const r of kids) {
        const row = el("div", "chat-reply");
        const rAvatar = el("div", "avatar chat-avatar sm");
        renderAvatar(rAvatar, r.authorAvatar || "", r.authorName || "Member");
        row.appendChild(rAvatar);

        const rMain = el("div", "chat-main");
        rMain.appendChild(chatMeta(r));
        rMain.appendChild(el("p", "chat-text", r.body || ""));
        if (r.authorId === currentUser.uid || isStaff) {
          const rActions = el("div", "chat-actions");
          const rDel = el("button", "chat-link danger", "Delete");
          rDel.type = "button";
          rDel.title = "Delete this reply";
          rDel.addEventListener("click", () => deleteChatMessage(r, rDel));
          rActions.appendChild(rDel);
          rMain.appendChild(rActions);
        }
        row.appendChild(rMain);
        box.appendChild(row);
      }
      main.appendChild(box);
    }

    // Inline reply box under the post.
    if (openReplyId === post.id) {
      const form = el("form", "chat-reply-form");
      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 1000;
      input.placeholder = "Reply to " + (post.authorName || "Member") + "...";
      input.setAttribute("aria-label", "Reply to " + (post.authorName || "Member"));
      input.value = replyDraft.postId === post.id ? replyDraft.text : "";
      input.addEventListener("input", () => {
        replyDraft.postId = post.id;
        replyDraft.text = input.value;
      });
      const send = el("button", "btn btn-primary btn-sm", "Send");
      send.type = "submit";
      const cancel = el("button", "btn btn-ghost btn-sm", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", () => {
        openReplyId = null;
        replyDraft.postId = null;
        replyDraft.text = "";
        renderChat();
      });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const text = input.value.trim();
        if (!text) {
          input.focus();
          return;
        }
        send.disabled = true;
        try {
          await addDoc(collection(db, "chat"), {
            authorId: currentUser.uid,
            authorName: profile.displayName || currentUser.email,
            authorAvatar: profile.avatar || "",
            authorRole: profile.role || "member",
            body: text,
            parentId: post.id,
            createdAt: serverTimestamp()
          });
          openReplyId = null;
          replyDraft.postId = null;
          replyDraft.text = "";
          renderChat();
        } catch (err) {
          console.error(err);
          toast("Could not send the reply. Try again.");
          send.disabled = false;
        }
      });
      form.appendChild(input);
      form.appendChild(send);
      form.appendChild(cancel);
      main.appendChild(form);
    }

    card.appendChild(main);
    list.appendChild(card);
  }

  // Keep the cursor in the open reply box after the chat redraws.
  if (openReplyId) {
    const box = list.querySelector(".chat-reply-form input");
    if (box && document.activeElement !== box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  }
}

async function deleteChatMessage(msg, btn) {
  if (!window.confirm("Delete this message? This cannot be undone.")) return;
  if (btn) btn.disabled = true;
  try {
    // When staff delete a post, its replies go too.
    if (!msg.parentId && isStaff) {
      const kids = await getDocs(query(collection(db, "chat"), where("parentId", "==", msg.id)));
      for (const k of kids.docs) await deleteDoc(k.ref);
    }
    await deleteDoc(doc(db, "chat", msg.id));
    if (openReplyId === msg.id) {
      openReplyId = null;
      replyDraft.postId = null;
      replyDraft.text = "";
      renderChat();
    }
    toast("Message deleted.");
  } catch (err) {
    console.error(err);
    if (btn) btn.disabled = false;
    toast("Could not delete the message. Please try again later.");
  }
}

// The Team chat panel starts small and opens on click.
(function initChatToggle() {
  const btn = $("chatToggle");
  const body = $("chatBodyWrap");
  const label = $("chatToggleLabel");
  if (!btn || !body) return;
  btn.addEventListener("click", () => {
    const open = body.classList.toggle("hidden") === false;
    btn.setAttribute("aria-expanded", String(open));
    if (label) label.textContent = open ? "Close" : "Open";
  });
})();

$("chatForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  const body = $("chatBody").value.trim();
  const msg = $("chatMsg");
  const btn = $("chatSendBtn");
  if (!body) return showMsg(msg, "Write a message first.", "error");

  btn.disabled = true;
  showMsg(msg, "Sending...", "info");
  try {
    await addDoc(collection(db, "chat"), {
      authorId: currentUser.uid,
      authorName: profile.displayName || currentUser.email,
      authorAvatar: profile.avatar || "",
      authorRole: profile.role || "member",
      body,
      parentId: "",
      createdAt: serverTimestamp()
    });
    $("chatBody").value = "";
    showMsg(msg, "", "");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not send the message. Try again.", "error");
  } finally {
    btn.disabled = false;
  }
});
