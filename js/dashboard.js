// Account dashboard: member pass, profile photo, tickets, replies, account delete.
import { auth, db, isConfigured } from "./firebase.js";
import {
  onAuthStateChanged, signOut, updateProfile, deleteUser,
  EmailAuthProvider, reauthenticateWithCredential
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  query, where, serverTimestamp, runTransaction, writeBatch, onSnapshot, deleteField
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { allocateMemberNo } from "./pass.js";

/* ---------- Log out every browser once after a release ---------- */
// Increase SESSION_VERSION to log out all members on every browser one time.
const SESSION_VERSION = "20261222-1";
const SESSION_KEY = "fynxSessionVersion";

function isOldSession() {
  try {
    return window.localStorage.getItem(SESSION_KEY) !== SESSION_VERSION;
  } catch (err) {
    return false;
  }
}

function markSessionCurrent() {
  try {
    window.localStorage.setItem(SESSION_KEY, SESSION_VERSION);
  } catch (err) {
    // Browser storage can be off. Nothing to save.
  }
}

const $ = (id) => document.getElementById(id);

let currentUser = null;
let isStaff = false;
let canManageRoles = false;
let tickets = [];
let activeId = null;
let ticketFilter = "all";
let ticketQuery = "";
let threadUnsub = null;
let ticketsUnsub = null;
let broadcastUnsub = null;
let broadcastData = null;
let ownBroadcastPending = false;
let broadcastImage = "";
let profile = { displayName: "", email: "", avatar: "", memberNo: "", role: "member", createdAt: null, gameId: "", twitch: "", youtube: "", x: "", worth: 0, streak: 0, bestStreak: 0, lastStreakDay: "" };
let eventsUnsub = null;
let eventsData = [];
const eventSignups = {};
const eventSignupUnsubs = {};
let newEventImage = "";
let seasonNumber = 1;
let seasonStartedAt = null;
let seasonUnsub = null;
let seasonsUnsub = null;
let seasonsData = [];
let ticketReplyUnsubs = {};
const ticketReplyLatest = {};
const ticketSeen = {};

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

/* ---------- Worth (the Owner sets it, every member can see it) ---------- */
const WORTH_MAX = 1000000000;

// Worth is a whole number from 0 to WORTH_MAX. A missing or bad value reads as 0.
function normalizeWorth(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, WORTH_MAX);
}

function formatWorth(value) {
  return normalizeWorth(value).toLocaleString("en-US");
}

// Fill a node with the FYNX Coin and a worth value, for example [coin] 1,250.
function fillWorthNode(node, value) {
  node.textContent = "";
  const coin = document.createElement("img");
  coin.src = "assets/coin.svg?v=2.1.4";
  coin.alt = "";
  coin.className = "coin-icon";
  coin.width = 18;
  coin.height = 18;
  node.appendChild(coin);
  node.appendChild(document.createTextNode(formatWorth(value)));
}

/* ---------- Daily login streak ---------- */
// A streak is a whole number from 0 to 100000. A missing or bad value reads as 0.
function normalizeStreak(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, 100000);
}

// Local date key, for example "2026-12-23". The streak is saved once for each day key.
function localDayKey(date) {
  const d = date || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function yesterdayDayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return localDayKey(d);
}

// The current streak counts only when the last save was today or yesterday.
function effectiveStreak(u) {
  const n = normalizeStreak(u && u.streak);
  if (!n) return 0;
  const day = typeof (u && u.lastStreakDay) === "string" ? u.lastStreakDay : "";
  if (day === localDayKey(new Date()) || day === yesterdayDayKey()) return n;
  return 0;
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
  t.setAttribute("role", "status");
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
  $("messagesPanel").classList.add("hidden");
  $("eventsPanel").classList.add("hidden");
  $("membersPanel").classList.add("hidden");
  $("logoutBtn").classList.add("hidden");
} else {
  onAuthStateChanged(auth, async (user) => {
    // No login: go to the login page. The dashboard stays hidden.
    if (!user) {
      location.href = "login.html";
      return;
    }
    // One-time session reset after a release: log out every browser once.
    if (isOldSession()) {
      markSessionCurrent();
      try {
        await signOut(auth);
      } catch (err) {
        console.error("Session reset failed:", err);
      }
      location.href = "login.html";
      return;
    }
    // An unverified email cannot use the platform. The Firestore rules block it too.
    if (!user.emailVerified) {
      location.href = "login.html?verify=1";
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
        displayName: user.displayName || "Member",
        email: user.email,
        avatar: "",
        memberNo: "",
        role: "member",
        createdAt: null,
        gameId: "",
        twitch: "",
        youtube: "",
        x: "",
        worth: 0,
        streak: 0,
        bestStreak: 0,
        lastStreakDay: ""
      };
      showMsg($("profileMsg"), "Could not load your profile. Please try again later.", "error");
    }

    // The login is checked and the profile is loaded: show the dashboard now.
    $("dashMain").hidden = false;

    applyRole();
    renderHeader();
    renderPass();
    renderProfile();
    renderStreak();
    watchOwnProfile();

    // Remember the last login for the Owner's account list.
    try {
      await updateDoc(doc(db, "users", user.uid), { lastLoginAt: serverTimestamp() });
    } catch (err) {
      console.error("Last login update failed:", err);
    }

    $("membersPanel").classList.remove("hidden");
    loadMembers();
    watchEvents();
    await loadTickets();
    watchTickets();
    watchBroadcast();
    Object.assign(ticketSeen, loadTicketSeen());
    watchSeasons();
  });
}

// Member profile and member pass setup. Throws on error.
// legacyEmail: true adds the email field for older Firestore rules that still ask for it.
async function setupProfile(user, legacyEmail) {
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

    const fresh = { displayName: name, createdAt: serverTimestamp(), role: "member" };
    if (legacyEmail && user.email) fresh.email = user.email;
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
      tx.set(ownerRef, { uid: user.uid, createdAt: serverTimestamp() });
      if (!existing) fresh.role = "owner";
      else updates.role = "owner";
    }

    if (!existing) {
      tx.set(ref, fresh);
    } else if (Object.keys(updates).length) {
      tx.update(ref, updates);
    }
  });
}

// Keep the private email record in sync. Best effort: a failure here never stops the pass or the dashboard.
async function syncPrivateEmail(user) {
  const email = user.email || "";
  if (email) {
    try {
      const emailRef = doc(db, "emails", user.uid);
      const emailSnap = await getDoc(emailRef);
      if (!emailSnap.exists() || emailSnap.data().email !== email) {
        await setDoc(emailRef, { email });
      }
    } catch (err) {
      console.error("Private email save failed:", err);
    }
  }

  // Remove the old public email field from the own profile.
  try {
    const ref = doc(db, "users", user.uid);
    const snap = await getDoc(ref);
    if (snap.exists() && "email" in snap.data()) {
      await updateDoc(ref, { email: deleteField() });
    }
  } catch (err) {
    console.error("Email cleanup failed:", err);
  }

  // One-time cleanup: remove the old public email from the Owner record.
  if (profile.role === "owner") {
    try {
      const ownerDoc = doc(db, "meta", "owner");
      const ownerSnap = await getDoc(ownerDoc);
      if (ownerSnap.exists() && ownerSnap.data().uid === user.uid && "email" in ownerSnap.data()) {
        await updateDoc(ownerDoc, { email: deleteField() });
      }
    } catch (err) {
      console.error("Owner email cleanup failed:", err);
    }
  }
}

async function loadProfile() {
  const user = currentUser;
  try {
    await setupProfile(user, false);
  } catch (err) {
    // Older Firestore rules still ask for the email field in a new member profile.
    // Try again with it, so the member pass still works until the new rules are published.
    if (err && err.code === "permission-denied") {
      await setupProfile(user, true);
    } else {
      throw err;
    }
  }

  const snap = await getDoc(doc(db, "users", user.uid));
  const data = snap.exists() ? snap.data() : {};
  profile = {
    displayName: data.displayName || user.displayName || "Member",
    email: user.email,
    avatar: data.avatar || "",
    memberNo: data.memberNo || "",
    role: data.role || "member",
    createdAt: data.createdAt || null,
    gameId: data.gameId || "",
    twitch: data.twitch || "",
    youtube: data.youtube || "",
    x: data.x || "",
    worth: normalizeWorth(data.worth),
    streak: normalizeStreak(data.streak),
    bestStreak: normalizeStreak(data.bestStreak),
    lastStreakDay: typeof data.lastStreakDay === "string" ? data.lastStreakDay : ""
  };

  // The private email sync runs after the pass is saved. Errors are only logged.
  await syncPrivateEmail(user);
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

  // Only the Owner and Admin publish events.
  const eventAdmin = $("eventAdmin");
  if (eventAdmin) eventAdmin.classList.toggle("hidden", !canManageRoles);
  const membersHint = $("membersHint");
  if (membersHint) {
    membersHint.textContent = canManageRoles
      ? "Pick a role. It saves at once. Click a member to see the profile."
      : "Click a member to see the profile.";
  }

  // Only the Owner starts a new leaderboard season.
  const newSeasonBtn = $("newSeasonBtn");
  if (newSeasonBtn) newSeasonBtn.classList.toggle("hidden", role !== "owner");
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
  $("passWorth").textContent = formatWorth(profile.worth);
  $("passName").textContent = String(profile.displayName || "MEMBER").toUpperCase();
  const ms = tsMillis(profile.createdAt);
  $("passSince").textContent = ms
    ? "Member since " + new Date(ms).toLocaleDateString([], { month: "short", year: "numeric" })
    : "";
}

// Keep the pass worth up to date while the page is open.
// The Owner can change a member worth at any time.
function watchOwnProfile() {
  if (!currentUser) return;
  onSnapshot(doc(db, "users", currentUser.uid), (snap) => {
    if (!snap.exists()) return;
    const data = snap.data();
    let changed = false;

    const nextWorth = normalizeWorth(data.worth);
    if (nextWorth !== profile.worth) {
      profile.worth = nextWorth;
      renderPass();
      changed = true;
    }

    const nextStreak = normalizeStreak(data.streak);
    const nextBest = normalizeStreak(data.bestStreak);
    const nextDay = typeof data.lastStreakDay === "string" ? data.lastStreakDay : "";
    if (nextStreak !== profile.streak || nextBest !== profile.bestStreak || nextDay !== profile.lastStreakDay) {
      profile.streak = nextStreak;
      profile.bestStreak = nextBest;
      profile.lastStreakDay = nextDay;
      renderStreak();
      changed = true;
    }

    if (!changed) return;
    const cached = membersCache.find((m) => m.id === currentUser.uid);
    if (cached) {
      cached.worth = profile.worth;
      cached.streak = profile.streak;
      cached.bestStreak = profile.bestStreak;
      cached.lastStreakDay = profile.lastStreakDay;
      renderLeaderboard();
    }
  }, (err) => console.error("Profile watch failed:", err));
}

function renderProfile() {
  $("displayName").value = profile.displayName;
  $("gameId").value = profile.gameId || "";
  $("twitch").value = profile.twitch || "";
  $("youtube").value = profile.youtube || "";
  $("xLink").value = profile.x || "";
  renderAvatar($("profileAvatar"), profile.avatar, profile.displayName);
  $("removeAvatarBtn").classList.toggle("hidden", !profile.avatar);
}

async function logout() {
  try {
    if (isConfigured) await signOut(auth);
  } catch (err) {
    console.error("Log out failed:", err);
  }
  location.href = "index.html";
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

/* ---------- Save the member pass as a PNG image (no server needed) ---------- */
const ROLE_ART = {
  owner: { accent: "#fbbf24", hex: "#fde68a" },
  admin: { accent: "#f87171", hex: "#fecaca" },
  moderator: { accent: "#60a5fa", hex: "#bfdbfe" },
  "vip+": { accent: "#f472b6", hex: "#fbcfe8" },
  vip: { accent: "#a78bfa", hex: "#ddd6fe" },
  team: { accent: "#34d399", hex: "#a7f3d0" },
  member: { accent: "#8b5cf6", hex: "#f5f3ff" }
};

function loadCanvasImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Draw the member pass on a canvas and return it as a PNG file.
async function renderPassBlob() {
  const info = roleInfo(profile.role);
  const art = ROLE_ART[profile.role] || ROLE_ART.member;
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.ready; } catch (err) {}
  }
  const imgs = await Promise.all([
    loadCanvasImage("assets/coin.svg?v=2.1.4"),
    loadCanvasImage("assets/logo.png")
  ]);
  const coin = imgs[0];
  const logo = imgs[1];

  const W = 1000;
  const H = 630;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available.");
  const sans = "Inter, system-ui, sans-serif";
  const display = "Rajdhani, Inter, system-ui, sans-serif";

  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Card background.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#15151f");
  bg.addColorStop(1, "#1e1e2e");
  ctx.fillStyle = bg;
  rr(0, 0, W, H, 40);
  ctx.fill();

  // Logo watermark at the bottom right.
  if (logo && logo.width) {
    ctx.save();
    ctx.globalAlpha = 0.07;
    const lw = 360;
    const lh = (logo.height / logo.width) * lw;
    ctx.drawImage(logo, W - lw + 20, H - lh - 10, lw, lh);
    ctx.restore();
  }

  // Role colour stripe on the left, inside the rounded card.
  ctx.save();
  rr(0, 0, W, H, 40);
  ctx.clip();
  ctx.fillStyle = art.accent;
  ctx.fillRect(0, 0, 14, H);
  ctx.restore();

  // Card border in the role colour.
  ctx.strokeStyle = art.accent + "66";
  ctx.lineWidth = 3;
  rr(1.5, 1.5, W - 3, H - 3, 38);
  ctx.stroke();

  // Top row: role pass name and the FYNX chip.
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = art.accent;
  ctx.font = "600 24px " + sans;
  ctx.fillText(info.label.toUpperCase(), 70, 96);

  ctx.font = "700 20px " + sans;
  const chipW = ctx.measureText("FYNX").width + 36;
  ctx.strokeStyle = art.accent + "66";
  ctx.lineWidth = 2;
  rr(W - 70 - chipW, 62, chipW, 44, 10);
  ctx.stroke();
  ctx.fillStyle = art.hex;
  ctx.fillText("FYNX", W - 70 - chipW + 18, 92);

  // Pass code: 0x00000001.
  ctx.fillStyle = "#9a9aae";
  ctx.font = "600 34px ui-monospace, Menlo, Consolas, monospace";
  ctx.fillText("0x", 70, 252);
  const prefixW = ctx.measureText("0x").width;
  ctx.fillStyle = art.hex;
  ctx.font = "700 112px " + display;
  ctx.fillText(profile.memberNo || "--------", 70 + prefixW + 12, 274);

  // Worth with the FYNX Coin.
  ctx.fillStyle = "#9a9aae";
  ctx.font = "600 22px " + sans;
  ctx.fillText("WORTH", 70, 358);
  if (coin) ctx.drawImage(coin, 70, 376, 44, 44);
  ctx.fillStyle = "#f2f2f7";
  ctx.font = "700 60px " + display;
  ctx.fillText(formatWorth(profile.worth), 70 + (coin ? 56 : 0), 416);

  // Member name and join date at the bottom.
  const nameText = String(profile.displayName || "MEMBER").toUpperCase();
  let nameSize = 54;
  ctx.font = "700 " + nameSize + "px " + display;
  while (nameSize > 26 && ctx.measureText(nameText).width > 560) {
    nameSize -= 2;
    ctx.font = "700 " + nameSize + "px " + display;
  }
  ctx.fillStyle = "#ffffff";
  ctx.fillText(nameText, 70, 548);

  const ms = tsMillis(profile.createdAt);
  if (ms) {
    const since = "Member since " + new Date(ms).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
    ctx.fillStyle = "#9a9aae";
    ctx.font = "500 24px " + sans;
    ctx.fillText(since, W - 70 - ctx.measureText(since).width, 548);
  }

  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not make the pass image."));
      }, "image/png");
    } catch (err) {
      reject(err);
    }
  });
}

async function savePassImage() {
  if (!profile.memberNo) {
    toast("Your pass is not ready yet.");
    return;
  }
  const btn = $("savePassBtn");
  if (btn) btn.disabled = true;
  try {
    const blob = await renderPassBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fynx-pass-0x" + profile.memberNo + ".png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast("Pass image saved.");
  } catch (err) {
    console.error(err);
    toast("Could not save the pass image. Try again.");
  } finally {
    if (btn) btn.disabled = false;
  }
}

const savePassBtn = $("savePassBtn");
if (savePassBtn) savePassBtn.addEventListener("click", savePassImage);

/* ---------- Member roles (Owner and Admin) ---------- */
let membersCache = [];
let emailsById = {}; // Private emails. Filled only for the Owner.

// Sorting order for the member list: Owner first, then down to Member, then by name.
const ROLE_RANK = { owner: 0, admin: 1, moderator: 2, "vip+": 3, vip: 4, team: 5, member: 6 };

async function loadMembers() {
  const list = $("memberList");
  try {
    const snap = await getDocs(collection(db, "users"));
    membersCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Owner only: move old emails from the public profile to the private "emails" collection.
    if (profile.role === "owner") {
      for (const u of membersCache) {
        if (typeof u.email !== "string" || !u.email) continue;
        try {
          const ref = doc(db, "emails", u.id);
          const eSnap = await getDoc(ref);
          if (!eSnap.exists()) await setDoc(ref, { email: u.email });
          await updateDoc(doc(db, "users", u.id), { email: deleteField() });
        } catch (err) {
          console.error("Email move failed:", err);
        }
      }
    }

    // Owner only: read the private emails for the member list and profiles.
    emailsById = {};
    if (profile.role === "owner") {
      await Promise.all(membersCache.map(async (u) => {
        try {
          const eSnap = await getDoc(doc(db, "emails", u.id));
          if (eSnap.exists()) emailsById[u.id] = eSnap.data().email || "";
        } catch (err) {
          console.error("Email read failed:", err);
        }
        if (!emailsById[u.id] && typeof u.email === "string" && u.email) emailsById[u.id] = u.email;
      }));
    }

    membersCache.sort((a, b) => {
      const ra = ROLE_RANK[a.role] ?? 9;
      const rb = ROLE_RANK[b.role] ?? 9;
      if (ra !== rb) return ra - rb;
      return String(a.displayName || "").localeCompare(String(b.displayName || ""), undefined, { sensitivity: "base" });
    });
    renderMembers();
    renderLeaderboard();
  } catch (err) {
    console.error(err);
    list.innerHTML = "";
    list.appendChild(el("p", "empty", "Could not load members. Please try again later."));
    renderLeaderboard(true);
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
  if (String(emailsById[u.id] || "").toLowerCase().includes(q)) return true;
  return false;
}

function renderMembers() {
  const list = $("memberList");
  const query = $("memberSearch") ? $("memberSearch").value : "";
  const users = membersCache.filter((u) => memberMatches(u, query));

  const count = $("membersCount");
  if (count) {
    const n = membersCache.length;
    count.textContent = `${n} ${n === 1 ? "account" : "accounts"} · open to see members`;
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

    // Who: avatar and name. Only the Owner also sees the email.
    const who = el("div", "member-who");
    const avatar = el("div", "avatar");
    renderAvatar(avatar, u.avatar || "", u.displayName || "?");
    who.appendChild(avatar);
    const info = el("div", "member-info");
    info.appendChild(el("strong", "", (u.displayName || "Member") + (u.id === currentUser.uid ? " (you)" : "")));
    if (profile.role === "owner") {
      info.appendChild(el("span", "", emailsById[u.id] || "No email"));
    } else {
      const roleBadge = el("span", "badge badge-" + roleInfo(currentRole).cls + " member-role", roleInfo(currentRole).badge);
      info.appendChild(roleBadge);
    }
    who.appendChild(info);
    row.appendChild(who);

    // Open the member profile modal.
    who.classList.add("member-open");
    who.setAttribute("role", "button");
    who.tabIndex = 0;
    who.title = "Open profile";
    who.addEventListener("click", () => openProfileModal(u));
    who.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openProfileModal(u);
      }
    });

    // Controls: Message and View profile for all. Role dropdown and Remove for Owner/Admin.
    const controls = el("div", "member-controls");
    const actions = el("div", "member-actions");
    const msgBtn = el("button", "btn btn-ghost btn-sm", "Message");
    msgBtn.type = "button";
    msgBtn.title = "Write a message for this member in the team chat";
    msgBtn.addEventListener("click", () => messageMember(u));
    actions.appendChild(msgBtn);
    const viewBtn = el("button", "btn btn-ghost btn-sm", "View profile");
    viewBtn.type = "button";
    viewBtn.addEventListener("click", () => openProfileModal(u));
    actions.appendChild(viewBtn);
    controls.appendChild(actions);
    if (!canManageRoles) {
      row.appendChild(controls);
      list.appendChild(row);
      continue;
    }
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
          const pick = menu.querySelector(".role-opt.selected") || menu.querySelector(".role-opt");
          if (pick) pick.focus();
        }
      });
      menu.addEventListener("keydown", (e) => {
        const opts = Array.prototype.slice.call(menu.querySelectorAll(".role-opt"));
        if (!opts.length) return;
        const i = opts.indexOf(document.activeElement);
        if (e.key === "ArrowDown") {
          e.preventDefault();
          opts[(i + 1) % opts.length].focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          opts[(i - 1 + opts.length) % opts.length].focus();
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          closeAllRoleMenus();
          trigger.focus();
        }
      });
    }
    const admin = el("div", "member-admin");
    admin.appendChild(roleWrap);

    if (profile.role === "owner" && u.id !== currentUser.uid) {
      const delBtn = el("button", "btn btn-danger btn-sm member-delete", "Remove");
      delBtn.type = "button";
      delBtn.title = "Delete this account and block its login";
      delBtn.addEventListener("click", () => removeMember(u, delBtn));
      admin.appendChild(delBtn);
    }
    controls.appendChild(admin);

    row.appendChild(controls);
    list.appendChild(row);
  }
}

/* ---------- Daily streak: save, display and fire animation ---------- */
const FLAME_SVG = '<svg class="flame-icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2c.6 3.3 2.6 5 4.2 6.9A7.2 7.2 0 0 1 18 14a6 6 0 0 1-12 0c0-1.7.6-3 1.7-4.2.3 1.2.9 2 1.8 2.5C9.8 8.6 10.6 5 12 2z"/><path fill="#fde68a" d="M12 11.2c.8 1.2 2.2 2 2.2 3.7a2.2 2.2 0 0 1-4.4 0c0-1 .5-1.6 1-2.2.3.5.6.8 1 .9-.1-.8-.1-1.6.2-2.4z"/></svg>';

function renderStreak() {
  if (!$("streakCount")) return;
  const today = localDayKey(new Date());
  const cur = effectiveStreak(profile);
  const best = Math.max(cur, normalizeStreak(profile.bestStreak));
  $("streakCount").textContent = String(cur);
  $("streakBest").textContent = String(best);

  const btn = $("streakBtn");
  const status = $("streakStatus");
  if (profile.lastStreakDay === today) {
    status.textContent = "You saved today. Come back tomorrow to grow the streak.";
    btn.disabled = true;
    btn.textContent = "Saved today";
    updateStreakReminder();
    return;
  }
  btn.disabled = false;
  btn.textContent = "Save today's streak";
  if (profile.lastStreakDay === yesterdayDayKey()) {
    status.textContent = "Save today to keep your streak going.";
  } else if (cur > 0) {
    status.textContent = "Your last save was more than a day ago. Save today to start again at 1.";
  } else {
    status.textContent = "Save your streak for today.";
  }
  updateStreakReminder();
}

// Small note on Overview: shows while today's streak is not saved yet.
function updateStreakReminder() {
  const box = $("streakReminder");
  if (!box) return;
  const today = localDayKey(new Date());
  const saved = profile.lastStreakDay === today;
  box.classList.toggle("hidden", saved);
  if (saved) return;
  const text = $("streakReminderText");
  if (!text) return;
  const cur = effectiveStreak(profile);
  if (profile.lastStreakDay === yesterdayDayKey()) {
    text.textContent = cur > 0
      ? `Your ${cur}-day streak is still alive. Save today to keep it going.`
      : "Save today's streak to keep it going.";
  } else if (cur > 0) {
    text.textContent = "Your streak can start again today. Save it now.";
  } else {
    text.textContent = "You have not saved today's streak yet.";
  }
}

// A short burst of flame shapes that rise from the bottom of the streak panel.
function playFireBurst() {
  const wrap = $("streakFire");
  const panel = $("streakPanel");
  if (!wrap) return;
  wrap.innerHTML = "";
  const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (reduce) {
    // No moving flames for members who ask for less motion.
    toast("Streak saved. Nice fire!");
    return;
  }

  const count = 30;
  for (let i = 0; i < count; i++) {
    const flame = document.createElement("span");
    flame.className = "flame";
    const size = 12 + Math.random() * 24;
    flame.style.left = (4 + Math.random() * 92) + "%";
    flame.style.setProperty("--size", size.toFixed(1) + "px");
    flame.style.setProperty("--dx", ((Math.random() - 0.5) * 60).toFixed(0) + "px");
    flame.style.setProperty("--rise", (130 + Math.random() * 120).toFixed(0) + "px");
    flame.style.setProperty("--rot", ((Math.random() - 0.5) * 50).toFixed(0) + "deg");
    flame.style.animationDelay = (Math.random() * 0.35).toFixed(2) + "s";
    flame.style.animationDuration = (0.85 + Math.random() * 0.45).toFixed(2) + "s";
    wrap.appendChild(flame);
  }
  if (panel) {
    panel.classList.remove("burning");
    // Restart the glow animation even when the member saves again quickly.
    void panel.offsetWidth;
    panel.classList.add("burning");
    setTimeout(() => panel.classList.remove("burning"), 1300);
  }
  setTimeout(() => { wrap.innerHTML = ""; }, 1700);
}

(function initStreak() {
  const btn = $("streakBtn");
  if (!btn) return;
  btn.addEventListener("click", async () => {
    if (!currentUser) return;
    const msg = $("streakMsg");
    const today = localDayKey(new Date());
    if (profile.lastStreakDay === today) {
      showMsg(msg, "You already saved today. Come back tomorrow.", "info");
      return;
    }

    const keepsGoing = profile.lastStreakDay === yesterdayDayKey();
    const next = keepsGoing ? normalizeStreak(profile.streak) + 1 : 1;
    const best = Math.max(normalizeStreak(profile.bestStreak), next);
    btn.disabled = true;
    try {
      await updateDoc(doc(db, "users", currentUser.uid), {
        streak: next,
        bestStreak: best,
        lastStreakDay: today
      });
      profile.streak = next;
      profile.bestStreak = best;
      profile.lastStreakDay = today;
      const cached = membersCache.find((m) => m.id === currentUser.uid);
      if (cached) {
        cached.streak = next;
        cached.bestStreak = best;
        cached.lastStreakDay = today;
      }
      showMsg(msg, next > 1 ? `Streak saved. ${next} days in a row!` : "Streak saved. Day 1!", "ok");
      renderStreak();
      renderLeaderboard();
      playFireBurst();
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not save the streak. Try again.", "error");
      renderStreak();
    }
  });
})();

/* ---------- Leaderboard: one section, two tabs (Worth and Streak) ---------- */
// Every active member sees the lists. Only the Owner can change a worth.
function lbRow(u, rank, activeValue, rightNode, topTag) {
  const role = ROLE_INFO[u.role] ? u.role : "member";
  const row = el("button", "lb-row" + (u.id === currentUser.uid ? " self" : ""));
  row.type = "button";
  row.title = "Open profile";
  if (rank <= 3 && activeValue > 0) row.classList.add("lb-top-" + rank);

  row.appendChild(el("span", "lb-rank", String(rank)));
  const avatar = el("div", "avatar");
  renderAvatar(avatar, u.avatar || "", u.displayName || "?");
  row.appendChild(avatar);

  const info = el("span", "lb-info");
  info.appendChild(el("strong", "", (u.displayName || "Member") + (u.id === currentUser.uid ? " (you)" : "")));
  info.appendChild(el("span", "badge badge-" + roleInfo(role).cls, roleInfo(role).badge));
  row.appendChild(info);

  if (topTag) rightNode.appendChild(el("span", "lb-streak-tag", topTag));
  row.appendChild(rightNode);
  row.addEventListener("click", () => openProfileModal(u));
  return row;
}

function renderLeaderboard(failed) {
  const worthList = $("leaderboardList");
  const streakList = $("leaderboardStreakList");
  if (!worthList || !streakList) return;
  worthList.innerHTML = "";
  streakList.innerHTML = "";

  if (failed) {
    worthList.appendChild(el("p", "empty", "Could not load the leaderboard. Please try again later."));
    streakList.appendChild(el("p", "empty", "Could not load the leaderboard. Please try again later."));
    return;
  }
  if (!membersCache.length) {
    worthList.appendChild(el("p", "empty", "No members yet."));
    streakList.appendChild(el("p", "empty", "No members yet."));
    return;
  }

  const byName = (a, b) => String(a.displayName || "").localeCompare(String(b.displayName || ""), undefined, { sensitivity: "base" });

  // Worth tab: highest worth first.
  const worthSorted = membersCache.slice().sort((a, b) => {
    const d = normalizeWorth(b.worth) - normalizeWorth(a.worth);
    return d || byName(a, b);
  });
  worthSorted.forEach((u, i) => {
    const worth = normalizeWorth(u.worth);
    const val = el("span", "lb-worth");
    const num = el("span", "lb-worth-num");
    fillWorthNode(num, worth);
    val.appendChild(num);
    worthList.appendChild(lbRow(u, i + 1, worth, val, i === 0 && worth > 0 ? "Top worth" : ""));
  });

  // Streak tab: longest current streak first, then the best streak.
  const streakSorted = membersCache.slice().sort((a, b) => {
    const d = effectiveStreak(b) - effectiveStreak(a);
    if (d) return d;
    const db = normalizeStreak(b.bestStreak) - normalizeStreak(a.bestStreak);
    return db || byName(a, b);
  });
  streakSorted.forEach((u, i) => {
    const streak = effectiveStreak(u);
    const val = el("span", "lb-streak");
    const num = el("span", "lb-streak-num");
    const icon = document.createElement("span");
    icon.innerHTML = FLAME_SVG;
    num.appendChild(icon.firstChild);
    num.appendChild(document.createTextNode(streak + (streak === 1 ? " day" : " days")));
    val.appendChild(num);
    streakList.appendChild(lbRow(u, i + 1, streak, val, i === 0 && streak > 0 ? "Top streak" : ""));
  });
}

function setLbTab(name) {
  const worthOn = name !== "streak";
  const tabW = $("lbTabWorth");
  const tabS = $("lbTabStreak");
  const listW = $("leaderboardList");
  const listS = $("leaderboardStreakList");
  if (!tabW || !tabS || !listW || !listS) return;
  tabW.classList.toggle("active", worthOn);
  tabS.classList.toggle("active", !worthOn);
  tabW.setAttribute("aria-selected", String(worthOn));
  tabS.setAttribute("aria-selected", String(!worthOn));
  listW.classList.toggle("hidden", !worthOn);
  listS.classList.toggle("hidden", worthOn);
}

(function initLeaderboard() {
  const btn = $("leaderboardRefresh");
  if (btn) {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      await loadMembers();
      btn.disabled = false;
    });
  }
  const tabW = $("lbTabWorth");
  const tabS = $("lbTabStreak");
  if (tabW) tabW.addEventListener("click", () => setLbTab("worth"));
  if (tabS) tabS.addEventListener("click", () => setLbTab("streak"));
  // Load fresh values when a member opens the Leaderboard section.
  document.querySelectorAll('.side-link[data-section="leaderboard"]').forEach((b) => {
    b.addEventListener("click", () => { loadMembers(); });
  });
})();

/* ---------- Leaderboard seasons: history list and New season (Owner) ---------- */
function watchSeasons() {
  if (!currentUser) return;
  if (!seasonUnsub) {
    seasonUnsub = onSnapshot(doc(db, "meta", "season"), (snap) => {
      const d = snap.exists() ? snap.data() : null;
      seasonNumber = d && Number.isInteger(d.number) && d.number >= 1 ? d.number : 1;
      seasonStartedAt = d && d.startedAt ? d.startedAt : null;
      renderSeasonInfo();
    }, (err) => console.error("Season watch failed:", err));
  }
  if (!seasonsUnsub) {
    seasonsUnsub = onSnapshot(collection(db, "seasons"), (snap) => {
      seasonsData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      seasonsData.sort((a, b) => (Number(b.number) || 0) - (Number(a.number) || 0));
      renderSeasonHistory();
    }, (err) => {
      console.error("Season history watch failed:", err);
      renderSeasonHistory(true);
    });
  }
}

function renderSeasonInfo() {
  const badge = $("seasonBadge");
  if (badge) badge.textContent = "Season " + seasonNumber;
}

function seasonTopList(title, list, coin, valueText) {
  const col = el("div", "season-col");
  col.appendChild(el("p", "season-col-title", title));
  if (!list.length) {
    col.appendChild(el("p", "empty", "No values."));
    return col;
  }
  const ol = el("ol", "season-top");
  list.slice(0, 5).forEach((r) => {
    const li = el("li", "season-top-row");
    li.appendChild(el("span", "season-top-name", r.name || "Member"));
    const val = el("span", "season-top-val");
    if (coin) {
      const img = document.createElement("img");
      img.src = "assets/coin.svg?v=2.1.4";
      img.alt = "";
      img.className = "coin-icon";
      img.width = 14;
      img.height = 14;
      val.appendChild(img);
    }
    val.appendChild(document.createTextNode(valueText(r)));
    li.appendChild(val);
    ol.appendChild(li);
  });
  col.appendChild(ol);
  return col;
}

function renderSeasonHistory(failed) {
  const box = $("seasonHistory");
  if (!box) return;
  box.innerHTML = "";
  if (failed) {
    box.appendChild(el("p", "empty", "Could not load the season history. Please try again later."));
    return;
  }
  if (!seasonsData.length) {
    box.appendChild(el("p", "empty", "No finished seasons yet. The Owner can start a new season to save the current results here."));
    return;
  }
  for (const s of seasonsData) {
    const card = el("article", "season-card");
    const head = el("div", "season-card-head");
    head.appendChild(el("strong", "", "Season " + (Number(s.number) || "?")));
    const ended = tsMillis(s.endedAt);
    const meta = "Ended " + (ended ? formatDate(ended) : "date unknown") + (s.endedByName ? " · by " + s.endedByName : "");
    head.appendChild(el("span", "season-card-meta", meta));
    card.appendChild(head);
    const cols = el("div", "season-cols");
    cols.appendChild(seasonTopList("Top worth", Array.isArray(s.worth) ? s.worth : [], true, (r) => formatWorth(r.worth)));
    cols.appendChild(seasonTopList("Top streak", Array.isArray(s.streak) ? s.streak : [], false, (r) => {
      const n = Math.max(normalizeStreak(r.bestStreak), normalizeStreak(r.streak));
      return n + (n === 1 ? " day" : " days");
    }));
    card.appendChild(cols);
    box.appendChild(card);
  }
}

async function startNewSeason() {
  if (!currentUser || profile.role !== "owner") return;
  const btn = $("newSeasonBtn");
  const finishing = seasonNumber;
  const ok = window.confirm(
    `Start season ${finishing + 1}? The results of season ${finishing} go to the history list. ` +
    "The worth of every member goes back to 0. Streaks stay. This cannot be undone."
  );
  if (!ok) return;
  btn.disabled = true;
  try {
    // Fresh member list: the saved results and the reset use the newest values.
    const snap = await getDocs(collection(db, "users"));
    const users = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const byName = (a, b) => String(a.displayName || "").localeCompare(String(b.displayName || ""), undefined, { sensitivity: "base" });

    const worthTop = users
      .filter((u) => normalizeWorth(u.worth) > 0)
      .sort((a, b) => normalizeWorth(b.worth) - normalizeWorth(a.worth) || byName(a, b))
      .slice(0, 10)
      .map((u) => ({
        name: u.displayName || "Member",
        role: ROLE_INFO[u.role] ? u.role : "member",
        worth: normalizeWorth(u.worth)
      }));

    const streakTop = users
      .filter((u) => normalizeStreak(u.bestStreak) > 0 || effectiveStreak(u) > 0)
      .sort((a, b) => {
        const sb = Math.max(normalizeStreak(b.bestStreak), effectiveStreak(b));
        const sa = Math.max(normalizeStreak(a.bestStreak), effectiveStreak(a));
        return sb - sa || byName(a, b);
      })
      .slice(0, 10)
      .map((u) => ({
        name: u.displayName || "Member",
        role: ROLE_INFO[u.role] ? u.role : "member",
        streak: effectiveStreak(u),
        bestStreak: Math.max(normalizeStreak(u.bestStreak), effectiveStreak(u))
      }));

    // 1. Save this season's results to the history list.
    await setDoc(doc(db, "seasons", "season-" + finishing), {
      number: finishing,
      startedAt: seasonStartedAt || null,
      endedAt: serverTimestamp(),
      endedBy: currentUser.uid,
      endedByName: profile.displayName || "Owner",
      worth: worthTop,
      streak: streakTop
    });

    // 2. Reset the worth of every member who has one. Streaks stay. Batches of 400 writes.
    const reset = users.filter((u) => normalizeWorth(u.worth) > 0);
    for (let i = 0; i < reset.length; i += 400) {
      const batch = writeBatch(db);
      reset.slice(i, i + 400).forEach((u) => {
        batch.update(doc(db, "users", u.id), { worth: 0 });
      });
      await batch.commit();
    }

    // 3. Open the next season. The live listener updates the badge.
    await setDoc(doc(db, "meta", "season"), {
      number: finishing + 1,
      startedAt: serverTimestamp(),
      startedBy: currentUser.uid
    });

    // 4. Update this page at once.
    if (reset.some((u) => u.id === currentUser.uid)) {
      profile.worth = 0;
      renderPass();
    }
    await loadMembers();
    toast(`Season ${finishing + 1} started.`);
  } catch (err) {
    console.error(err);
    toast("Could not start the new season. Please try again later.");
  } finally {
    btn.disabled = false;
  }
}

(function initSeason() {
  const btn = $("newSeasonBtn");
  if (btn) btn.addEventListener("click", startNewSeason);
})();

// Open the Messages page in a private chat with this member.
function messageMember(u) {
  if (u.id === currentUser.uid) {
    location.href = "chat.html";
    return;
  }
  location.href = "chat.html?dm=" + encodeURIComponent(u.id);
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
  const label = u.displayName || emailsById[u.id] || "this member";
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

    // Event sign-ups of this member.
    try {
      const eventsSnap = await getDocs(collection(db, "events"));
      for (const ev of eventsSnap.docs) {
        await deleteDoc(doc(db, "events", ev.id, "signups", u.id));
      }
    } catch (err) {
      console.error("Sign-up cleanup failed:", err);
    }

    // Block the login, then delete the profile. The member pass number stays taken in "passes".
    await setDoc(doc(db, "removed", u.id), { at: serverTimestamp(), by: currentUser.uid });
    await deleteDoc(doc(db, "users", u.id));
    // Delete the private email record too.
    try {
      await deleteDoc(doc(db, "emails", u.id));
    } catch (err) {
      console.error("Email delete failed:", err);
    }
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
  const gameId = $("gameId").value.trim();
  const twitch = $("twitch").value.trim();
  const youtube = $("youtube").value.trim();
  const x = $("xLink").value.trim();

  if (name.length < 2 || name.length > 32) {
    showMsg(msg, "The display name must have 2 to 32 characters.", "error");
    return;
  }
  if (gameId.length > 60) {
    showMsg(msg, "The game ID can have up to 60 characters.", "error");
    return;
  }
  if (twitch.length > 200 || youtube.length > 200 || x.length > 200) {
    showMsg(msg, "A social link can have up to 200 characters.", "error");
    return;
  }

  $("saveProfileBtn").disabled = true;
  try {
    if (name !== profile.displayName) await updateProfile(currentUser, { displayName: name });
    await updateDoc(doc(db, "users", currentUser.uid), { displayName: name, gameId, twitch, youtube, x });
    profile.displayName = name;
    profile.gameId = gameId;
    profile.twitch = twitch;
    profile.youtube = youtube;
    profile.x = x;
    const cached = membersCache.find((m) => m.id === currentUser.uid);
    if (cached) Object.assign(cached, { displayName: name, gameId, twitch, youtube, x });
    renderHeader();
    renderPass();
    renderProfile();
    showMsg(msg, "Profile saved.", "ok");
    toast("Profile saved.");
    await loadTickets();
    if (activeId) await openTicket(activeId);
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not save the profile. Try again.", "error");
  } finally {
    $("saveProfileBtn").disabled = false;
  }
});

/* ---------- Member pass tilt ---------- */
(function initPassTilt() {
  const pass = $("passCard");
  if (!pass) return;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)");
  // Members who ask for less motion get no tilt.
  if (reduce && reduce.matches) return;
  pass.addEventListener("mousemove", (e) => {
    if (reduce && reduce.matches) {
      pass.style.transform = "";
      return;
    }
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
// Keep the Tab key inside an open dialog.
function trapFocus(e, box) {
  if (e.key !== "Tab" || !box) return;
  const items = Array.prototype.slice.call(box.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )).filter((n) => n.offsetParent !== null);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

let deleteOpener = null;

function openDeleteModal() {
  deleteOpener = document.activeElement;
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
  if (deleteOpener && deleteOpener.focus) deleteOpener.focus({ preventScroll: true });
  deleteOpener = null;
}

$("openDeleteBtn").addEventListener("click", openDeleteModal);
$("cancelDeleteBtn").addEventListener("click", closeDeleteModal);
$("deleteModal").addEventListener("click", (e) => {
  if (e.target === $("deleteModal")) closeDeleteModal();
});
$("deleteModal").addEventListener("keydown", (e) => trapFocus(e, $("deleteModal").querySelector(".modal")));
$("profileModal").addEventListener("keydown", (e) => trapFocus(e, $("profileModal").querySelector(".modal")));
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

  // 2c. Event sign-ups of this account.
  try {
    const eventsSnap = await getDocs(collection(db, "events"));
    for (const ev of eventsSnap.docs) await deleteDoc(doc(db, "events", ev.id, "signups", uid));
  } catch (err) {
    console.error("Sign-up cleanup failed:", err);
  }

  // 2d. Private messages written by this account, in every private chat.
  try {
    const usersSnap = await getDocs(collection(db, "users"));
    for (const u of usersSnap.docs) {
      if (u.id === uid) continue;
      const dmId = [uid, u.id].sort().join("__");
      const dmSnap = await getDocs(collection(db, "dms", dmId, "messages"));
      for (const m of dmSnap.docs) {
        if (m.data().authorId === uid) await deleteDoc(m.ref);
      }
    }
  } catch (err) {
    console.error("Private message cleanup failed:", err);
  }

  // 3. When the Owner leaves, free the Owner spot so the next account can claim it.
  //    This is best effort: a blocked step here must not stop the account deletion.
  if (profile.role === "owner") {
    try {
      await deleteDoc(doc(db, "meta", "owner"));
    } catch (err) {
      console.error("Owner hand-over failed:", err);
    }
  }

  // 4. Delete the private email record, the profile and the login account.
  //    The member pass document stays in "passes", so the number stays taken.
  try {
    await deleteDoc(doc(db, "emails", uid));
  } catch (err) {
    console.error("Email delete failed:", err);
  }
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
    watchOwnTicketReplies();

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
  const q = ticketQuery.trim().toLowerCase();
  const shown = tickets.filter((t) => {
    if (ticketFilter !== "all" && (t.status || "open") !== ticketFilter) return false;
    if (!q) return true;
    const hay = [t.title || "", t.category || "", isStaff ? (t.authorName || "") : ""].join(" ").toLowerCase();
    return hay.includes(q);
  });
  if (!shown.length) {
    list.appendChild(el("p", "empty", q ? `No tickets match "${ticketQuery.trim()}".` : `No ${ticketFilter} tickets.`));
    return;
  }
  for (const t of shown) {
    const item = el("button", "ticket-item" + (t.id === activeId ? " active" : ""));
    item.type = "button";
    item.dataset.ticketId = t.id;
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

// Search tickets by title, category or (for staff) member name.
(function initTicketSearch() {
  const input = $("ticketSearch");
  if (!input) return;
  input.addEventListener("input", () => {
    ticketQuery = input.value;
    renderTicketList();
  });
})();

/* ---------- Ticket reply alert: red dot on the Tickets link ---------- */
// The last staff reply the member saw (in this browser) for each own ticket.
function loadTicketSeen() {
  if (!currentUser) return {};
  try {
    const raw = window.localStorage.getItem("fynxTicketSeen:" + currentUser.uid);
    const map = raw ? JSON.parse(raw) : {};
    return map && typeof map === "object" ? map : {};
  } catch (err) {
    return {};
  }
}

function saveTicketSeen() {
  if (!currentUser) return;
  try {
    window.localStorage.setItem("fynxTicketSeen:" + currentUser.uid, JSON.stringify(ticketSeen));
  } catch (err) {
    // Browser storage can be off. The dot still works until the page closes.
  }
}

function markTicketSeen(id) {
  const latest = ticketReplyLatest[id] || 0;
  if (!latest || latest <= (ticketSeen[id] || 0)) return;
  ticketSeen[id] = latest;
  saveTicketSeen();
  updateTicketsNavDot();
}

function updateTicketsNavDot() {
  const dot = $("ticketsNavDot");
  if (!dot || !currentUser) return;
  let unread = false;
  for (const t of tickets) {
    if (t.authorId !== currentUser.uid) continue;
    const latest = ticketReplyLatest[t.id] || 0;
    if (latest && latest > (ticketSeen[t.id] || 0)) {
      unread = true;
      break;
    }
  }
  dot.classList.toggle("hidden", !unread);
  const link = dot.closest ? dot.closest(".side-link") : null;
  if (link) {
    if (unread) link.setAttribute("aria-label", "Tickets: new staff reply");
    else link.removeAttribute("aria-label");
  }
}

// Watch the replies of the own tickets, so a new staff reply shows the dot
// also when the ticket was closed and the page was loaded again.
function watchOwnTicketReplies() {
  if (!currentUser) return;
  const mine = tickets.filter((t) => t.authorId === currentUser.uid);
  const ids = new Set(mine.map((t) => t.id));
  for (const id of Object.keys(ticketReplyUnsubs)) {
    if (ids.has(id)) continue;
    try { ticketReplyUnsubs[id](); } catch (err) { console.error(err); }
    delete ticketReplyUnsubs[id];
    delete ticketReplyLatest[id];
  }
  for (const id of ids) {
    if (ticketReplyUnsubs[id]) continue;
    ticketReplyUnsubs[id] = onSnapshot(collection(db, "tickets", id, "replies"), (snap) => {
      let latest = 0;
      snap.docs.forEach((d) => {
        const r = d.data();
        if (!r.isStaff || r.authorId === currentUser.uid) return;
        const ms = tsMillis(r.createdAt);
        if (ms > latest) latest = ms;
      });
      ticketReplyLatest[id] = latest;
      if (activeId === id) markTicketSeen(id);
      updateTicketsNavDot();
    }, (err) => console.error("Reply watch failed:", err));
  }
  updateTicketsNavDot();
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
    const ticketRef = doc(collection(db, "tickets"));
    const firstReplyRef = doc(collection(db, "tickets", ticketRef.id, "replies"));
    const authorName = profile.displayName || "Member";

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
// On phones the open ticket covers the screen, like a chat room.
// On computers the thread shows beside the ticket list.
const ticketMobile = window.matchMedia ? window.matchMedia("(max-width: 900px)") : { matches: false };
let ticketHistory = false;

function setTicketView(open) {
  const grid = $("ticketsGrid");
  if (!grid) return;
  grid.classList.toggle("ticket-view-thread", !!open);
  document.body.classList.toggle("ticket-room-open", !!open);
  // The section has a small entrance transform. Remove it while the ticket is
  // open, so the fixed ticket view covers the whole screen.
  const sec = grid.closest ? grid.closest(".dash-sec") : null;
  if (sec) sec.classList.toggle("ticket-open", !!open);
  // Lock the page behind the full-screen ticket view on phones.
  document.documentElement.style.overflow = open && ticketMobile.matches ? "hidden" : "";
  if (open) $("threadPanel").scrollTop = 0;
}

// Rotate or resize the phone while a ticket is open: update the view and the lock.
if (ticketMobile.addEventListener) {
  ticketMobile.addEventListener("change", () => {
    if (activeId) setTicketView(true);
  });
}

// Phone: the system Back button closes the open ticket, like the Messages page.
window.addEventListener("popstate", () => {
  if (!ticketHistory) return;
  const state = history.state;
  if (state && state.fynxTicket) return;
  ticketHistory = false;
  if (activeId) closeThread(true);
});

function closeThread(fromHistory) {
  const lastId = activeId;
  if (threadUnsub) {
    threadUnsub();
    threadUnsub = null;
  }
  activeId = null;
  $("thread").classList.add("hidden");
  $("threadEmpty").classList.remove("hidden");
  setTicketView(false);
  renderTicketList();
  if (ticketHistory && !fromHistory) {
    ticketHistory = false;
    try { history.back(); } catch (err) {}
  }
  if (lastId && ticketMobile.matches) {
    const item = Array.prototype.slice.call(document.querySelectorAll(".ticket-item"))
      .find((n) => n.dataset.ticketId === lastId);
    if (item) item.focus({ preventScroll: true });
  }
}

// Back button in the phone ticket view: close the ticket and show the list.
$("threadBack").addEventListener("click", () => {
  closeThread();
  const sec = document.querySelector('.dash-sec[data-sec="tickets"]');
  if (sec) sec.scrollIntoView({ block: "start" });
});

// Another dashboard screen opened: close the open ticket on phones.
window.addEventListener("fynx:section", (e) => {
  if (e.detail !== "tickets" && activeId) closeThread();
});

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
  setTicketView(true);
  markTicketSeen(id);
  if (ticketMobile.matches) {
    // One history entry for the open ticket, so system Back returns to the list.
    if (!ticketHistory) {
      try {
        history.pushState({ fynxTicket: 1 }, "", location.href);
        ticketHistory = true;
      } catch (err) {}
    }
    $("threadBack").focus({ preventScroll: true });
  }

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
      authorName: profile.displayName || "Member",
      authorAvatar: profile.avatar || "",
      body,
      isStaff,
      createdAt: serverTimestamp()
    });

    // Staff replies set the ticket to "answered". The reply is saved already,
    // so a failed status change must not show a send error.
    const ticket = tickets.find((t) => t.id === activeId);
    const nextStatus = isStaff && ticket && ticket.authorId !== currentUser.uid ? "answered" : "open";
    if (!ticket || (ticket.status || "open") !== nextStatus) {
      try {
        await updateDoc(doc(db, "tickets", activeId), {
          updatedAt: serverTimestamp(),
          status: nextStatus
        });
      } catch (err) {
        console.error("Ticket status update failed:", err);
      }
    }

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
// One document holds the latest announcement. Every signed-in member reads it live.
// Only the Owner and Admin write or delete it. Each new announcement also opens a big popup once.
function broadcastKey(data) {
  return data && data.body
    ? `${data.authorId || ""}|${data.body || ""}|${tsMillis(data.createdAt)}`
    : "";
}

function hashText(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

// The same announcement shows the same motivational headline for every member.
const ANNOUNCE_HEADS = [
  { kicker: "Eyes on the prize", title: "Time to level up." },
  { kicker: "One team, one goal", title: "Push past your limits." },
  { kicker: "Every round counts", title: "Make this one count." },
  { kicker: "Hard work wins", title: "Show up. Go again." },
  { kicker: "The grind never stops", title: "Bring your best today." },
  { kicker: "From the FYNX staff", title: "We rise together." }
];

function loadBroadcastSeen() {
  if (!currentUser) return "";
  try {
    return window.localStorage.getItem("fynxSeenBroadcast:" + currentUser.uid) || "";
  } catch (err) {
    return "";
  }
}

function saveBroadcastSeen(key) {
  if (!currentUser || !key) return;
  try {
    window.localStorage.setItem("fynxSeenBroadcast:" + currentUser.uid, key);
  } catch (err) {
    // Browser storage can be off. The popup then shows on the next open.
  }
}

let announceOpener = null;

// Announcement text is plain text with 2 simple marks:
//   "# " at the start of a line makes the line big.
//   "**text**" makes the text bold.
function plainAnnouncement(text) {
  return String(text || "")
    .split("\n")
    .map((line) => line.replace(/^#\s+/, "").replace(/\*\*(.+?)\*\*/g, "$1"))
    .join("\n");
}

// Paint the announcement text into a node. The text is never read as HTML.
function paintAnnouncementText(node, text) {
  node.innerHTML = "";
  String(text || "").split("\n").forEach((raw) => {
    const big = /^#\s+/.test(raw);
    const line = big ? raw.replace(/^#\s+/, "") : raw;
    if (!line.trim()) return;
    const p = document.createElement("p");
    if (big) p.className = "announce-big";
    let rest = line;
    while (rest) {
      const open = rest.indexOf("**");
      const close = open >= 0 ? rest.indexOf("**", open + 2) : -1;
      if (open < 0 || close < 0) {
        p.appendChild(document.createTextNode(rest));
        break;
      }
      if (open > 0) p.appendChild(document.createTextNode(rest.slice(0, open)));
      const strong = document.createElement("strong");
      strong.textContent = rest.slice(open + 2, close);
      p.appendChild(strong);
      rest = rest.slice(close + 2);
    }
    node.appendChild(p);
  });
}

function paintAnnouncement() {
  const data = broadcastData;
  if (!data || !data.body) return;
  const head = ANNOUNCE_HEADS[hashText(broadcastKey(data)) % ANNOUNCE_HEADS.length];
  $("announceKicker").textContent = head.kicker;
  $("announceTitle").textContent = head.title;
  paintAnnouncementText($("announceBody"), data.body);
  $("announceTime").textContent = formatDate(tsMillis(data.createdAt));
  const name = data.authorName || "FYNX Staff";
  $("announceAuthor").textContent = name;
  // Author photo: saved with the announcement. Old announcements fall back to the member profile.
  let avatar = typeof data.authorAvatar === "string" ? data.authorAvatar : "";
  if (!avatar) {
    if (currentUser && data.authorId === currentUser.uid && profile.avatar) avatar = profile.avatar;
    else {
      const cached = membersCache.find((m) => m.id === data.authorId);
      if (cached && cached.avatar) avatar = cached.avatar;
    }
  }
  renderAvatar($("announceAvatar"), avatar, name);
  const info = ROLE_INFO[data.authorRole] || { badge: "Staff", cls: "role-member" };
  const roleEl = $("announceRole");
  roleEl.textContent = info.badge;
  roleEl.className = "badge badge-" + info.cls;
  // Announcement picture: only a data URL image is accepted.
  const img = $("announceImg");
  const pic = typeof data.image === "string" && /^data:image\//.test(data.image) ? data.image : "";
  if (pic) {
    img.src = pic;
    img.classList.remove("hidden");
  } else {
    img.removeAttribute("src");
    img.classList.add("hidden");
  }
}

function openAnnouncement() {
  if (!broadcastData || !broadcastData.body) return;
  paintAnnouncement();
  if ($("announceModal").classList.contains("hidden")) announceOpener = document.activeElement;
  $("announceModal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  setTimeout(() => {
    const go = $("announceGoBtn");
    if (go) go.focus({ preventScroll: true });
  }, 50);
}

function closeAnnouncement() {
  $("announceModal").classList.add("hidden");
  if ($("deleteModal").classList.contains("hidden")) document.body.style.overflow = "";
  if (announceOpener && announceOpener.focus && announceOpener !== document.body) {
    announceOpener.focus({ preventScroll: true });
  }
  announceOpener = null;
}

$("broadcastOpenBtn").addEventListener("click", openAnnouncement);
$("announceCloseBtn").addEventListener("click", closeAnnouncement);
$("announceGoBtn").addEventListener("click", closeAnnouncement);
$("announceModal").addEventListener("click", (e) => {
  if (e.target === $("announceModal")) closeAnnouncement();
});
$("announceModal").addEventListener("keydown", (e) => trapFocus(e, $("announceModal").querySelector(".announce-modal")));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("announceModal").classList.contains("hidden")) closeAnnouncement();
});

function watchBroadcast() {
  if (broadcastUnsub || !currentUser) return;
  let ready = false;
  let lastKey = "";
  broadcastUnsub = onSnapshot(doc(db, "broadcasts", "latest"), (snap) => {
    broadcastData = snap.exists() ? snap.data() : null;
    const key = broadcastKey(broadcastData);
    const changed = key !== lastKey;
    // A new announcement from another member: notify in the desktop app.
    if (ready && changed && key && broadcastData.authorId !== currentUser.uid) {
      notifyDesktop("New announcement", String(broadcastData.body || "").slice(0, 170));
    }
    if (changed) {
      // The author sees the own new announcement as a preview.
      const mine = ownBroadcastPending && !!key && broadcastData.authorId === currentUser.uid;
      lastKey = key;
      if (key && (broadcastData.authorId !== currentUser.uid || mine) && key !== loadBroadcastSeen()) {
        saveBroadcastSeen(key);
        openAnnouncement();
      }
      ownBroadcastPending = false;
    }
    ready = true;
    renderBroadcast();
  }, (err) => {
    console.error(err);
    const bodyEl = $("broadcastBody");
    if (bodyEl) {
      bodyEl.textContent = "Could not load the announcement.";
      bodyEl.classList.add("none");
    }
  });
}

function renderBroadcast() {
  const bodyEl = $("broadcastBody");
  if (!bodyEl) return;
  const has = !!(broadcastData && broadcastData.body);
  bodyEl.textContent = has ? plainAnnouncement(broadcastData.body) : "No announcement yet.";
  bodyEl.classList.toggle("none", !has);
  $("broadcastTime").textContent = has ? formatDate(tsMillis(broadcastData.createdAt)) : "";
  $("broadcastMeta").classList.toggle("hidden", !has);
  $("broadcastBy").textContent = has ? "by " + (broadcastData.authorName || "Staff") : "";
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
  if (!body) return showMsg(msg, "Write the announcement first.", "error");

  btn.disabled = true;
  showMsg(msg, "", "");
  ownBroadcastPending = true;
  try {
    const docData = {
      authorId: currentUser.uid,
      authorName: profile.displayName || "Member",
      authorRole: profile.role,
      authorAvatar: profile.avatar || "",
      body,
      createdAt: serverTimestamp()
    };
    if (broadcastImage) docData.image = broadcastImage;
    await setDoc(doc(db, "broadcasts", "latest"), docData);
    input.value = "";
    clearBroadcastImage();
    showMsg(msg, "", "");
    toast("Announcement sent to all members.");
  } catch (err) {
    ownBroadcastPending = false;
    console.error(err);
    showMsg(msg, "Could not send the announcement. Try again.", "error");
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Announcement composer: big text, bold text and one picture ---------- */
function clearBroadcastImage() {
  broadcastImage = "";
  const fileEl = $("broadcastImageInput");
  if (fileEl) fileEl.value = "";
  const box = $("broadcastImagePreview");
  if (box) box.classList.add("hidden");
  const img = $("broadcastImagePreviewImg");
  if (img) img.removeAttribute("src");
}

// Add or remove "# " at the start of the selected lines.
function toggleBigLines() {
  const ta = $("broadcastInput");
  if (!ta) return;
  const v = ta.value;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const lineStart = v.lastIndexOf("\n", start - 1) + 1;
  let lineEnd = v.indexOf("\n", end);
  if (lineEnd === -1) lineEnd = v.length;
  const block = v.slice(lineStart, lineEnd);
  const lines = block.split("\n");
  const allBig = lines.some((l) => l.trim()) && lines.every((l) => !l.trim() || /^#\s+/.test(l));
  const next = lines.map((l) => {
    if (allBig) return l.replace(/^#\s+/, "");
    if (!l.trim()) return l;
    return /^#\s+/.test(l) ? l : "# " + l;
  }).join("\n");
  ta.value = v.slice(0, lineStart) + next + v.slice(lineEnd);
  ta.focus();
  ta.setSelectionRange(lineStart, lineEnd + next.length - block.length);
}

// Put "**" around the selected text, or take the marks away.
function toggleBoldText() {
  const ta = $("broadcastInput");
  if (!ta) return;
  const v = ta.value;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const sel = v.slice(start, end);
  if (!sel) {
    ta.value = v.slice(0, start) + "****" + v.slice(end);
    ta.focus();
    ta.setSelectionRange(start + 2, start + 2);
    return;
  }
  if (v.slice(start - 2, start) === "**" && v.slice(end, end + 2) === "**") {
    ta.value = v.slice(0, start - 2) + sel + v.slice(end + 2);
    ta.focus();
    ta.setSelectionRange(start - 2, end - 2);
    return;
  }
  ta.value = v.slice(0, start) + "**" + sel + "**" + v.slice(end);
  ta.focus();
  ta.setSelectionRange(start + 2, end + 2);
}

$("broadcastBigBtn").addEventListener("click", toggleBigLines);
$("broadcastBoldBtn").addEventListener("click", toggleBoldText);
$("broadcastImageRemove").addEventListener("click", () => {
  clearBroadcastImage();
  showMsg($("broadcastMsg"), "", "");
});
$("broadcastImageInput").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const msg = $("broadcastMsg");
  if (!file.type.startsWith("image/")) {
    showMsg(msg, "Choose an image file (JPG or PNG).", "error");
    e.target.value = "";
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    showMsg(msg, "The picture is too big. Use a picture below 8 MB.", "error");
    e.target.value = "";
    return;
  }
  try {
    showMsg(msg, "Adding picture...", "info");
    const dataUrl = await compressPicture(file, 760, 0.8);
    if (dataUrl.length > 380000) {
      showMsg(msg, "The picture is too big. Choose a smaller one.", "error");
      e.target.value = "";
      return;
    }
    broadcastImage = dataUrl;
    $("broadcastImagePreviewImg").src = dataUrl;
    $("broadcastImagePreview").classList.remove("hidden");
    showMsg(msg, "", "");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not read the picture. Try again.", "error");
  }
});

$("broadcastDeleteBtn").addEventListener("click", async () => {
  if (!currentUser || !canManageRoles) return;
  if (!window.confirm("Delete the announcement? This cannot be undone.")) return;
  const btn = $("broadcastDeleteBtn");
  btn.disabled = true;
  try {
    await deleteDoc(doc(db, "broadcasts", "latest"));
    toast("Announcement deleted.");
  } catch (err) {
    console.error(err);
    toast("Could not delete the announcement. Please try again later.");
  } finally {
    btn.disabled = false;
  }
});

/* ---------- Desktop app notifications ---------- */
function notifyDesktop(title, body) {
  try {
    if (window.fynxDesktop && typeof window.fynxDesktop.notify === "function") {
      window.fynxDesktop.notify(title, body);
    }
  } catch (err) {
    console.error(err);
  }
}

/* ---------- Member directory: profile modal ---------- */
function socialLink(value, base) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return base + raw.replace(/^@/, "");
}

function youtubeLink(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  return "https://youtube.com/@" + raw.replace(/^@/, "");
}

let profileOpener = null;

function openProfileModal(u) {
  const card = $("profileCard");
  if (!card) return;
  profileOpener = document.activeElement;
  card.innerHTML = "";
  const role = ROLE_INFO[u.role] ? u.role : "member";

  const head = el("div", "profile-modal-head");
  const avatar = el("div", "avatar avatar-lg");
  renderAvatar(avatar, u.avatar || "", u.displayName || "?");
  head.appendChild(avatar);
  const info = el("div", "profile-modal-info");
  const name = el("h2", "", u.displayName || "Member");
  name.id = "profileModalName";
  info.appendChild(name);
  info.appendChild(el("span", "badge badge-" + roleInfo(role).cls, roleInfo(role).badge));
  head.appendChild(info);
  card.appendChild(head);

  const rows = [];
  if (u.id === currentUser.uid || profile.role === "owner") {
    const email = u.id === currentUser.uid ? profile.email : emailsById[u.id];
    rows.push(["Email", email || "—"]);
  }
  rows.push(["Pass", "0x" + (u.memberNo || "--------")]);
  rows.push(["Worth", formatWorth(u.worth)]);
  const joined = tsMillis(u.createdAt);
  if (joined) rows.push(["Joined", new Date(joined).toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" })]);
  if (u.gameId) rows.push(["Game ID", u.gameId]);
  const facts = el("dl", "profile-facts");
  for (const [label, value] of rows) {
    facts.appendChild(el("dt", "", label));
    const dd = el("dd", "", value);
    if (label === "Worth") {
      dd.setAttribute("data-worth", "");
      dd.classList.add("worth-dd");
      fillWorthNode(dd, u.worth);
    }
    facts.appendChild(dd);
  }
  card.appendChild(facts);

  const links = el("div", "profile-links");
  const socials = [
    ["Twitch", socialLink(u.twitch, "https://twitch.tv/")],
    ["YouTube", youtubeLink(u.youtube)],
    ["X", socialLink(u.x, "https://x.com/")]
  ];
  for (const [label, href] of socials) {
    if (!href) continue;
    const a = el("a", "profile-link", label);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    links.appendChild(a);
  }
  if (links.childNodes.length) card.appendChild(links);

  // Only the Owner can set the worth. Everyone else can only read it.
  if (profile.role === "owner") {
    const box = el("div", "worth-box");
    box.appendChild(el("p", "worth-title", "Set worth"));
    const form = el("form", "worth-form");
    form.noValidate = true;
    const field = el("div", "field");
    const label = el("label", "", "Worth for " + (u.displayName || "this member"));
    label.htmlFor = "worthInput";
    field.appendChild(label);
    const input = document.createElement("input");
    input.id = "worthInput";
    input.type = "number";
    input.min = "0";
    input.max = String(WORTH_MAX);
    input.step = "1";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.value = String(normalizeWorth(u.worth));
    field.appendChild(input);
    form.appendChild(field);
    const msg = el("p", "form-msg");
    msg.setAttribute("role", "alert");
    form.appendChild(msg);
    const save = el("button", "btn btn-primary btn-sm", "Save worth");
    save.type = "submit";
    form.appendChild(save);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const raw = input.value.trim();
      if (!/^\d+$/.test(raw) || Number(raw) > WORTH_MAX) {
        showMsg(msg, "Enter a whole number from 0 to 1,000,000,000.", "error");
        return;
      }
      const next = Number(raw);
      save.disabled = true;
      try {
        await updateDoc(doc(db, "users", u.id), { worth: next });
        u.worth = next;
        const cached = membersCache.find((m) => m.id === u.id);
        if (cached) cached.worth = next;
        renderLeaderboard();
        const dd = card.querySelector("[data-worth]");
        if (dd) fillWorthNode(dd, next);
        showMsg(msg, "Worth saved.", "ok");
        toast("Worth updated for " + (u.displayName || "member") + ".");
        if (u.id === currentUser.uid) {
          profile.worth = next;
          renderPass();
        }
      } catch (err) {
        console.error(err);
        showMsg(msg, "Could not save the worth.", "error");
      }
      save.disabled = false;
    });
    box.appendChild(form);
    card.appendChild(box);
  }

  $("profileModal").classList.remove("hidden");
  document.body.style.overflow = "hidden";
  setTimeout(() => $("profileCloseBtn").focus(), 40);
}

function closeProfileModal() {
  $("profileModal").classList.add("hidden");
  document.body.style.overflow = "";
  if (profileOpener && profileOpener.focus) profileOpener.focus({ preventScroll: true });
  profileOpener = null;
}

$("profileCloseBtn").addEventListener("click", closeProfileModal);
$("profileModal").addEventListener("click", (e) => {
  if (e.target === $("profileModal")) closeProfileModal();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("profileModal").classList.contains("hidden")) closeProfileModal();
});

/* ---------- Events: Owner and Admin publish, all members join ---------- */
function eventMs(ev) {
  const d = ev && ev.date;
  if (!d) return 0;
  if (typeof d.toMillis === "function") return d.toMillis();
  if (typeof d.seconds === "number") return d.seconds * 1000;
  if (d instanceof Date) return d.getTime();
  return 0;
}

function watchEvents() {
  if (eventsUnsub || !currentUser) return;
  eventsUnsub = onSnapshot(collection(db, "events"), (snap) => {
    eventsData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const ids = new Set(eventsData.map((ev) => ev.id));
    for (const ev of eventsData) {
      if (eventSignupUnsubs[ev.id]) continue;
      eventSignupUnsubs[ev.id] = onSnapshot(collection(db, "events", ev.id, "signups"), (s) => {
        eventSignups[ev.id] = s.docs.map((d) => ({ id: d.id, ...d.data() }));
        renderEvents();
      }, (err) => console.error(err));
    }
    // Stop listeners for deleted events.
    for (const id of Object.keys(eventSignupUnsubs)) {
      if (ids.has(id)) continue;
      try { eventSignupUnsubs[id](); } catch (err) { console.error(err); }
      delete eventSignupUnsubs[id];
      delete eventSignups[id];
    }
    renderEvents();
  }, (err) => {
    console.error(err);
    const list = $("eventList");
    if (list) {
      list.innerHTML = "";
      list.appendChild(el("p", "empty", "Could not load events. Please try again later."));
    }
  });
}

function renderEvents() {
  const list = $("eventList");
  if (!list) return;
  const now = Date.now();
  const items = eventsData.slice().sort((a, b) => {
    const am = eventMs(a);
    const bm = eventMs(b);
    const ap = !!am && am < now;
    const bp = !!bm && bm < now;
    if (ap !== bp) return ap ? 1 : -1;
    return ap ? bm - am : am - bm;
  });

  const upcoming = items.filter((ev) => {
    const ms = eventMs(ev);
    return !ms || ms >= now;
  }).length;
  const count = $("eventsCount");
  if (count) {
    count.textContent = eventsData.length
      ? `${upcoming} upcoming · ${eventsData.length} ${eventsData.length === 1 ? "event" : "events"} in total`
      : "Open to see events and sign up";
  }

  list.innerHTML = "";
  if (!items.length) {
    list.appendChild(el("p", "empty", canManageRoles ? "No events yet. Click \"New event\" to publish one." : "No events yet. Check back soon."));
    return;
  }

  for (const ev of items) {
    const ms = eventMs(ev);
    const past = !!ms && ms < now;
    const people = (eventSignups[ev.id] || []).slice().sort((a, b) => tsNewest(a.createdAt) - tsNewest(b.createdAt));
    const slots = Number(ev.slots) || 0;
    const joined = people.some((p) => p.uid === currentUser.uid);
    const full = slots > 0 && people.length >= slots && !joined;

    const card = el("article", "event-card" + (past ? " past" : ""));
    const imgSrc = String(ev.image || "");
    if (imgSrc.startsWith("data:image/") || imgSrc.startsWith("https://")) {
      const img = document.createElement("img");
      img.className = "event-img";
      img.src = imgSrc;
      img.alt = ev.title || "Event picture";
      img.loading = "lazy";
      card.appendChild(img);
    }

    const body = el("div", "event-body");
    const head = el("div", "event-head");
    head.appendChild(el("h3", "", ev.title || "Event"));
    if (ev.game) head.appendChild(el("span", "badge badge-event", ev.game));
    if (past) head.appendChild(el("span", "badge badge-closed", "Past"));
    body.appendChild(head);

    const meta = el("div", "event-meta");
    if (ms) {
      meta.appendChild(el("span", "", new Date(ms).toLocaleString([], { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })));
    }
    meta.appendChild(el("span", "", "by " + (ev.authorName || "Staff")));
    body.appendChild(meta);

    if (ev.info) body.appendChild(el("p", "event-info", ev.info));

    // Spots bar.
    const spots = el("div", "event-spots");
    spots.appendChild(el("span", "", `${people.length} / ${slots} joined`));
    const bar = el("div", "event-bar");
    const fill = document.createElement("span");
    fill.style.width = (slots ? Math.min(100, Math.round((people.length / slots) * 100)) : 0) + "%";
    bar.appendChild(fill);
    spots.appendChild(bar);
    body.appendChild(spots);

    // Members who joined.
    if (people.length) {
      const pl = el("div", "event-people");
      for (const p of people) {
        const member = membersCache.find((u) => u.id === p.uid);
        const chip = el(member ? "button" : "span", "event-person");
        if (member) {
          chip.type = "button";
          chip.title = "Open profile";
          chip.addEventListener("click", () => openProfileModal(member));
        }
        const av = el("div", "avatar");
        renderAvatar(av, p.avatar || (member && member.avatar) || "", p.name || "Member");
        chip.appendChild(av);
        chip.appendChild(el("span", "", p.name || "Member"));
        pl.appendChild(chip);
      }
      body.appendChild(pl);
    }

    // Actions: Join or Leave for all members. Delete for Owner and Admin.
    const actions = el("div", "event-actions");
    if (!past) {
      const joinBtn = el("button", "btn btn-sm " + (joined ? "btn-ghost" : "btn-primary"), joined ? "Leave event" : full ? "Event is full" : "Join event");
      joinBtn.type = "button";
      joinBtn.disabled = full;
      joinBtn.addEventListener("click", () => setEventSignup(ev, joinBtn, joined, people.length, slots));
      actions.appendChild(joinBtn);
    }
    if (canManageRoles) {
      const del = el("button", "btn btn-danger btn-sm", "Delete event");
      del.type = "button";
      del.addEventListener("click", () => deleteEvent(ev, del));
      actions.appendChild(del);
    }
    body.appendChild(actions);

    card.appendChild(body);
    list.appendChild(card);
  }
}

async function setEventSignup(ev, btn, joined, count, slots) {
  if (!currentUser) return;
  btn.disabled = true;
  try {
    const ref = doc(db, "events", ev.id, "signups", currentUser.uid);
    if (joined) {
      await deleteDoc(ref);
      toast("You left the event.");
    } else {
      if (slots > 0 && count >= slots) {
        toast("This event is full.");
        btn.disabled = false;
        return;
      }
      await setDoc(ref, {
        uid: currentUser.uid,
        name: profile.displayName || "Member",
        avatar: profile.avatar || "",
        createdAt: serverTimestamp()
      });
      toast("You joined the event.");
    }
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    toast("Could not save your sign-up. Please try again later.");
  }
}

async function deleteEvent(ev, btn) {
  if (!canManageRoles) return;
  if (!window.confirm(`Delete the event "${ev.title || "Event"}"? Sign-ups go too. This cannot be undone.`)) return;
  btn.disabled = true;
  try {
    const snap = await getDocs(collection(db, "events", ev.id, "signups"));
    for (const s of snap.docs) await deleteDoc(s.ref);
    await deleteDoc(doc(db, "events", ev.id));
    toast("Event deleted.");
  } catch (err) {
    console.error(err);
    btn.disabled = false;
    toast("Could not delete the event. Please try again later.");
  }
}

// Shrink an event picture to a small JPEG data URL so it fits in the free Firestore tier.
function compressPicture(file, maxW, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxW / img.width);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL("image/jpeg", quality));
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

function resetEventForm() {
  const form = $("eventForm");
  if (!form) return;
  form.reset();
  newEventImage = "";
  $("eventImagePreview").classList.add("hidden");
  $("eventImagePreviewImg").removeAttribute("src");
  form.classList.add("hidden");
  const toggle = $("newEventToggle");
  if (toggle) {
    toggle.setAttribute("aria-expanded", "false");
    toggle.textContent = "New event";
  }
  showMsg($("eventMsg"), "", "");
}

// The Events panel starts small and opens on click.
(function initEventsToggle() {
  const btn = $("eventsToggle");
  const body = $("eventsBody");
  const label = $("eventsToggleLabel");
  if (!btn || !body) return;
  btn.addEventListener("click", () => {
    const open = body.classList.toggle("hidden") === false;
    btn.setAttribute("aria-expanded", String(open));
    if (label) label.textContent = open ? "Close" : "Open";
  });
})();

(function initEventForm() {
  const toggle = $("newEventToggle");
  const form = $("eventForm");
  if (!toggle || !form) return;
  toggle.addEventListener("click", () => {
    const open = form.classList.toggle("hidden") === false;
    toggle.setAttribute("aria-expanded", String(open));
    toggle.textContent = open ? "Close form" : "New event";
    if (open) $("eventTitle").focus();
  });
  $("eventCancelBtn").addEventListener("click", resetEventForm);
})();

$("eventImage").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  const msg = $("eventMsg");
  if (!file) return;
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
  showMsg(msg, "Preparing picture...", "info");
  try {
    let dataUrl = await compressPicture(file, 900, 0.75);
    if (dataUrl.length > 500000) dataUrl = await compressPicture(file, 640, 0.68);
    if (dataUrl.length > 500000) dataUrl = await compressPicture(file, 480, 0.6);
    if (dataUrl.length > 500000) {
      showMsg(msg, "The picture is too big. Choose a smaller one.", "error");
      e.target.value = "";
      return;
    }
    newEventImage = dataUrl;
    $("eventImagePreviewImg").src = dataUrl;
    $("eventImagePreview").classList.remove("hidden");
    showMsg(msg, "", "");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not read the picture. Try again.", "error");
    e.target.value = "";
  }
});

$("eventImageRemove").addEventListener("click", () => {
  newEventImage = "";
  $("eventImage").value = "";
  $("eventImagePreviewImg").removeAttribute("src");
  $("eventImagePreview").classList.add("hidden");
});

$("eventForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser || !canManageRoles) return;
  const title = $("eventTitle").value.trim();
  const game = $("eventGame").value.trim();
  const dateVal = $("eventDate").value;
  const slots = parseInt($("eventSlots").value, 10);
  const info = $("eventInfo").value.trim();
  const msg = $("eventMsg");
  const btn = $("eventSaveBtn");

  if (title.length < 2 || title.length > 80) return showMsg(msg, "The title needs 2 to 80 characters.", "error");
  if (!game || game.length > 40) return showMsg(msg, "Write the game name.", "error");
  const when = dateVal ? new Date(dateVal) : null;
  if (!when || isNaN(when.getTime())) return showMsg(msg, "Choose the date and time.", "error");
  if (!Number.isInteger(slots) || slots < 1 || slots > 500) return showMsg(msg, "Slots must be a number from 1 to 500.", "error");
  if (info.length > 1000) return showMsg(msg, "Info is too long.", "error");
  if (newEventImage.length > 500000) return showMsg(msg, "The picture is too big. Choose a smaller one.", "error");

  btn.disabled = true;
  showMsg(msg, "Publishing...", "info");
  try {
    await addDoc(collection(db, "events"), {
      title,
      game,
      date: when,
      slots,
      info,
      image: newEventImage,
      authorId: currentUser.uid,
      authorName: profile.displayName || "Member",
      createdAt: serverTimestamp()
    });
    resetEventForm();
    showMsg(msg, "", "");
    toast("Event published.");
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not publish the event. Try again.", "error");
  } finally {
    btn.disabled = false;
  }
});
