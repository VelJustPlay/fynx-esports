// Account dashboard: member pass, profile photo, tickets, replies, account delete.
import { auth, db, isConfigured } from "./firebase.js";
import {
  onAuthStateChanged, signOut, updateProfile, deleteUser,
  EmailAuthProvider, reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc, deleteDoc, setDoc,
  query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let isStaff = false;
let tickets = [];
let activeId = null;
let profile = { displayName: "", email: "", avatar: "", memberNo: "00000000", role: "member", createdAt: null };

const STATUS_BADGE = { open: "badge-open", answered: "badge-answered", closed: "badge-closed" };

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

// 8 random hexadecimal digits, e.g. "A7F319C4". This is the member pass.
function makeMemberNo() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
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
if (!isConfigured) {
  $("configNotice").classList.remove("hidden");
  $("whoami").textContent = "Firebase is not configured.";
} else {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      location.href = "login.html";
      return;
    }
    currentUser = user;

    try {
      await loadProfile();
    } catch (err) {
      console.error("Profile load failed:", err);
      profile = {
        displayName: user.displayName || user.email,
        email: user.email,
        avatar: "",
        memberNo: "00000000",
        role: "member",
        createdAt: null
      };
      showMsg($("profileMsg"), "Could not load your profile. Check that the latest firestore.rules are published.", "error");
    }

    isStaff = profile.role === "admin";
    $("adminBadge").classList.toggle("hidden", !isStaff);
    $("staffControls").classList.toggle("hidden", !isStaff);

    renderHeader();
    renderPass();
    renderProfile();
    await loadTickets();
  });
}

async function loadProfile() {
  const user = currentUser;
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  let data = snap.exists() ? snap.data() : null;
  const name = (data && data.displayName) || user.displayName || (user.email || "").split("@")[0];

  if (!data) {
    // Profile document is missing (for example, an account made in the console). Make it now.
    const memberNo = makeMemberNo();
    const fresh = { displayName: name, email: user.email, role: "member", memberNo, createdAt: serverTimestamp() };
    await setDoc(ref, fresh);
    data = { displayName: name, role: "member", memberNo, avatar: "" };
  } else if (!data.memberNo) {
    const memberNo = makeMemberNo();
    await updateDoc(ref, { memberNo });
    data.memberNo = memberNo;
  }

  profile = {
    displayName: name,
    email: user.email,
    avatar: data.avatar || "",
    memberNo: data.memberNo,
    role: data.role || "member",
    createdAt: data.createdAt || null
  };
}

function renderHeader() {
  $("whoami").textContent = `${profile.displayName} · ${profile.email}`;
  renderAvatar($("headAvatar"), profile.avatar, profile.displayName);
}

function renderPass() {
  $("passHex").textContent = profile.memberNo;
  $("passName").textContent = String(profile.displayName || "MEMBER").toUpperCase();
  const ms = tsMillis(profile.createdAt);
  $("passSince").textContent = ms
    ? "Member since " + new Date(ms).toLocaleDateString([], { month: "short", year: "numeric" })
    : "";
}

function renderProfile() {
  $("displayName").value = profile.displayName;
  renderAvatar($("profileAvatar"), profile.avatar, profile.displayName);
  $("removeAvatarBtn").classList.toggle("hidden", !profile.avatar);
}

async function logout() {
  if (isConfigured) await signOut(auth);
  location.href = "index.html";
}

$("logoutBtn").addEventListener("click", logout);
$("logoutLink").addEventListener("click", (e) => {
  e.preventDefault();
  logout();
});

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

  // 2. Delete all own tickets and all replies under them.
  const tSnap = await getDocs(query(collection(db, "tickets"), where("authorId", "==", uid)));
  for (const t of tSnap.docs) {
    const rSnap = await getDocs(collection(db, "tickets", t.id, "replies"));
    for (const r of rSnap.docs) await deleteDoc(r.ref);
    await deleteDoc(t.ref);
  }

  // 3. Delete the profile and the login account.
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
    } else if (code === "permission-denied") {
      showMsg(msg, "Firestore blocked the delete. Publish the latest firestore.rules.", "error");
    } else {
      showMsg(msg, "Could not delete the account. Try again.", "error");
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
    tickets.sort((a, b) => tsMillis(b.updatedAt || b.createdAt) - tsMillis(a.updatedAt || a.createdAt));
    renderTicketList();
  } catch (err) {
    console.error(err);
    list.innerHTML = "";
    list.appendChild(el("p", "empty", "Could not load tickets. Check your Firestore rules."));
  }
}

function renderTicketList() {
  const list = $("ticketList");
  list.innerHTML = "";
  if (!tickets.length) {
    list.appendChild(el("p", "empty", isStaff ? "No tickets yet." : "You have no tickets yet. Open one to contact the team."));
    return;
  }
  for (const t of tickets) {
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
    const ticketRef = await addDoc(collection(db, "tickets"), {
      title,
      category,
      status: "open",
      authorId: currentUser.uid,
      authorName: profile.displayName || currentUser.email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // The first message is the first reply in the thread.
    await addDoc(collection(db, "tickets", ticketRef.id, "replies"), {
      authorId: currentUser.uid,
      authorName: profile.displayName || currentUser.email,
      body,
      isStaff: false,
      createdAt: serverTimestamp()
    });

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
async function openTicket(id) {
  activeId = id;
  renderTicketList();

  const ticket = tickets.find((t) => t.id === id);
  if (!ticket) return;

  $("threadEmpty").classList.add("hidden");
  $("thread").classList.remove("hidden");
  $("threadTitle").textContent = ticket.title;
  $("threadSub").textContent =
    `${ticket.category || "General"} · by ${ticket.authorName || "Member"} · ${formatDate(tsMillis(ticket.createdAt))}`;
  $("threadStatus").textContent = ticket.status || "open";
  $("threadStatus").className = "badge " + (STATUS_BADGE[ticket.status] || "badge-open");
  showMsg($("replyMsg"), "");

  const box = $("replies");
  box.innerHTML = "";
  box.appendChild(el("p", "empty", "Loading replies..."));

  try {
    const snap = await getDocs(collection(db, "tickets", id, "replies"));
    const replies = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    replies.sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt));

    box.innerHTML = "";
    if (!replies.length) {
      box.appendChild(el("p", "empty", "No replies yet."));
      return;
    }
    for (const r of replies) {
      const wrap = el("div", "reply" + (r.isStaff ? " staff" : ""));
      const meta = el("div", "reply-meta");
      meta.appendChild(el("strong", "", r.authorName || "Member"));
      if (r.isStaff) meta.appendChild(el("span", "badge badge-admin", "Staff"));
      meta.appendChild(el("span", "", formatDate(tsMillis(r.createdAt))));
      wrap.appendChild(meta);
      wrap.appendChild(el("p", "", r.body || ""));
      box.appendChild(wrap);
    }
  } catch (err) {
    console.error(err);
    box.innerHTML = "";
    box.appendChild(el("p", "empty", "Could not load the replies."));
  }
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

    $("replyBody").value = "";
    showMsg(msg, "", "");
    await loadTickets();
    await openTicket(activeId);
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
    await loadTickets();
    await openTicket(activeId);
  } catch (err) {
    console.error(err);
    showMsg($("replyMsg"), "Could not change the status. Try again.", "error");
  }
}

$("btnAnswered").addEventListener("click", () => setStatus("answered"));
$("btnClosed").addEventListener("click", () => setStatus("closed"));
$("btnReopen").addEventListener("click", () => setStatus("open"));
