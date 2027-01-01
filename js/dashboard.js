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
let profile = { displayName: "", email: "", avatar: "", memberNo: "", role: "member", createdAt: null, gameId: "", bio: "", profileTheme: "violet", avatarFrame: "none", twitch: "", youtube: "", x: "", worth: 0, spent: 0, bonusCoins: 0, fynxPlusSeason: 0, fynxPlusSince: null, fynxPlusUntil: null, streak: 0, bestStreak: 0, lastStreakDay: "" };
const PROFILE_THEMES = ["violet", "aurora", "ember", "rose", "mint", "gold"];
const AVATAR_FRAMES = ["none", "ring", "gold", "aurora", "rose"];
let profileThemeDraft = "violet";
let avatarFrameDraft = "none";

function normalizeProfileTheme(value) {
  return PROFILE_THEMES.indexOf(value) >= 0 ? value : "violet";
}
function normalizeAvatarFrame(value) {
  return AVATAR_FRAMES.indexOf(value) >= 0 ? value : "none";
}
function profileLookStorageKey(uid) {
  return "fynxProfileLook:" + uid;
}
function readLocalProfileLook(uid) {
  try {
    const raw = localStorage.getItem(profileLookStorageKey(uid));
    if (!raw) return null;
    const saved = JSON.parse(raw);
    return {
      bio: typeof saved.bio === "string" ? saved.bio.slice(0, 160) : "",
      profileTheme: normalizeProfileTheme(saved.profileTheme),
      avatarFrame: normalizeAvatarFrame(saved.avatarFrame)
    };
  } catch (err) {
    return null;
  }
}
function writeLocalProfileLook(uid, look) {
  try { localStorage.setItem(profileLookStorageKey(uid), JSON.stringify(look)); } catch (err) {}
}
function clearLocalProfileLook(uid) {
  try { localStorage.removeItem(profileLookStorageKey(uid)); } catch (err) {}
}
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
const clubAnnSeen = {}; // clubId -> time of the newest club announcement this member saw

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
  coin.src = "assets/coin.svg?v=2.1.27";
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

function renderAvatar(node, avatar, name, frame) {
  node.innerHTML = "";
  const look = normalizeAvatarFrame(frame);
  AVATAR_FRAMES.forEach((key) => {
    if (key !== "none") node.classList.remove("av-frame-" + key);
  });
  if (look !== "none") node.classList.add("av-frame-" + look);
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
  const clubsPanel$$ = $("clubsPanel");
  if (clubsPanel$$) clubsPanel$$.classList.add("hidden");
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
        bio: "",
        profileTheme: "violet",
        avatarFrame: "none",
        twitch: "",
        youtube: "",
        x: "",
        worth: 0,
        spent: 0,
        bonusCoins: 0,
        fynxPlusSeason: 0,
        fynxPlusSince: null,
        fynxPlusUntil: null,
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
    renderShop();
    syncFynxPlus();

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
    Object.assign(clubAnnSeen, loadClubAnnSeen());
    watchSeasons();
    loadClubs();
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
  const hasSavedLook = snap.exists() && "bio" in data && "profileTheme" in data && "avatarFrame" in data;
  if (hasSavedLook) clearLocalProfileLook(user.uid);
  const localLook = readLocalProfileLook(user.uid) || {};
  profile = {
    displayName: data.displayName || user.displayName || "Member",
    email: user.email,
    avatar: data.avatar || "",
    memberNo: data.memberNo || "",
    role: data.role || "member",
    createdAt: data.createdAt || null,
    gameId: data.gameId || "",
    bio: typeof data.bio === "string" ? data.bio : (localLook.bio || ""),
    profileTheme: normalizeProfileTheme(data.profileTheme || localLook.profileTheme),
    avatarFrame: normalizeAvatarFrame(data.avatarFrame || localLook.avatarFrame),
    twitch: data.twitch || "",
    youtube: data.youtube || "",
    x: data.x || "",
    worth: normalizeWorth(data.worth),
    spent: normalizeSpent(data.spent),
    bonusCoins: normalizeBonus(data.bonusCoins),
    fynxPlusSeason: Number(data.fynxPlusSeason) || 0,
    fynxPlusSince: data.fynxPlusSince || null,
    fynxPlusUntil: data.fynxPlusUntil || null,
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
      ? "Pick a role. Click a member to see the profile."
      : "Click a member to see the profile.";
  }

  // Only the Owner starts a new leaderboard season.
  const newSeasonBtn = $("newSeasonBtn");
  if (newSeasonBtn) newSeasonBtn.classList.toggle("hidden", role !== "owner");
}

function renderHeader() {
  $("whoami").textContent = `${profile.displayName} · ${profile.email}`;
  renderAvatar($("headAvatar"), profile.avatar, profile.displayName, profile.avatarFrame);
  // Let the Back shortly page know when the VelJustPlay owner account is signed in.
  try {
    if (window.fynxBackShortly && window.fynxBackShortly.setUser) {
      window.fynxBackShortly.setUser({ displayName: profile.displayName, email: profile.email, role: profile.role });
    }
  } catch (err) {}
}

// Top header coin sign: the coins the member can spend (worth + bonus - spent).
function renderHeadCoins() {
  const pill = $("headCoins");
  if (!pill) return;
  const coins = coinBalance();
  const num = $("headCoinsValue");
  if (num) num.textContent = formatWorth(coins);
  pill.setAttribute("aria-label", "Your coins: " + formatWorth(coins));
  pill.hidden = false;
}

function renderPass() {
  const info = roleInfo(profile.role);
  const card = $("passCard");
  card.classList.remove(...ROLE_CLASSES);
  card.classList.add(info.cls);
  $("passLabel").textContent = info.label;
  $("passHex").textContent = profile.memberNo || "--------";
  $("passWorth").textContent = formatWorth(profile.worth);
  renderHeadCoins();
  $("passName").textContent = String(profile.displayName || "MEMBER").toUpperCase();
  const ms = tsMillis(profile.createdAt);
  $("passSince").textContent = ms
    ? "Member since " + new Date(ms).toLocaleDateString([], { month: "short", year: "numeric" })
    : "";
  const plusTag = $("passPlus");
  if (plusTag) {
    const plus = isFynxPlus(profile);
    plusTag.classList.toggle("hidden", !plus);
    const since = tsMillis(profile.fynxPlusSince);
    if (plus && since) plusTag.title = "FYNX+ since " + formatMemberDate(since);
  }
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
      if (typeof renderShop === "function") renderShop();
      if (typeof renderClubs === "function") renderClubs();
      changed = true;
    }

    // Bonus coins from the hidden New Year surprise: a one-time 2000, not in the leaderboard.
    const nextBonus = normalizeBonus(data.bonusCoins);
    if (nextBonus !== profile.bonusCoins) {
      profile.bonusCoins = nextBonus;
      const mineBonus = membersCache.find((m) => m.id === currentUser.uid);
      if (mineBonus) mineBonus.bonusCoins = nextBonus;
      renderPass();
      renderProfile();
      if (typeof renderShop === "function") renderShop();
      if (typeof renderClubs === "function") renderClubs();
      changed = true;
    }

    const nextSpent = normalizeSpent(data.spent);
    const nextPlus = Number(data.fynxPlusSeason) || 0;
    const nextSince = data.fynxPlusSince || null;
    const nextUntil = data.fynxPlusUntil || null;
    if (nextSpent !== profile.spent || nextPlus !== profile.fynxPlusSeason
        || tsMillis(nextSince) !== tsMillis(profile.fynxPlusSince)
        || tsMillis(nextUntil) !== tsMillis(profile.fynxPlusUntil)) {
      profile.spent = nextSpent;
      profile.fynxPlusSeason = nextPlus;
      profile.fynxPlusSince = nextSince;
      profile.fynxPlusUntil = nextUntil;
      const mine = membersCache.find((m) => m.id === currentUser.uid);
      if (mine) {
        mine.spent = nextSpent;
        mine.fynxPlusSeason = nextPlus;
        mine.fynxPlusSince = nextSince;
        mine.fynxPlusUntil = nextUntil;
      }
      renderPass();
      renderProfile();
      renderLeaderboard();
      renderMembers();
      if (typeof renderShop === "function") renderShop();
      if (typeof renderClubs === "function") renderClubs();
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

    const hasLook = "bio" in data || "profileTheme" in data || "avatarFrame" in data;
    if (hasLook) {
      const nextBio = "bio" in data && typeof data.bio === "string" ? data.bio : profile.bio;
      const nextTheme = "profileTheme" in data ? normalizeProfileTheme(data.profileTheme) : profile.profileTheme;
      const nextFrame = "avatarFrame" in data ? normalizeAvatarFrame(data.avatarFrame) : profile.avatarFrame;
      if (nextBio !== profile.bio || nextTheme !== profile.profileTheme || nextFrame !== profile.avatarFrame) {
        profile.bio = nextBio;
        profile.profileTheme = nextTheme;
        profile.avatarFrame = nextFrame;
        const mineLook = membersCache.find((m) => m.id === currentUser.uid);
        if (mineLook) Object.assign(mineLook, { bio: nextBio, profileTheme: nextTheme, avatarFrame: nextFrame });
        renderHeader();
        renderProfile();
        renderMembers();
        renderLeaderboard();
        changed = true;
      }
    }

    if (!changed) return;
    const cached = membersCache.find((m) => m.id === currentUser.uid);
    if (cached) {
      cached.worth = profile.worth;
      cached.bonusCoins = profile.bonusCoins;
      cached.streak = profile.streak;
      cached.bestStreak = profile.bestStreak;
      cached.lastStreakDay = profile.lastStreakDay;
      renderLeaderboard();
    }
  }, (err) => console.error("Profile watch failed:", err));
}

function renderProfile() {
  const plusRow = $("profilePlusRow");
  if (plusRow) {
    const since = tsMillis(profile.fynxPlusSince);
    const active = isFynxPlus(profile);
    plusRow.classList.toggle("hidden", !since);
    const tag = plusRow.querySelector(".fyplus-tag");
    if (tag) tag.classList.toggle("hidden", !active);
    const sinceEl = $("profilePlusSince");
    if (sinceEl) {
      sinceEl.textContent = since
        ? (active
            ? "Member since " + formatMemberDate(since) + ". Paid until " + formatMemberDate(tsMillis(profile.fynxPlusUntil)) + "."
            : "Cancelled. Member since " + formatMemberDate(since) + ".")
        : "";
    }
  }
  $("displayName").value = profile.displayName;
  $("gameId").value = profile.gameId || "";
  $("twitch").value = profile.twitch || "";
  $("youtube").value = profile.youtube || "";
  $("xLink").value = profile.x || "";
  const bioField = $("profileBio");
  if (bioField) bioField.value = profile.bio || "";
  profileThemeDraft = normalizeProfileTheme(profile.profileTheme);
  avatarFrameDraft = normalizeAvatarFrame(profile.avatarFrame);
  renderHeader();
  updateProfilePreview();
  $("removeAvatarBtn").classList.toggle("hidden", !profile.avatar);
}

// Live preview for the Profile section. It shows the unsaved name, bio, theme and frame.
function updateProfilePreview() {
  const name = (($("displayName") && $("displayName").value) || "").trim() || "Member";
  const bio = (($("profileBio") && $("profileBio").value) || "").trim();
  const gameId = (($("gameId") && $("gameId").value) || "").trim();
  const theme = normalizeProfileTheme(profileThemeDraft);
  const frame = normalizeAvatarFrame(avatarFrameDraft);

  const preview = $("profilePreview");
  if (preview) preview.setAttribute("data-profile-theme", theme);
  renderAvatar($("profilePreviewAvatar"), profile.avatar, name, frame);
  renderAvatar($("profileAvatar"), profile.avatar, profile.displayName || name, frame);

  $("profilePreviewName").textContent = name;
  const infoRole = ROLE_INFO[profile.role] ? profile.role : "member";
  const roleEl = $("profilePreviewRole");
  roleEl.textContent = roleInfo(infoRole).badge;
  roleEl.className = "badge badge-" + roleInfo(infoRole).cls;
  const plusEl = $("profilePreviewPlus");
  if (plusEl) plusEl.classList.toggle("hidden", !isFynxPlus(profile));

  const bioEl = $("profilePreviewBio");
  bioEl.textContent = bio || "Add a short bio to tell members about you.";
  bioEl.classList.toggle("is-placeholder", !bio);

  const bits = [];
  if (gameId) bits.push("Game ID: " + gameId);
  const socials = [];
  if ((($("twitch") && $("twitch").value) || "").trim()) socials.push("Twitch");
  if ((($("youtube") && $("youtube").value) || "").trim()) socials.push("YouTube");
  if ((($("xLink") && $("xLink").value) || "").trim()) socials.push("X");
  if (socials.length) bits.push(socials.join(" · "));
  const metaEl = $("profilePreviewMeta");
  metaEl.textContent = bits.join("  ·  ");
  metaEl.classList.toggle("hidden", !bits.length);

  document.querySelectorAll(".theme-option").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.getAttribute("data-theme") === theme ? "true" : "false");
  });
  document.querySelectorAll(".frame-option").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.getAttribute("data-frame") === frame ? "true" : "false");
  });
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
    loadCanvasImage("assets/coin.svg?v=2.1.27"),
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
    renderAvatar(avatar, u.avatar || "", u.displayName || "?", u.avatarFrame);
    who.appendChild(avatar);
    const info = el("div", "member-info");
    info.appendChild(el("strong", "", (u.displayName || "Member") + (u.id === currentUser.uid ? " (you)" : "")));
    if (isFynxPlus(u)) info.appendChild(fyPlusTag(u));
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
  renderAvatar(avatar, u.avatar || "", u.displayName || "?", u.avatarFrame);
  row.appendChild(avatar);

  const info = el("span", "lb-info");
  info.appendChild(el("strong", "", (u.displayName || "Member") + (u.id === currentUser.uid ? " (you)" : "")));
  if (isFynxPlus(u)) info.appendChild(fyPlusTag(u));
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
      const prevSeason = seasonNumber;
      seasonNumber = d && Number.isInteger(d.number) && d.number >= 1 ? d.number : 1;
      seasonStartedAt = d && d.startedAt ? d.startedAt : null;
      renderSeasonInfo();
      if (prevSeason !== seasonNumber) {
        renderLeaderboard();
        renderMembers();
        if (typeof renderClubs === "function") renderClubs();
      }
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
      img.src = "assets/coin.svg?v=2.1.27";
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
    "The worth and unspent coins of every member go back to 0. Streaks stay. FYNX+ stays active for the rest of its paid month; with 0 coins it cancels at the next monthly payment. This cannot be undone."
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

    // 2. Reset the worth and unspent coins of every member who has them. Streaks stay.
    //    One small update per member (no big batch): this works on slow phones and
    //    stays inside the Firestore rule limits. Only worth and spent change.
    //    If older rules do not allow the spent reset, worth still goes back to 0.
    const reset = users.filter((u) => normalizeWorth(u.worth) > 0 || normalizeSpent(u.spent) > 0);
    for (const u of reset) {
      const ref = doc(db, "users", u.id);
      const hadWorth = normalizeWorth(u.worth) > 0;
      const hadSpent = normalizeSpent(u.spent) > 0;
      if (!hadWorth && !hadSpent) continue;
      try {
        await updateDoc(ref, hadSpent ? { worth: 0, spent: 0 } : { worth: 0 });
      } catch (err) {
        if (!hadWorth) {
          console.error("Season reset skipped spent for", u.id, err);
          continue;
        }
        // Worth alone is allowed by every rules version. Try it before giving up.
        await updateDoc(ref, { worth: 0 });
        console.error("Season reset skipped spent for", u.id, err);
      }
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
      profile.spent = 0;
      renderPass();
      if (typeof renderClubs === "function") renderClubs();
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
    updateProfilePreview();
    $("removeAvatarBtn").classList.toggle("hidden", !profile.avatar);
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
    updateProfilePreview();
    $("removeAvatarBtn").classList.toggle("hidden", !profile.avatar);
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
  const bio = (($("profileBio") && $("profileBio").value) || "").trim();
  const twitch = $("twitch").value.trim();
  const youtube = $("youtube").value.trim();
  const x = $("xLink").value.trim();
  const profileTheme = normalizeProfileTheme(profileThemeDraft);
  const avatarFrame = normalizeAvatarFrame(avatarFrameDraft);

  if (name.length < 2 || name.length > 32) {
    showMsg(msg, "The display name must have 2 to 32 characters.", "error");
    return;
  }
  if (gameId.length > 60) {
    showMsg(msg, "The game ID can have up to 60 characters.", "error");
    return;
  }
  if (bio.length > 160) {
    showMsg(msg, "The bio can have up to 160 characters.", "error");
    return;
  }
  if (twitch.length > 200 || youtube.length > 200 || x.length > 200) {
    showMsg(msg, "A social link can have up to 200 characters.", "error");
    return;
  }

  const lookChanged = bio !== (profile.bio || "")
    || profileTheme !== normalizeProfileTheme(profile.profileTheme)
    || avatarFrame !== normalizeAvatarFrame(profile.avatarFrame);
  const localLookWaiting = !!readLocalProfileLook(currentUser.uid);

  $("saveProfileBtn").disabled = true;
  try {
    if (name !== profile.displayName) await updateProfile(currentUser, { displayName: name });
    await updateDoc(doc(db, "users", currentUser.uid), { displayName: name, gameId, twitch, youtube, x });
    let lookShared = true;
    if (lookChanged || localLookWaiting) {
      try {
        await updateDoc(doc(db, "users", currentUser.uid), { bio, profileTheme, avatarFrame });
        clearLocalProfileLook(currentUser.uid);
      } catch (err) {
        // Old rules do not allow the look fields yet. Keep the base profile saved and store the look here.
        if (err && err.code === "permission-denied") {
          lookShared = false;
          writeLocalProfileLook(currentUser.uid, { bio, profileTheme, avatarFrame });
        } else {
          throw err;
        }
      }
    }
    profile.displayName = name;
    profile.gameId = gameId;
    profile.bio = bio;
    profile.profileTheme = profileTheme;
    profile.avatarFrame = avatarFrame;
    profile.twitch = twitch;
    profile.youtube = youtube;
    profile.x = x;
    const cached = membersCache.find((m) => m.id === currentUser.uid);
    if (cached) Object.assign(cached, { displayName: name, gameId, bio, profileTheme, avatarFrame, twitch, youtube, x });
    renderHeader();
    renderPass();
    renderProfile();
    showMsg(msg, lookShared ? "Profile saved." : "Profile saved. Your new look is saved on this device until the site rules are updated.", "ok");
    toast(lookShared ? "Profile saved." : "Profile saved on this device.");
    await loadTickets();
    if (activeId) await openTicket(activeId);
  } catch (err) {
    console.error(err);
    showMsg(msg, "Could not save the profile. Try again.", "error");
  } finally {
    $("saveProfileBtn").disabled = false;
  }
});

// Profile look controls update the preview at once. Save profile stores them.
document.querySelectorAll(".theme-option").forEach((btn) => {
  btn.addEventListener("click", () => {
    profileThemeDraft = normalizeProfileTheme(btn.getAttribute("data-theme"));
    updateProfilePreview();
  });
});
document.querySelectorAll(".frame-option").forEach((btn) => {
  btn.addEventListener("click", () => {
    avatarFrameDraft = normalizeAvatarFrame(btn.getAttribute("data-frame"));
    updateProfilePreview();
  });
});
["displayName", "gameId", "profileBio", "twitch", "youtube", "xLink"].forEach((id) => {
  const field = $(id);
  if (field) field.addEventListener("input", updateProfilePreview);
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
  card.className = "profile-card-view";
  card.setAttribute("data-profile-theme", normalizeProfileTheme(u.profileTheme));
  const role = ROLE_INFO[u.role] ? u.role : "member";

  const banner = el("div", "profile-banner");
  banner.setAttribute("aria-hidden", "true");
  card.appendChild(banner);

  const head = el("div", "profile-modal-head");
  const avatar = el("div", "avatar avatar-lg");
  renderAvatar(avatar, u.avatar || "", u.displayName || "?", u.avatarFrame);
  head.appendChild(avatar);
  const info = el("div", "profile-modal-info");
  const name = el("h2", "", u.displayName || "Member");
  name.id = "profileModalName";
  info.appendChild(name);
  info.appendChild(el("span", "badge badge-" + roleInfo(role).cls, roleInfo(role).badge));
  if (isFynxPlus(u)) info.appendChild(fyPlusTag(u));
  head.appendChild(info);
  card.appendChild(head);
  const bio = typeof u.bio === "string" ? u.bio.trim() : "";
  if (bio) card.appendChild(el("p", "profile-bio profile-modal-bio", bio));

  const rows = [];
  if (u.id === currentUser.uid || profile.role === "owner") {
    const email = u.id === currentUser.uid ? profile.email : emailsById[u.id];
    rows.push(["Email", email || "—"]);
  }
  rows.push(["Pass", "0x" + (u.memberNo || "--------")]);
  rows.push(["Worth", formatWorth(u.worth)]);
  const joined = tsMillis(u.createdAt);
  if (joined) rows.push(["Joined", new Date(joined).toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" })]);
  const plusSince = tsMillis(u.fynxPlusSince);
  if (plusSince) {
    rows.push(["FYNX+", isFynxPlus(u)
      ? "Since " + formatMemberDate(plusSince)
      : "Cancelled · since " + formatMemberDate(plusSince)]);
  }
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

/* ---------- Clubs: join a club, events, schedule, record and FYNX+ ---------- */
// A club has a public card (name, game, short line) and a private page for its members.
// The global Owner assigns one club owner per club. The club owner, global Owner and Admin
// edit the club settings, approve applications, add events, seat members and add results.
// FYNX+ is one premium for the whole FYNX company. It costs 170 coins a month.
// The balance is worth minus spent. If the balance is less than 170 at the end of the month, FYNX+ cancels.
const FYNXPLUS_PRICE = 170;
const FYNXPLUS_MONTH_MS = 30 * 24 * 60 * 60 * 1000;

let clubsData = [];
let clubsLoading = false;
let clubsError = "";
const clubMembership = {};
const clubMyApplications = {};
const clubMembers = {};
const clubLeagues = {};
const clubApplicants = {};
const clubResults = {};
const clubApplications = {};
const clubAnnouncements = {}; // clubId -> list of announcements
let clubView = "list"; // "list" | "mine" | "manage" | "view"
let clubMineId = null;
let clubManageId = null;
let clubPageId = null; // club shown in the read-only club page (Owner, Admin or club owner who is not a member)
const clubUi = { newClub: false, applyId: null, leagueApplyId: null, newLeague: false, newResult: false };
let clubBuilder = null; // Unsaved club settings while the club builder is open.

function normalizeSpent(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

// Bonus coins (the hidden New Year surprise) are a whole number and stay out of the leaderboard.
function normalizeBonus(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, WORTH_MAX);
}

// Coins the member can still spend: worth minus spent, plus bonus coins.
function coinBalance() {
  return Math.max(0, normalizeWorth(profile.worth) + normalizeBonus(profile.bonusCoins) - normalizeSpent(profile.spent));
}

function isFynxPlus(u) {
  if (!u) return false;
  const until = tsMillis(u.fynxPlusUntil);
  return !!until && Date.now() < until;
}

function formatMemberDate(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });
}

function fyPlusTag(u) {
  const tag = el("span", "fyplus-tag", "FYNX+");
  const since = tsMillis(u && u.fynxPlusSince);
  if (since) tag.title = "FYNX+ since " + formatMemberDate(since);
  return tag;
}

function clubById(id) {
  return clubsData.find((c) => c.id === id) || null;
}

function clubName(clubId) {
  const c = clubById(clubId);
  return c ? (c.name || "Club") : "";
}

// Club announcements: read state is saved in this browser, like the ticket reply dot.
function loadClubAnnSeen() {
  if (!currentUser) return {};
  try {
    const raw = window.localStorage.getItem("fynxClubAnnSeen:" + currentUser.uid);
    const map = raw ? JSON.parse(raw) : {};
    return map && typeof map === "object" ? map : {};
  } catch (err) {
    return {};
  }
}

function saveClubAnnSeen() {
  if (!currentUser) return;
  try {
    window.localStorage.setItem("fynxClubAnnSeen:" + currentUser.uid, JSON.stringify(clubAnnSeen));
  } catch (err) {
    // Browser storage can be off. The dot still works until the page closes.
  }
}

function clubAnnList(clubId) {
  return (clubAnnouncements[clubId] || []).slice().sort((a, b) => tsNewest(b.createdAt) - tsNewest(a.createdAt));
}

function clubAnnLatest(clubId) {
  let latest = 0;
  for (const a of clubAnnouncements[clubId] || []) {
    const t = tsMillis(a.createdAt);
    if (t > latest) latest = t;
  }
  return latest;
}

function hasUnreadClubAnn(clubId) {
  if (!clubMembership[clubId]) return false;
  return clubAnnLatest(clubId) > (clubAnnSeen[clubId] || 0);
}

// Same condition as the announcements read rule: club members and the club owner of this club.
function canReadClubAnnouncements(clubId) {
  return !!clubMembership[clubId] || isClubOwnerClub(clubById(clubId));
}

function updateClubNavDot() {
  const dot = $("clubsNavDot");
  if (!dot || !currentUser) return;
  const unread = myClubIds().some((id) => hasUnreadClubAnn(id));
  dot.classList.toggle("hidden", !unread);
  const link = dot.closest ? dot.closest(".side-link") : null;
  if (link) {
    if (unread) link.setAttribute("aria-label", "Clubs: new club announcement");
    else link.removeAttribute("aria-label");
  }
}

function markClubAnnSeen(clubId) {
  const latest = clubAnnLatest(clubId);
  if (!latest || latest <= (clubAnnSeen[clubId] || 0)) return;
  clubAnnSeen[clubId] = latest;
  saveClubAnnSeen();
  updateClubNavDot();
}

function clubAnnCard(a, onDelete) {
  const item = el("article", "club-ann");
  const head = el("div", "club-ann-head");
  head.appendChild(el("strong", "club-ann-title", a.title || "Announcement"));
  const when = tsMillis(a.createdAt);
  const who = a.createdByName || memberName(a.createdBy) || "";
  head.appendChild(el("span", "club-ann-meta", [who, when ? formatFullDate(when) : ""].filter(Boolean).join(" · ")));
  item.appendChild(head);
  if (a.text) item.appendChild(el("p", "club-ann-text", a.text));
  if (onDelete) {
    const bar = el("div", "club-actions");
    const del = el("button", "btn btn-danger btn-sm", "Delete");
    del.type = "button";
    del.addEventListener("click", () => onDelete(del));
    bar.appendChild(del);
    item.appendChild(bar);
  }
  return item;
}

function isGlobalOwner() {
  return profile.role === "owner";
}

// The club owner picked by the global Owner for one club.
function isClubOwnerClub(c) {
  return !!c && !!currentUser && !!c.ownerId && c.ownerId === currentUser.uid;
}

// Who can manage a club: global Owner/Admin, or the club owner picked by the global Owner.
function canManageClub(c) {
  if (canManageRoles) return true;
  return isClubOwnerClub(c);
}

// The club builder saves its lists as small arrays on the club document.
function clubQuestions(club) {
  const q = club && Array.isArray(club.questions) ? club.questions : [];
  return q.map((x) => (typeof x === "string" ? x : (x && x.q) || "")).map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
}

function clubSections(club) {
  const s = club && Array.isArray(club.sections) ? club.sections : [];
  return s.filter((x) => x && (x.title || x.body)).slice(0, 20);
}

// Only https links become buttons.
function safeLink(url) {
  const u = String(url || "").trim();
  return /^https:\/\/[^\s]+$/i.test(u) ? u : "";
}

function memberName(uid) {
  if (!uid) return "";
  const u = membersCache.find((m) => m.id === uid);
  return u ? (u.displayName || "Member") : "";
}

function myClubIds() {
  return clubsData.filter((c) => clubMembership[c.id]).map((c) => c.id);
}

function ordinal(n) {
  const num = Number(n) || 0;
  if (!num) return "—";
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return num + "th";
  const mod10 = num % 10;
  return num + (mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th");
}

function formatFullDate(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleString([], { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function formatShortDate(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleDateString([], { day: "2-digit", month: "short" });
}

// Save a race reminder as an .ics file. Phones open it in the calendar.
function downloadIcs(title, start, description) {
  try {
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = (d) => d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z";
    const startDate = new Date(start);
    const endDate = new Date(start + 60 * 60 * 1000);
    const esc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//FYNX Esports//Clubs//EN",
      "BEGIN:VEVENT",
      "UID:" + Date.now() + "@fynx-esports",
      "DTSTAMP:" + stamp(new Date()),
      "DTSTART:" + stamp(startDate),
      "DTEND:" + stamp(endDate),
      "SUMMARY:" + esc(title),
      "DESCRIPTION:" + esc(description || ""),
      "END:VEVENT",
      "END:VCALENDAR"
    ];
    const blob = new Blob([lines.join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const base = String(title || "race").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).toLowerCase();
    a.download = (base || "race") + ".ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast("Calendar file saved. Open it to add the race.");
  } catch (err) {
    console.error(err);
    toast("Could not make the calendar file.");
  }
}

async function loadClubs() {
  if (!currentUser) return;
  clubsLoading = true;
  clubsError = "";
  try {
    const snap = await getDocs(collection(db, "clubs"));
    clubsData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    clubsData.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), undefined, { sensitivity: "base" }));
    for (const c of clubsData) {
      try {
        const reads = await Promise.all([
          getDoc(doc(db, "clubs", c.id, "members", currentUser.uid)),
          getDoc(doc(db, "clubs", c.id, "applications", currentUser.uid))
        ]);
        clubMembership[c.id] = reads[0].exists();
        clubMyApplications[c.id] = reads[1].exists();
      } catch (err) {
        console.error("Club membership read failed:", err);
        clubMembership[c.id] = false;
        clubMyApplications[c.id] = false;
      }
    }
    // Announcements of the clubs this member is in (or owns), for the red dot.
    for (const c of clubsData) {
      if (!canReadClubAnnouncements(c.id)) continue;
      try {
        const aSnap = await getDocs(collection(db, "clubs", c.id, "announcements"));
        clubAnnouncements[c.id] = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      } catch (err) {
        console.error("Club announcements read failed:", err);
      }
    }
    updateClubNavDot();
    const mine = myClubIds();
    if (clubView === "mine") {
      if (!clubMineId || !clubMembership[clubMineId]) clubMineId = mine[0] || null;
      if (clubMineId) await loadClubData(clubMineId);
      else clubView = "list";
    } else if (clubView === "manage" && clubManageId && clubById(clubManageId)) {
      await loadClubData(clubManageId);
    } else if (clubView === "view" && clubPageId && clubById(clubPageId)) {
      await loadClubData(clubPageId);
    }
  } catch (err) {
    console.error(err);
    clubsError = "Could not load the clubs. Please try again later.";
  }
  clubsLoading = false;
  renderClubs();
}

async function loadClubData(clubId) {
  if (!clubId) return;
  const snaps = await Promise.all([
    getDocs(collection(db, "clubs", clubId, "members")),
    getDocs(collection(db, "clubs", clubId, "leagues")),
    getDocs(collection(db, "clubs", clubId, "results")),
    canManageClub(clubById(clubId)) ? getDocs(collection(db, "clubs", clubId, "applications")) : Promise.resolve({ docs: [] }),
    canReadClubAnnouncements(clubId) ? getDocs(collection(db, "clubs", clubId, "announcements")) : Promise.resolve({ docs: [] })
  ]);
  clubMembers[clubId] = snaps[0].docs.map((d) => ({ id: d.id, ...d.data() }));
  clubLeagues[clubId] = snaps[1].docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      const am = tsMillis(a.nextAt) || Number.MAX_SAFE_INTEGER;
      const bm = tsMillis(b.nextAt) || Number.MAX_SAFE_INTEGER;
      return am - bm || String(a.name || "").localeCompare(String(b.name || ""));
    });
  clubResults[clubId] = snaps[2].docs.map((d) => ({ id: d.id, ...d.data() }));
  clubResults[clubId].sort((a, b) => tsNewest(b.racedAt) - tsNewest(a.racedAt));
  clubApplications[clubId] = snaps[3].docs.map((d) => ({ id: d.id, ...d.data() }));
  clubAnnouncements[clubId] = snaps[4].docs.map((d) => ({ id: d.id, ...d.data() }));
  clubApplicants[clubId] = {};
  for (const l of clubLeagues[clubId]) {
    const aSnap = await getDocs(collection(db, "clubs", clubId, "leagues", l.id, "applicants"));
    clubApplicants[clubId][l.id] = aSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }
}

function renderClubs() {
  const root = $("clubsRoot");
  if (!root) return;
  root.innerHTML = "";
  root.className = "clubs-root";
  updateClubNavDot();

  if (clubsError) {
    root.appendChild(el("p", "empty", clubsError));
    const retry = el("button", "btn btn-ghost btn-sm", "Try again");
    retry.type = "button";
    retry.addEventListener("click", () => loadClubs());
    root.appendChild(retry);
    return;
  }

  const mine = myClubIds();
  const tabBar = el("div", "club-bar");
  const tabAll = el("button", "club-tab" + (clubView === "list" ? " active" : ""), "All clubs");
  tabAll.type = "button";
  tabAll.addEventListener("click", () => { clubView = "list"; renderClubs(); });
  tabBar.appendChild(tabAll);
  if (mine.length || clubView === "mine") {
    const tabMine = el("button", "club-tab" + (clubView === "mine" ? " active" : ""), "My clubs");
    tabMine.type = "button";
    tabMine.addEventListener("click", async () => {
      clubView = "mine";
      const list = myClubIds();
      clubMineId = list.includes(clubMineId) ? clubMineId : list[0] || null;
      if (clubMineId) {
        try { await loadClubData(clubMineId); } catch (err) { console.error(err); toast("Could not load the club. Please try again later."); }
      }
      renderClubs();
    });
    tabBar.appendChild(tabMine);
  }
  if (clubsLoading) tabBar.appendChild(el("span", "club-loading", "Loading..."));
  root.appendChild(tabBar);

  if (clubView === "mine") {
    if (!mine.length) {
      root.appendChild(el("p", "empty", "You are not in a club yet. Apply to a club in All clubs."));
      return;
    }
    const id = mine.includes(clubMineId) ? clubMineId : mine[0];
    clubMineId = id;
    renderClubPage(root, id, false);
    return;
  }
  if (clubView === "view" && clubById(clubPageId)) {
    renderClubPage(root, clubPageId, false, !clubMembership[clubPageId]);
    return;
  }
  if (clubView === "manage" && canManageClub(clubById(clubManageId))) {
    renderClubPage(root, clubManageId, true);
    return;
  }
  renderClubList(root);
}

function renderClubList(root) {
  if (canManageRoles) {
    const top = el("div", "club-bar");
    const btn = el("button", "btn btn-primary btn-sm", clubUi.newClub ? "Close form" : "New club");
    btn.type = "button";
    btn.addEventListener("click", () => { clubUi.newClub = !clubUi.newClub; renderClubs(); });
    top.appendChild(btn);
    if (!clubsData.length) top.appendChild(el("span", "hint", "Create your first club. In Manage, the global Owner sets the club owner."));
    root.appendChild(top);
    if (clubUi.newClub) root.appendChild(buildClubForm());
  }
  if (!clubsData.length) {
    root.appendChild(el("p", "empty", canManageRoles ? "No clubs yet. Press New club to add one." : "No clubs yet. Check back soon."));
    return;
  }
  const grid = el("div", "club-grid");
  for (const c of clubsData) grid.appendChild(buildClubCard(c));
  root.appendChild(grid);
}

// Shrink a club logo to a small data URL. Uses PNG when it fits, else JPEG.
function compressClubLogo(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxPx = 360;
        const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        let dataUrl = canvas.toDataURL("image/png");
        if (dataUrl.length > 240000) dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        resolve(dataUrl);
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

function buildClubForm() {
  const form = el("form", "club-form");
  form.noValidate = true;
  let logoData = "";
  const nameField = el("div", "field");
  nameField.appendChild(el("label", "", "Club name"));
  const name = document.createElement("input");
  name.type = "text"; name.maxLength = 40; name.placeholder = "For example: Axion Klyro Racing"; name.required = true;
  nameField.appendChild(name);
  form.appendChild(nameField);
  const row = el("div", "club-form-row");
  const gameField = el("div", "field");
  gameField.appendChild(el("label", "", "Game"));
  const game = document.createElement("input");
  game.type = "text"; game.maxLength = 40; game.placeholder = "For example: Roblox racing"; game.required = true;
  gameField.appendChild(game);
  row.appendChild(gameField);
  const iconField = el("div", "field");
  iconField.appendChild(el("label", "", "Icon (one emoji)"));
  const icon = document.createElement("input");
  icon.type = "text"; icon.maxLength = 8; icon.value = "🏁";
  iconField.appendChild(icon);
  row.appendChild(iconField);
  form.appendChild(row);

  const logoField = el("div", "field");
  logoField.appendChild(el("label", "", "Logo (optional)"));
  const logoRow = el("div", "club-logo-row");
  const logoPreview = el("div", "club-logo-preview hidden");
  const logoImg = document.createElement("img");
  logoImg.alt = "Club logo";
  logoPreview.appendChild(logoImg);
  logoRow.appendChild(logoPreview);
  const logoBtns = el("div", "club-actions");
  const logoInput = document.createElement("input");
  logoInput.type = "file"; logoInput.accept = "image/png,image/jpeg,image/webp"; logoInput.className = "club-logo-input";
  const logoPick = el("label", "btn btn-ghost btn-sm", "Choose logo");
  logoPick.setAttribute("for", "clubLogoInput");
  logoInput.id = "clubLogoInput";
  const logoRemove = el("button", "btn btn-ghost btn-sm hidden", "Remove logo");
  logoRemove.type = "button";
  logoBtns.appendChild(logoPick);
  logoBtns.appendChild(logoRemove);
  logoRow.appendChild(logoBtns);
  logoRow.appendChild(logoInput);
  logoField.appendChild(logoRow);
  logoField.appendChild(el("p", "hint", "A round badge or team logo. It shows on the club card and the club page."));
  form.appendChild(logoField);
  logoInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return showMsg(msg, "Choose an image file (PNG or JPG).", "error");
    if (file.size > 6 * 1024 * 1024) return showMsg(msg, "The logo is too big. Use a file below 6 MB.", "error");
    try {
      showMsg(msg, "Adding logo...", "info");
      const dataUrl = await compressClubLogo(file);
      if (dataUrl.length > 240000) return showMsg(msg, "The logo is too big. Choose a smaller one.", "error");
      logoData = dataUrl;
      logoImg.src = dataUrl;
      logoPreview.classList.remove("hidden");
      logoRemove.classList.remove("hidden");
      showMsg(msg, "", "");
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not read the logo. Try again.", "error");
    }
  });
  logoRemove.addEventListener("click", () => {
    logoData = "";
    logoInput.value = "";
    logoImg.removeAttribute("src");
    logoPreview.classList.add("hidden");
    logoRemove.classList.add("hidden");
  });

  const tagField = el("div", "field");
  tagField.appendChild(el("label", "", "Short line (optional)"));
  const tagline = document.createElement("input");
  tagline.type = "text"; tagline.maxLength = 120; tagline.placeholder = "What the club does";
  tagField.appendChild(tagline);
  form.appendChild(tagField);
  const msg = el("p", "form-msg");
  msg.setAttribute("role", "alert");
  form.appendChild(msg);
  const actions = el("div", "club-actions");
  const cancel = el("button", "btn btn-ghost btn-sm", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => { clubUi.newClub = false; renderClubs(); });
  const save = el("button", "btn btn-primary btn-sm", "Create club");
  save.type = "submit";
  actions.appendChild(cancel);
  actions.appendChild(save);
  form.appendChild(actions);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const n = name.value.trim();
    const g = game.value.trim();
    const t = tagline.value.trim();
    const ic = icon.value.trim() || "🏁";
    if (n.length < 2 || n.length > 40) return showMsg(msg, "The club name needs 2 to 40 characters.", "error");
    if (!g || g.length > 40) return showMsg(msg, "Write the game name.", "error");
    if (t.length > 120) return showMsg(msg, "The short line is too long.", "error");
    save.disabled = true;
    try {
      await addDoc(collection(db, "clubs"), {
        name: n,
        game: g,
        tagline: t,
        icon: ic,
        logo: logoData,
        discordUrl: "",
        applyIntro: "",
        applyOpen: true,
        questions: [],
        sections: [],
        ownerId: "",
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      });
      clubUi.newClub = false;
      toast("Club created.");
      await loadClubs();
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not create the club. Try again.", "error");
      save.disabled = false;
    }
  });
  return form;
}

// Icon block for a club: logo picture if the club has one, else the emoji.
function clubIconNode(c, large) {
  if (c && c.logo) {
    const box = el("div", "club-icon club-logo" + (large ? " club-icon-lg" : ""));
    const img = document.createElement("img");
    img.src = c.logo;
    img.alt = (c.name || "Club") + " logo";
    img.loading = "lazy";
    box.appendChild(img);
    return box;
  }
  return el("div", "club-icon" + (large ? " club-icon-lg" : ""), (c && c.icon) || "🏁");
}

function buildClubCard(c) {
  const card = el("article", "club-card");
  const top = el("div", "club-card-top");
  top.appendChild(clubIconNode(c, false));
  const titleWrap = el("div", "club-card-title");
  const nameEl = el("h3", "club-name", c.name || "Club");
  if (hasUnreadClubAnn(c.id)) {
    const dot = el("span", "side-dot club-ann-dot");
    dot.title = "New club announcement";
    nameEl.appendChild(dot);
  }
  titleWrap.appendChild(nameEl);
  if (c.game) {
    const meta = el("div", "club-meta-row");
    meta.appendChild(el("span", "badge badge-event", c.game));
    titleWrap.appendChild(meta);
  }
  top.appendChild(titleWrap);
  card.appendChild(top);
  if (c.tagline) card.appendChild(el("p", "club-tagline", c.tagline));

  const member = !!clubMembership[c.id];
  const applied = !!clubMyApplications[c.id];
  const actions = el("div", "club-actions");

  if (member) {
    actions.appendChild(el("span", "badge badge-role-team", "Member"));
    const open = el("button", "btn btn-primary btn-sm", "Open my club");
    open.type = "button";
    open.addEventListener("click", async () => {
      clubView = "mine";
      clubMineId = c.id;
      try { await loadClubData(c.id); } catch (err) { console.error(err); toast("Could not load the club. Please try again later."); }
      renderClubs();
    });
    actions.appendChild(open);
  } else if (applied) {
    actions.appendChild(el("span", "badge badge-open", "Application sent"));
    const cancel = el("button", "btn btn-ghost btn-sm", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", async () => {
      cancel.disabled = true;
      try {
        await deleteDoc(doc(db, "clubs", c.id, "applications", currentUser.uid));
        toast("Application cancelled.");
        await loadClubs();
      } catch (err) {
        console.error(err);
        cancel.disabled = false;
        toast("Could not cancel the application. Try again.");
      }
    });
    actions.appendChild(cancel);
  } else if (c.applyOpen === false) {
    actions.appendChild(el("span", "hint", "Applications are closed."));
  } else if (profile.role === "team") {
    const apply = el("button", "btn btn-primary btn-sm", "Apply to join");
    apply.type = "button";
    apply.addEventListener("click", () => { clubUi.applyId = clubUi.applyId === c.id ? null : c.id; renderClubs(); });
    actions.appendChild(apply);
  } else {
    actions.appendChild(el("span", "hint", "Needs the Team role to join."));
  }

  if (!member && canManageClub(c)) {
    const view = el("button", "btn btn-primary btn-sm", "View club");
    view.type = "button";
    view.addEventListener("click", async () => {
      clubView = "view";
      clubPageId = c.id;
      try { await loadClubData(c.id); } catch (err) { console.error(err); toast("Could not load the club. Please try again later."); }
      renderClubs();
    });
    actions.appendChild(view);
  }

  if (canManageClub(c)) {
    const manage = el("button", "btn btn-ghost btn-sm", "Manage");
    manage.type = "button";
    manage.addEventListener("click", async () => {
      clubView = "manage";
      clubManageId = c.id;
      try { await loadClubData(c.id); } catch (err) { console.error(err); toast("Could not load the club. Please try again later."); }
      renderClubs();
    });
    actions.appendChild(manage);
  }
  card.appendChild(actions);

  if (!member && !applied && profile.role === "team" && c.applyOpen !== false && clubUi.applyId === c.id) {
    const form = el("form", "club-form");
    form.noValidate = true;
    if (c.applyIntro) form.appendChild(el("p", "club-form-intro", c.applyIntro));
    const qInputs = [];
    for (const q of clubQuestions(c)) {
      const qf = el("div", "field");
      qf.appendChild(el("label", "", q));
      const qi = document.createElement("input");
      qi.type = "text"; qi.maxLength = 200;
      qf.appendChild(qi);
      form.appendChild(qf);
      qInputs.push({ q: q, input: qi });
    }
    const field = el("div", "field");
    field.appendChild(el("label", "", "Message (optional)"));
    const note = document.createElement("textarea");
    note.maxLength = 300;
    note.placeholder = "Short note for the club owner";
    field.appendChild(note);
    form.appendChild(field);
    const msg = el("p", "form-msg");
    msg.setAttribute("role", "alert");
    form.appendChild(msg);
    const btns = el("div", "club-actions");
    const send = el("button", "btn btn-primary btn-sm", "Send application");
    send.type = "submit";
    btns.appendChild(send);
    form.appendChild(btns);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = note.value.trim();
      if (text.length > 300) return showMsg(msg, "The note is too long.", "error");
      const answers = [];
      for (const item of qInputs) {
        const a = item.input.value.trim();
        if (a.length > 200) return showMsg(msg, "An answer is too long. Keep it short.", "error");
        if (a) answers.push({ q: item.q, a: a });
      }
      send.disabled = true;
      try {
        await setDoc(doc(db, "clubs", c.id, "applications", currentUser.uid), {
          uid: currentUser.uid,
          displayName: profile.displayName || "Member",
          note: text,
          answers: answers,
          createdAt: serverTimestamp()
        });
        clubUi.applyId = null;
        toast("Application sent.");
        await loadClubs();
      } catch (err) {
        console.error(err);
        showMsg(msg, "Could not send the application. Try again.", "error");
        send.disabled = false;
      }
    });
    card.appendChild(form);
  }
  return card;
}

function renderClubPage(root, clubId, manage, visitor) {
  const club = clubById(clubId);
  visitor = !!visitor && !manage;
  if (!club) {
    root.appendChild(el("p", "empty", "Club not found."));
    return;
  }

  const back = el("div", "club-bar");
  const backBtn = el("button", "btn btn-ghost btn-sm", "← All clubs");
  backBtn.type = "button";
  backBtn.addEventListener("click", () => { clubView = "list"; renderClubs(); });
  back.appendChild(backBtn);
  if (manage) {
    back.appendChild(el("span", "badge badge-role-admin", canManageRoles ? "Manage view" : "Club owner view"));
    const viewBtn = el("button", "btn btn-ghost btn-sm", "View club page");
    viewBtn.type = "button";
    viewBtn.addEventListener("click", async () => {
      clubView = "view";
      clubPageId = clubId;
      try { await loadClubData(clubId); } catch (err) { console.error(err); }
      renderClubs();
    });
    back.appendChild(viewBtn);
  }
  root.appendChild(back);

  const hero = el("div", "club-hero");
  hero.appendChild(clubIconNode(club, true));
  const heroText = el("div", "club-hero-text");
  heroText.appendChild(el("h3", "club-hero-name", club.name || "Club"));
  const heroMeta = el("div", "club-meta-row");
  if (club.game) heroMeta.appendChild(el("span", "badge badge-event", club.game));
  if (club.ownerId) heroMeta.appendChild(el("span", "badge badge-role-admin", "Club owner: " + (memberName(club.ownerId) || "assigned")));
  heroText.appendChild(heroMeta);
  if (club.tagline) heroText.appendChild(el("p", "club-tagline", club.tagline));
  hero.appendChild(heroText);
  root.appendChild(hero);

  if (!manage && !visitor) {
    const mine = myClubIds();
    if (mine.length > 1) {
      const chips = el("div", "club-bar");
      for (const id of mine) {
        const c = clubById(id);
        const chip = el("button", "club-tab" + (id === clubId ? " active" : ""), (c && c.icon ? c.icon + " " : "") + ((c && c.name) || "Club"));
        chip.type = "button";
        chip.addEventListener("click", async () => {
          clubMineId = id;
          try { await loadClubData(id); } catch (err) { console.error(err); }
          renderClubs();
        });
        chips.appendChild(chip);
      }
      root.appendChild(chips);
    }
  }

  if (manage) {
    renderClubManagePanels(root, clubId);
    return;
  }

  // A member who opens the club page has seen the announcements: clear the red dot.
  if (!visitor) markClubAnnSeen(clubId);

  // Club announcements from the club owner of this club.
  const anns = clubAnnList(clubId);
  if (anns.length) {
    const annPanel = el("section", "panel club-panel");
    const ahead = el("div", "club-panel-head");
    ahead.appendChild(el("h3", "club-panel-title", "Announcements"));
    ahead.appendChild(el("span", "count-badge", String(anns.length)));
    annPanel.appendChild(ahead);
    const annList = el("div", "club-ann-list");
    for (const a of anns) annList.appendChild(clubAnnCard(a));
    annPanel.appendChild(annList);
    root.appendChild(annPanel);
  }

  // Discord button: the club owner sets the invite link in the club builder.
  const discord = safeLink(club.discordUrl);
  if (discord) {
    const bar = el("div", "club-bar");
    const a = document.createElement("a");
    a.className = "btn btn-primary btn-sm club-discord";
    a.href = discord;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "Join the Discord server";
    bar.appendChild(a);
    root.appendChild(bar);
  }

  // Custom blocks from the club builder, in the order the club owner saved them.
  for (const s of clubSections(club)) {
    const block = el("section", "panel club-panel club-block");
    if (s.title) block.appendChild(el("h3", "club-panel-title", s.title));
    if (s.body) block.appendChild(el("p", "club-section-body", s.body));
    root.appendChild(block);
  }

  if (!visitor) {
    if (isFynxPlus(profile)) renderPlusActive(root, clubId);
    else renderPlusPromo(root);
  }

  renderClubLeagues(root, clubId, visitor);

  if (canManageClub(club)) {
    const bar = el("div", "club-bar");
    const mng = el("button", "btn btn-ghost btn-sm", "Manage this club");
    mng.type = "button";
    mng.addEventListener("click", async () => {
      clubView = "manage";
      clubManageId = clubId;
      try { await loadClubData(clubId); } catch (err) { console.error(err); }
      renderClubs();
    });
    bar.appendChild(mng);
    root.appendChild(bar);
  }
}

function openShopSection() {
  const link = document.querySelector('.side-link[data-section="shop"]');
  if (link) link.click();
}

// Club page: short FYNX+ panel. The full item and the payment are in the Shop.
function renderPlusPromo(root) {
  const card = el("section", "panel club-panel fyplus-promo");
  const head = el("div", "fyplus-head");
  head.appendChild(el("span", "fyplus-badge", "FYNX+"));
  head.appendChild(el("h3", "fyplus-title", "FYNX+ Premium"));
  card.appendChild(head);
  card.appendChild(el("p", "fyplus-sub", "One premium for the whole FYNX company. Costs " + formatWorth(FYNXPLUS_PRICE) + " coins a month. Get it in the Shop, in the Premium category."));
  const bar = el("div", "club-bar");
  const btn = el("button", "btn btn-primary btn-sm", "Open the Shop");
  btn.type = "button";
  btn.addEventListener("click", openShopSection);
  bar.appendChild(btn);
  card.appendChild(bar);
  root.appendChild(card);
}

/* ---------- Shop: categories and items. FYNX+ is in the Premium category. ---------- */
let shopCategory = "premium";
const SHOP_CATEGORIES = [
  { id: "premium", name: "Premium", sub: "Perks for your whole FYNX account, in every club and on every page." }
];

function renderShop() {
  const root = $("shopRoot");
  if (!root) return;
  root.innerHTML = "";
  if (!SHOP_CATEGORIES.some((c) => c.id === shopCategory)) shopCategory = SHOP_CATEGORIES[0].id;

  const tabs = el("div", "club-tabs");
  for (const cat of SHOP_CATEGORIES) {
    const tab = el("button", "club-tab" + (cat.id === shopCategory ? " active" : ""), cat.name);
    tab.type = "button";
    tab.addEventListener("click", () => { shopCategory = cat.id; renderShop(); });
    tabs.appendChild(tab);
  }
  root.appendChild(tabs);

  const cat = SHOP_CATEGORIES.find((c) => c.id === shopCategory);
  const panel = el("section", "panel shop-cat-panel");
  panel.appendChild(el("h3", "club-panel-title", cat.name));
  panel.appendChild(el("p", "club-panel-sub", cat.sub));
  panel.appendChild(buildFynxPlusItem());
  root.appendChild(panel);
}

function buildFynxPlusItem() {
  const card = el("div", "fyplus-card shop-item");
  const head = el("div", "fyplus-head");
  head.appendChild(el("span", "fyplus-badge", "FYNX+"));
  head.appendChild(el("h3", "fyplus-title", "FYNX+ Premium"));
  card.appendChild(head);
  card.appendChild(el("p", "fyplus-sub", "One premium for the whole FYNX company. Costs " + formatWorth(FYNXPLUS_PRICE) + " coins a month."));

  const list = el("ul", "fyplus-list");
  for (const t of [
    "Schedule: your seated events with date, time and team members in one card, with an Add to calendar button.",
    "Available list: a gold mark when you are free to take part.",
    "Record: events, top 3 finishes and best finish.",
    "FYNX+ badge with the date you started, next to your name in the member list, the leaderboard and your profile."
  ]) list.appendChild(el("li", "", t));
  card.appendChild(list);

  const active = isFynxPlus(profile);
  const since = tsMillis(profile.fynxPlusSince);
  const until = tsMillis(profile.fynxPlusUntil);
  if (active) {
    const status = el("div", "shop-item-status");
    status.appendChild(el("strong", "", "Active"));
    status.appendChild(el("span", "", "FYNX+ member since " + formatMemberDate(since) + ". Paid until " + formatMemberDate(until) + "."));
    status.appendChild(el("span", "hint", "At the end of the month " + formatWorth(FYNXPLUS_PRICE) + " coins are used to continue. If your coins are less than " + formatWorth(FYNXPLUS_PRICE) + ", FYNX+ cancels."));
    card.appendChild(status);
    card.appendChild(el("p", "club-panel-sub", "Your coins: " + formatWorth(coinBalance())));
    return card;
  }

  if (since) {
    card.appendChild(el("p", "hint", "Your last FYNX+ has ended. You were a member since " + formatMemberDate(since) + ". Get it again to continue."));
  }

  const priceRow = el("div", "fyplus-price-row");
  const bal = el("span", "fyplus-balance");
  bal.appendChild(document.createTextNode("Your coins: "));
  const balNum = document.createElement("strong");
  balNum.textContent = formatWorth(coinBalance());
  bal.appendChild(balNum);
  priceRow.appendChild(bal);
  priceRow.appendChild(el("span", "fyplus-price", formatWorth(FYNXPLUS_PRICE) + " coins a month"));
  card.appendChild(priceRow);

  const enough = coinBalance() >= FYNXPLUS_PRICE;
  if (!enough) {
    card.appendChild(el("p", "hint", "You need " + formatWorth(FYNXPLUS_PRICE - coinBalance()) + " more coins. The Owner gives out coins."));
  }
  const btn = el("button", "btn btn-primary fyplus-buy", "Get FYNX+ for " + formatWorth(FYNXPLUS_PRICE) + " coins");
  btn.type = "button";
  btn.disabled = !enough;
  btn.addEventListener("click", () => buyFynxPlus(btn));
  card.appendChild(btn);
  return card;
}

async function buyFynxPlus(btn) {
  if (!currentUser) return;
  btn.disabled = true;
  try {
    const price = FYNXPLUS_PRICE;
    const now = Date.now();
    await runTransaction(db, async (tx) => {
      const ref = doc(db, "users", currentUser.uid);
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error("no-profile");
      const d = snap.data();
      if (isFynxPlus(d)) throw new Error("already");
      const worth = normalizeWorth(d.worth);
      const bonus = normalizeBonus(d.bonusCoins);
      const spent = normalizeSpent(d.spent);
      if (worth + bonus - spent < price) throw new Error("coins");
      const patch = { spent: spent + price, fynxPlusUntil: new Date(now + FYNXPLUS_MONTH_MS) };
      if (!tsMillis(d.fynxPlusSince)) patch.fynxPlusSince = new Date(now);
      tx.update(ref, patch);
    });
    profile.spent = normalizeSpent(profile.spent) + price;
    if (!tsMillis(profile.fynxPlusSince)) profile.fynxPlusSince = { seconds: Math.floor(now / 1000), nanoseconds: 0 };
    profile.fynxPlusUntil = { seconds: Math.floor((now + FYNXPLUS_MONTH_MS) / 1000), nanoseconds: 0 };
    const cached = membersCache.find((m) => m.id === currentUser.uid);
    if (cached) {
      cached.spent = profile.spent;
      cached.fynxPlusSince = profile.fynxPlusSince;
      cached.fynxPlusUntil = profile.fynxPlusUntil;
    }
    renderPass();
    renderProfile();
    renderLeaderboard();
    renderMembers();
    renderShop();
    toast("FYNX+ is active for one month. Member since " + formatMemberDate(now) + ".");
    renderClubs();
  } catch (err) {
    console.error(err);
    const m = String((err && err.message) || "");
    if (m === "already") toast("FYNX+ is already active.");
    else if (m === "coins") toast("Not enough coins for FYNX+.");
    else toast("Could not activate FYNX+. Please try again later.");
    btn.disabled = false;
  }
}

// End of the paid month: use 170 coins to continue. If the balance is less than 170, FYNX+ cancels.
// The check runs when the member opens the dashboard.
let fynxPlusSyncing = false;
let fynxPlusCheckedAt = 0;
async function syncFynxPlus(force) {
  if (!currentUser || fynxPlusSyncing) return;
  const until = tsMillis(profile.fynxPlusUntil);
  const legacyPass = !until && Number(profile.fynxPlusSeason) > 0 && Number(profile.fynxPlusSeason) === Number(seasonNumber);
  if ((!until || Date.now() < until) && !legacyPass) return;
  if (!force && Date.now() - fynxPlusCheckedAt < 60000) return;
  fynxPlusSyncing = true;
  fynxPlusCheckedAt = Date.now();
  try {
    const ref = doc(db, "users", currentUser.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const d = snap.data();
    const untilNow = tsMillis(d.fynxPlusUntil);
    const cached = membersCache.find((m) => m.id === currentUser.uid);
    if (untilNow && Date.now() < untilNow) {
      profile.fynxPlusUntil = d.fynxPlusUntil || null;
      if (cached) cached.fynxPlusUntil = profile.fynxPlusUntil;
      return;
    }
    // Old season pass: give one paid month from now, free. Only once.
    if (!untilNow && Number(d.fynxPlusSeason) > 0 && Number(d.fynxPlusSeason) === Number(seasonNumber)) {
      const now = Date.now();
      const nextUntil = now + FYNXPLUS_MONTH_MS;
      await updateDoc(ref, { fynxPlusSince: new Date(now), fynxPlusUntil: new Date(nextUntil) });
      profile.fynxPlusSince = { seconds: Math.floor(now / 1000), nanoseconds: 0 };
      profile.fynxPlusUntil = { seconds: Math.floor(nextUntil / 1000), nanoseconds: 0 };
      if (cached) { cached.fynxPlusSince = profile.fynxPlusSince; cached.fynxPlusUntil = profile.fynxPlusUntil; }
      toast("Your season pass is now one month of FYNX+. Member since " + formatMemberDate(now) + ".");
    } else if (normalizeWorth(d.worth) + normalizeBonus(d.bonusCoins) - normalizeSpent(d.spent) >= FYNXPLUS_PRICE) {
      const spent = normalizeSpent(d.spent);
      const nextUntil = Date.now() + FYNXPLUS_MONTH_MS;
      await updateDoc(ref, { spent: spent + FYNXPLUS_PRICE, fynxPlusUntil: new Date(nextUntil) });
      profile.spent = spent + FYNXPLUS_PRICE;
      profile.fynxPlusUntil = { seconds: Math.floor(nextUntil / 1000), nanoseconds: 0 };
      if (cached) { cached.spent = profile.spent; cached.fynxPlusUntil = profile.fynxPlusUntil; }
      toast("FYNX+ renewed for one month. " + formatWorth(FYNXPLUS_PRICE) + " coins were used.");
    } else {
      await updateDoc(ref, { fynxPlusUntil: deleteField() });
      profile.fynxPlusUntil = null;
      if (cached) cached.fynxPlusUntil = null;
      toast("FYNX+ cancelled. Not enough coins for the next month.");
    }
    renderPass();
    renderProfile();
    renderLeaderboard();
    renderMembers();
    renderShop();
    renderClubs();
  } catch (err) {
    console.error("FYNX+ monthly check failed:", err);
  } finally {
    fynxPlusSyncing = false;
  }
}

function renderPlusActive(root, clubId) {
  const events = clubLeagues[clubId] || [];
  const apps = clubApplicants[clubId] || {};
  const myResults = (clubResults[clubId] || []).filter((r) => r.driverId === currentUser.uid);

  // Schedule: events where the club owner, global Owner or Admin seated this member.
  const sheet = el("section", "panel club-panel");
  const head = el("div", "club-panel-head");
  head.appendChild(el("h3", "club-panel-title", "Schedule"));
  head.appendChild(fyPlusTag(profile));
  sheet.appendChild(head);
  sheet.appendChild(el("p", "club-panel-sub", "Events where you are seated. The club owner picks the members."));
  const seats = [];
  for (const ev of events) {
    const list = apps[ev.id] || [];
    const me = list.find((a) => a.uid === currentUser.uid);
    if (me && me.seated) seats.push({ event: ev, me: me, mates: list.filter((a) => a.seated && a.uid !== currentUser.uid) });
  }
  if (!seats.length) {
    sheet.appendChild(el("p", "empty", "No seat yet. Press I'm interested on an event below. The club owner picks the members."));
  } else {
    for (const s of seats) {
      const row = el("article", "race-sheet-row");
      const top = el("div", "race-sheet-top");
      top.appendChild(el("strong", "race-sheet-league", s.event.name || "Event"));
      const when = tsMillis(s.event.nextAt);
      if (when) top.appendChild(el("span", "race-sheet-time", formatFullDate(when)));
      row.appendChild(top);
      const mates = s.mates.map((m) => m.displayName || "Member");
      const team = [profile.displayName || "You"].concat(mates).join(", ");
      const meta = el("div", "race-sheet-meta");
      meta.appendChild(el("span", "", "Members: " + team));
      if (s.event.info) meta.appendChild(el("span", "", s.event.info));
      row.appendChild(meta);
      if (when) {
        const ics = el("button", "btn btn-ghost btn-sm", "Add to calendar");
        ics.type = "button";
        ics.addEventListener("click", () => downloadIcs(
          (clubName(clubId) ? clubName(clubId) + " — " : "") + (s.event.name || "Event"),
          when,
          "Members: " + team + "." + (s.event.info ? " " + s.event.info : "")
        ));
        row.appendChild(ics);
      }
      sheet.appendChild(row);
    }
  }
  root.appendChild(sheet);

  // Record: results the club owner, global Owner or Admin added for this member.
  const rec = el("section", "panel club-panel");
  const rhead = el("div", "club-panel-head");
  rhead.appendChild(el("h3", "club-panel-title", "Record"));
  rhead.appendChild(fyPlusTag(profile));
  rec.appendChild(rhead);
  rec.appendChild(el("p", "club-panel-sub", "Your results, added by the club owner after an event."));
  let top3 = 0;
  let best = 0;
  for (const r of myResults) {
    const p = Number(r.place) || 0;
    if (p >= 1 && p <= 3) top3++;
    if (p > 0 && (best === 0 || p < best)) best = p;
  }
  const stats = el("div", "club-stats");
  const statItems = [
    ["Events", String(myResults.length)],
    ["Top 3", String(top3)],
    ["Best finish", best ? ordinal(best) : "—"]
  ];
  for (const item of statItems) {
    const st = el("div", "club-stat");
    st.appendChild(el("span", "club-stat-label", item[0]));
    st.appendChild(el("strong", "club-stat-value", item[1]));
    stats.appendChild(st);
  }
  rec.appendChild(stats);
  if (myResults.length) {
    const recent = el("div", "club-result-list");
    for (const r of myResults.slice(0, 6)) {
      const row = el("div", "club-result-row");
      row.appendChild(el("span", "club-result-league", r.leagueName || "Event"));
      row.appendChild(el("span", "club-result-place", ordinal(Number(r.place) || 0)));
      const d = tsMillis(r.racedAt);
      if (d) row.appendChild(el("span", "club-result-date", formatShortDate(d)));
      recent.appendChild(row);
    }
    rec.appendChild(recent);
  }
  root.appendChild(rec);
}

function renderClubLeagues(root, clubId, visitor) {
  const panel = el("section", "panel club-panel");
  panel.appendChild(el("h3", "club-panel-title", "Events & lobbies"));
  panel.appendChild(el("p", "club-panel-sub", visitor ? "Leagues, lobbies, sessions or meetings of this club. You see the list of who is seated or interested." : "Leagues, lobbies, sessions or meetings of this club. Press I'm interested to tell the club owner you want to take part. Press I'm free to say you can join."));
  const leagues = clubLeagues[clubId] || [];
  if (!leagues.length) {
    panel.appendChild(el("p", "empty", "No events yet. The club owner adds events and lobbies here."));
  }
  const apps = clubApplicants[clubId] || {};
  for (const l of leagues) {
    const list = apps[l.id] || [];
    const mineApp = list.find((a) => a.uid === currentUser.uid);
    const card = el("article", "club-league");
    const top = el("div", "club-league-top");
    top.appendChild(el("strong", "club-league-name", l.name || "Event"));
    const when = tsMillis(l.nextAt);
    if (when) top.appendChild(el("span", "club-league-time", formatFullDate(when)));
    card.appendChild(top);
    if (l.info) card.appendChild(el("p", "club-league-info", l.info));

    const seated = list.filter((a) => a.seated).map((a) => a.displayName || "Member");
    const interested = list.filter((a) => !a.seated).map((a) => a.displayName || "Member");
    if (seated.length || interested.length) {
      const who = el("div", "club-league-people");
      if (seated.length) who.appendChild(el("span", "club-people-line", "Seated: " + seated.join(", ")));
      if (interested.length) who.appendChild(el("span", "club-people-line", "Interested: " + interested.join(", ")));
      card.appendChild(who);
    }

    const actions = el("div", "club-actions");
    if (visitor) {
      // Owner, Admin or club owner who is not a member: read the lists only.
    } else if (mineApp) {
      if (mineApp.seated) actions.appendChild(el("span", "badge fyplus-badge-sm", "Seated"));
      actions.appendChild(el("span", "badge " + (mineApp.ready ? "badge-role-team" : "badge-closed"), mineApp.ready ? "I'm free" : "Interested"));
      const freeBtn = el("button", "btn btn-ghost btn-sm", mineApp.ready ? "Not free" : "I'm free");
      freeBtn.type = "button";
      freeBtn.addEventListener("click", async () => {
        freeBtn.disabled = true;
        try {
          await updateDoc(doc(db, "clubs", clubId, "leagues", l.id, "applicants", currentUser.uid), { ready: !mineApp.ready });
          await loadClubData(clubId);
          renderClubs();
        } catch (err) {
          console.error(err);
          freeBtn.disabled = false;
          toast("Could not save your answer. Try again.");
        }
      });
      actions.appendChild(freeBtn);
      const out = el("button", "btn btn-danger btn-sm", "Withdraw");
      out.type = "button";
      out.addEventListener("click", async () => {
        if (!window.confirm("Withdraw from \"" + (l.name || "this event") + "\"?")) return;
        out.disabled = true;
        try {
          await deleteDoc(doc(db, "clubs", clubId, "leagues", l.id, "applicants", currentUser.uid));
          toast("You withdrew from the event.");
          await loadClubData(clubId);
          renderClubs();
        } catch (err) {
          console.error(err);
          out.disabled = false;
          toast("Could not withdraw. Try again.");
        }
      });
      actions.appendChild(out);
    } else if (clubUi.leagueApplyId === l.id) {
      const form = el("form", "club-form club-inline");
      form.noValidate = true;
      const noteField = el("div", "field");
      noteField.appendChild(el("label", "", "Short note (optional)"));
      const note = document.createElement("input");
      note.type = "text"; note.maxLength = 200; note.placeholder = "For the club owner";
      noteField.appendChild(note);
      form.appendChild(noteField);
      const msg = el("p", "form-msg");
      msg.setAttribute("role", "alert");
      form.appendChild(msg);
      const btns = el("div", "club-actions");
      const cancel = el("button", "btn btn-ghost btn-sm", "Cancel");
      cancel.type = "button";
      cancel.addEventListener("click", () => { clubUi.leagueApplyId = null; renderClubs(); });
      const send = el("button", "btn btn-primary btn-sm", "Send interest");
      send.type = "submit";
      btns.appendChild(cancel);
      btns.appendChild(send);
      form.appendChild(btns);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        send.disabled = true;
        try {
          await setDoc(doc(db, "clubs", clubId, "leagues", l.id, "applicants", currentUser.uid), {
            uid: currentUser.uid,
            displayName: profile.displayName || "Member",
            note: note.value.trim(),
            ready: false,
            seated: false,
            createdAt: serverTimestamp()
          });
          clubUi.leagueApplyId = null;
          toast("You are interested. The club owner picks the members.");
          await loadClubData(clubId);
          renderClubs();
        } catch (err) {
          console.error(err);
          showMsg(msg, "Could not send it. Try again.", "error");
          send.disabled = false;
        }
      });
      card.appendChild(form);
    } else {
      const btn = el("button", "btn btn-primary btn-sm", "I'm interested");
      btn.type = "button";
      btn.addEventListener("click", () => { clubUi.leagueApplyId = l.id; renderClubs(); });
      actions.appendChild(btn);
    }
    card.appendChild(actions);
    panel.appendChild(card);
  }
  root.appendChild(panel);
}

function renderClubManagePanels(root, clubId) {
  const club = clubById(clubId);
  const members = clubMembers[clubId] || [];
  const apps = clubApplications[clubId] || [];
  const leagues = clubLeagues[clubId] || [];
  const results = clubResults[clubId] || [];

  // Club builder: the club owner, global Owner and Admin edit the club page.
  if (club && canManageClub(club)) renderClubBuilder(root, club);

  // Club owner: only the global Owner picks the member who manages this club.
  if (club && isGlobalOwner()) renderClubOwnerPanel(root, club);

  // Join applications: approve adds the member, reject removes the request.
  const appPanel = el("section", "panel club-panel");
  const ahead = el("div", "club-panel-head");
  ahead.appendChild(el("h3", "club-panel-title", "Join applications"));
  ahead.appendChild(el("span", "count-badge", String(apps.length)));
  appPanel.appendChild(ahead);
  appPanel.appendChild(el("p", "club-panel-sub", "Members with the Team role who ask to join. Approve adds the member. Reject removes the request."));
  if (!apps.length) appPanel.appendChild(el("p", "empty", "No open applications."));
  for (const a of apps) {
    const row = el("div", "club-applicant");
    const who = el("div", "club-applicant-who");
    const mem = membersCache.find((u) => u.id === a.id);
    const av = el("div", "avatar");
    renderAvatar(av, (mem && mem.avatar) || "", a.displayName || "Member");
    who.appendChild(av);
    const txt = el("div", "club-applicant-text");
    txt.appendChild(el("strong", "", a.displayName || "Member"));
    const when = tsMillis(a.createdAt);
    txt.appendChild(el("span", "club-applicant-sub", (mem ? roleInfo(mem.role).badge + " · " : "") + "Applied " + (when ? formatShortDate(when) : "recently")));
    if (a.note) txt.appendChild(el("p", "club-applicant-note", a.note));
    if (Array.isArray(a.answers)) {
      for (const ans of a.answers) {
        if (!ans || !ans.q) continue;
        txt.appendChild(el("p", "club-applicant-note", ans.q + ": " + (ans.a || "")));
      }
    }
    who.appendChild(txt);
    row.appendChild(who);
    const btns = el("div", "club-actions");
    const ok = el("button", "btn btn-primary btn-sm", "Approve");
    ok.type = "button";
    ok.addEventListener("click", async () => {
      ok.disabled = true;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, "clubs", clubId, "members", a.id), {
          uid: a.id,
          displayName: a.displayName || "Member",
          joinedAt: serverTimestamp()
        });
        batch.delete(doc(db, "clubs", clubId, "applications", a.id));
        await batch.commit();
        toast((a.displayName || "Member") + " is now a club member.");
        await loadClubs();
      } catch (err) {
        console.error(err);
        ok.disabled = false;
        toast("Could not approve the application. Try again.");
      }
    });
    const no = el("button", "btn btn-danger btn-sm", "Reject");
    no.type = "button";
    no.addEventListener("click", async () => {
      if (!window.confirm("Reject the application from " + (a.displayName || "this member") + "?")) return;
      no.disabled = true;
      try {
        await deleteDoc(doc(db, "clubs", clubId, "applications", a.id));
        toast("Application rejected.");
        await loadClubData(clubId);
        renderClubs();
      } catch (err) {
        console.error(err);
        no.disabled = false;
        toast("Could not reject the application. Try again.");
      }
    });
    btns.appendChild(ok);
    btns.appendChild(no);
    row.appendChild(btns);
    appPanel.appendChild(row);
  }
  root.appendChild(appPanel);

  // Club members.
  const memPanel = el("section", "panel club-panel");
  const mhead = el("div", "club-panel-head");
  mhead.appendChild(el("h3", "club-panel-title", "Club members"));
  mhead.appendChild(el("span", "count-badge", String(members.length)));
  memPanel.appendChild(mhead);
  if (!members.length) memPanel.appendChild(el("p", "empty", "No members yet. Approve an application to add one."));
  const memList = el("div", "club-member-list");
  for (const m of members) {
    const chip = el("div", "club-member-chip");
    const u = membersCache.find((x) => x.id === m.id);
    const av = el("div", "avatar");
    renderAvatar(av, (u && u.avatar) || "", m.displayName || "Member");
    chip.appendChild(av);
    chip.appendChild(el("span", "club-member-name", m.displayName || "Member"));
    if (isFynxPlus(u)) chip.appendChild(fyPlusTag(u));
    const rm = el("button", "chat-link danger", "Remove");
    rm.type = "button";
    rm.addEventListener("click", async () => {
      if (!window.confirm("Remove " + (m.displayName || "this member") + " from the club?")) return;
      rm.disabled = true;
      try {
        await deleteDoc(doc(db, "clubs", clubId, "members", m.id));
        toast("Member removed from the club.");
        await loadClubData(clubId);
        renderClubs();
      } catch (err) {
        console.error(err);
        rm.disabled = false;
        toast("Could not remove the member. Try again.");
      }
    });
    chip.appendChild(rm);
    memList.appendChild(chip);
  }
  memPanel.appendChild(memList);
  root.appendChild(memPanel);

  // Events: leagues, lobbies, sessions or meetings.
  const leaguePanel = el("section", "panel club-panel");
  const lhead = el("div", "club-panel-head");
  lhead.appendChild(el("h3", "club-panel-title", "Events & lobbies"));
  const addL = el("button", "btn btn-ghost btn-sm", clubUi.newLeague ? "Close form" : "Add event");
  addL.type = "button";
  addL.addEventListener("click", () => { clubUi.newLeague = !clubUi.newLeague; renderClubs(); });
  lhead.appendChild(addL);
  leaguePanel.appendChild(lhead);
  leaguePanel.appendChild(el("p", "club-panel-sub", "Leagues, lobbies, sessions or meetings. Club members press I'm interested. Seat the members you choose. Seated members see the event in their schedule."));
  if (clubUi.newLeague) leaguePanel.appendChild(buildLeagueForm(clubId));
  if (!leagues.length) leaguePanel.appendChild(el("p", "empty", "No events yet."));
  const appLists = clubApplicants[clubId] || {};
  for (const l of leagues) {
    const card = el("article", "club-league");
    const top = el("div", "club-league-top");
    top.appendChild(el("strong", "club-league-name", l.name || "Event"));
    const when = tsMillis(l.nextAt);
    if (when) top.appendChild(el("span", "club-league-time", formatFullDate(when)));
    const del = el("button", "chat-link danger", "Delete event");
    del.type = "button";
    del.addEventListener("click", async () => {
      if (!window.confirm("Delete the event \"" + (l.name || "Event") + "\"? Members who asked to take part go too.")) return;
      del.disabled = true;
      try {
        const aSnap = await getDocs(collection(db, "clubs", clubId, "leagues", l.id, "applicants"));
        for (const a of aSnap.docs) await deleteDoc(a.ref);
        await deleteDoc(doc(db, "clubs", clubId, "leagues", l.id));
        toast("Event deleted.");
        await loadClubData(clubId);
        renderClubs();
      } catch (err) {
        console.error(err);
        del.disabled = false;
        toast("Could not delete the event. Try again.");
      }
    });
    top.appendChild(del);
    card.appendChild(top);
    if (l.info) card.appendChild(el("p", "club-league-info", l.info));
    const list = (appLists[l.id] || []).slice().sort((a, b) => (Number(b.ready) - Number(a.ready)) || String(a.displayName || "").localeCompare(String(b.displayName || "")));
    if (!list.length) card.appendChild(el("p", "empty", "No one applied yet."));
    for (const a of list) {
      const u = membersCache.find((x) => x.id === a.uid);
      const plus = isFynxPlus(u);
      const row = el("div", "club-applicant" + (a.ready && plus ? " ready-gold" : ""));
      const who = el("div", "club-applicant-who");
      const av = el("div", "avatar");
      renderAvatar(av, (u && u.avatar) || "", a.displayName || "Member");
      who.appendChild(av);
      const txt = el("div", "club-applicant-text");
      const nameLine = el("div", "club-name-line");
      nameLine.appendChild(el("strong", "", a.displayName || "Member"));
      if (plus) nameLine.appendChild(fyPlusTag(u));
      if (a.ready) nameLine.appendChild(el("span", "badge badge-role-team", "Free"));
      if (a.seated) nameLine.appendChild(el("span", "badge fyplus-badge-sm", "Seated"));
      txt.appendChild(nameLine);
      if (a.note) txt.appendChild(el("p", "club-applicant-note", a.note));
      who.appendChild(txt);
      row.appendChild(who);
      const btns = el("div", "club-actions");
      const seat = el("button", "btn btn-sm " + (a.seated ? "btn-ghost" : "btn-primary"), a.seated ? "Unseat" : "Seat");
      seat.type = "button";
      seat.addEventListener("click", async () => {
        seat.disabled = true;
        try {
          await updateDoc(doc(db, "clubs", clubId, "leagues", l.id, "applicants", a.id), { seated: !a.seated });
          toast(a.seated ? "Member unseated." : "Member seated.");
          await loadClubData(clubId);
          renderClubs();
        } catch (err) {
          console.error(err);
          seat.disabled = false;
          toast("Could not update the seat. Try again.");
        }
      });
      btns.appendChild(seat);
      const rm = el("button", "btn btn-danger btn-sm", "Remove");
      rm.type = "button";
      rm.addEventListener("click", async () => {
        if (!window.confirm("Remove " + (a.displayName || "this member") + " from this event?")) return;
        rm.disabled = true;
        try {
          await deleteDoc(doc(db, "clubs", clubId, "leagues", l.id, "applicants", a.id));
          await loadClubData(clubId);
          renderClubs();
        } catch (err) {
          console.error(err);
          rm.disabled = false;
          toast("Could not remove the member. Try again.");
        }
      });
      btns.appendChild(rm);
      row.appendChild(btns);
      card.appendChild(row);
    }
    leaguePanel.appendChild(card);
  }
  root.appendChild(leaguePanel);

  // Results: fill the member record.
  const resPanel = el("section", "panel club-panel");
  const rhead = el("div", "club-panel-head");
  rhead.appendChild(el("h3", "club-panel-title", "Results"));
  const addR = el("button", "btn btn-ghost btn-sm", clubUi.newResult ? "Close form" : "Add result");
  addR.type = "button";
  addR.addEventListener("click", () => { clubUi.newResult = !clubUi.newResult; renderClubs(); });
  rhead.appendChild(addR);
  resPanel.appendChild(rhead);
  resPanel.appendChild(el("p", "club-panel-sub", "Add the finish place for each member after an event. These numbers fill the member record. Results do not give coins."));
  if (clubUi.newResult) resPanel.appendChild(buildResultForm(clubId));
  if (!results.length) resPanel.appendChild(el("p", "empty", "No results yet."));
  else {
    const listBox = el("div", "club-result-list");
    for (const r of results) {
      const row = el("div", "club-result-row");
      row.appendChild(el("span", "club-result-league", r.leagueName || "Event"));
      row.appendChild(el("span", "club-result-driver", r.driverName || "Member"));
      row.appendChild(el("span", "club-result-place", ordinal(Number(r.place) || 0)));
      const del = el("button", "chat-link danger", "Delete");
      del.type = "button";
      del.addEventListener("click", async () => {
        if (!window.confirm("Delete this result?")) return;
        del.disabled = true;
        try {
          await deleteDoc(doc(db, "clubs", clubId, "results", r.id));
          toast("Result deleted.");
          await loadClubData(clubId);
          renderClubs();
        } catch (err) {
          console.error(err);
          del.disabled = false;
          toast("Could not delete the result. Try again.");
        }
      });
      row.appendChild(del);
      listBox.appendChild(row);
    }
    resPanel.appendChild(listBox);
  }
  root.appendChild(resPanel);

  // Announcements: only the club owner of this club posts them.
  if (isClubOwnerClub(club)) renderClubAnnouncementsManager(root, clubId);
}

/* ----- Club announcements: only the club owner of this club posts them ----- */
function renderClubAnnouncementsManager(root, clubId) {
  const annPanel = el("section", "panel club-panel");
  const anhead = el("div", "club-panel-head");
  anhead.appendChild(el("h3", "club-panel-title", "Announcements"));
  annPanel.appendChild(anhead);
  annPanel.appendChild(el("p", "club-panel-sub", "Only you, the club owner of this club, post announcements. Members see a red dot on Clubs and on the club card until they open the club page."));
  const annForm = el("form", "club-form");
  annForm.noValidate = true;
  const annTitleField = el("div", "field");
  annTitleField.appendChild(el("label", "", "Title (optional)"));
  const annTitle = document.createElement("input");
  annTitle.type = "text"; annTitle.maxLength = 80; annTitle.placeholder = "For example: No lobby this Friday";
  annTitleField.appendChild(annTitle);
  annForm.appendChild(annTitleField);
  const annTextField = el("div", "field");
  annTextField.appendChild(el("label", "", "Text"));
  const annText = document.createElement("textarea");
  annText.maxLength = 600; annText.rows = 3; annText.placeholder = "Write the announcement";
  annTextField.appendChild(annText);
  annForm.appendChild(annTextField);
  const annMsg = el("p", "form-msg");
  annMsg.setAttribute("role", "alert");
  annForm.appendChild(annMsg);
  const annBtns = el("div", "club-actions");
  const annPost = el("button", "btn btn-primary btn-sm", "Post announcement");
  annPost.type = "submit";
  annBtns.appendChild(annPost);
  annForm.appendChild(annBtns);
  annForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = annTitle.value.trim();
    const body = annText.value.trim();
    if (!body) return showMsg(annMsg, "Write the announcement text.", "error");
    if (t.length > 80) return showMsg(annMsg, "The title is too long (80 characters max).", "error");
    if (body.length > 600) return showMsg(annMsg, "The text is too long (600 characters max).", "error");
    annPost.disabled = true;
    try {
      await addDoc(collection(db, "clubs", clubId, "announcements"), {
        title: t,
        text: body,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid,
        createdByName: profile.displayName || "Staff"
      });
      toast("Announcement posted.");
      await loadClubData(clubId);
      // The club owner is often also a member: do not show them a red dot for their own news.
      if (clubMembership[clubId]) markClubAnnSeen(clubId);
      renderClubs();
    } catch (err) {
      console.error(err);
      annPost.disabled = false;
      showMsg(annMsg, "Could not post the announcement. Try again.", "error");
    }
  });
  annPanel.appendChild(annForm);
  const annList = clubAnnList(clubId);
  if (!annList.length) annPanel.appendChild(el("p", "empty", "No announcements yet."));
  for (const a of annList) {
    annPanel.appendChild(clubAnnCard(a, async (btn) => {
      if (!window.confirm("Delete this announcement?")) return;
      btn.disabled = true;
      try {
        await deleteDoc(doc(db, "clubs", clubId, "announcements", a.id));
        toast("Announcement deleted.");
        await loadClubData(clubId);
        if (clubMembership[clubId]) markClubAnnSeen(clubId);
        renderClubs();
      } catch (err) {
        console.error(err);
        btn.disabled = false;
        toast("Could not delete the announcement. Try again.");
      }
    }));
  }
  root.appendChild(annPanel);
}

/* ----- Club builder: the club owner edits the club page ----- */

function builderFromClub(club) {
  return {
    name: club.name || "",
    game: club.game || "",
    tagline: club.tagline || "",
    icon: club.icon || "🏁",
    logo: club.logo || "",
    discordUrl: club.discordUrl || "",
    applyIntro: club.applyIntro || "",
    applyOpen: club.applyOpen !== false,
    questions: clubQuestions(club),
    sections: clubSections(club).map((s) => ({ title: s.title || "", body: s.body || "" }))
  };
}

function renderClubBuilder(root, club) {
  const open = clubBuilder && clubBuilder.clubId === club.id;
  const panel = el("section", "panel club-panel");
  const head = el("div", "club-panel-head");
  head.appendChild(el("h3", "club-panel-title", "Club builder"));
  const toggle = el("button", "btn btn-ghost btn-sm", open ? "Close builder" : "Open builder");
  toggle.type = "button";
  toggle.addEventListener("click", () => {
    clubBuilder = open ? null : { clubId: club.id, data: builderFromClub(club) };
    renderClubs();
  });
  head.appendChild(toggle);
  panel.appendChild(head);
  panel.appendChild(el("p", "club-panel-sub", "Edit the club info, the Discord invite, the join questions and the blocks on the club page. Only the club owner, the global Owner and Admin see this."));
  if (open) panel.appendChild(buildBuilderForm(club, clubBuilder.data));
  root.appendChild(panel);
}

function buildBuilderForm(club, data) {
  const form = el("form", "club-form club-builder");
  form.noValidate = true;
  const txtField = (label, key, maxLen, placeholder) => {
    const f = el("div", "field");
    f.appendChild(el("label", "", label));
    const inp = document.createElement("input");
    inp.type = "text"; inp.maxLength = maxLen; inp.value = data[key] || ""; inp.placeholder = placeholder || "";
    inp.addEventListener("input", () => { data[key] = inp.value; });
    f.appendChild(inp);
    return f;
  };
  form.appendChild(txtField("Club name", "name", 40, "Club name"));
  const row1 = el("div", "club-form-row");
  row1.appendChild(txtField("Game", "game", 40, "For example: Roblox racing"));
  row1.appendChild(txtField("Icon (one emoji)", "icon", 8, "🏁"));
  form.appendChild(row1);
  form.appendChild(txtField("Short line", "tagline", 120, "What the club does"));
  form.appendChild(txtField("Discord invite link", "discordUrl", 200, "https://discord.gg/your-server"));

  // Logo
  const logoField = el("div", "field");
  logoField.appendChild(el("label", "", "Logo"));
  const logoRow = el("div", "club-logo-row");
  const preview = el("div", "club-logo-preview" + (data.logo ? "" : " hidden"));
  const logoImg = document.createElement("img");
  logoImg.alt = "Club logo";
  if (data.logo) logoImg.src = data.logo;
  preview.appendChild(logoImg);
  logoRow.appendChild(preview);
  const logoBtns = el("div", "club-actions");
  const logoInput = document.createElement("input");
  logoInput.type = "file"; logoInput.accept = "image/png,image/jpeg,image/webp"; logoInput.className = "club-logo-input"; logoInput.id = "clubBuilderLogo";
  const logoPick = el("label", "btn btn-ghost btn-sm", "Choose logo");
  logoPick.setAttribute("for", "clubBuilderLogo");
  const logoRemove = el("button", "btn btn-ghost btn-sm" + (data.logo ? "" : " hidden"), "Remove logo");
  logoRemove.type = "button";
  logoBtns.appendChild(logoPick);
  logoBtns.appendChild(logoRemove);
  logoRow.appendChild(logoBtns);
  logoRow.appendChild(logoInput);
  logoField.appendChild(logoRow);
  form.appendChild(logoField);
  const msg = el("p", "form-msg");
  msg.setAttribute("role", "alert");
  logoInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return showMsg(msg, "Choose an image file (PNG or JPG).", "error");
    if (file.size > 6 * 1024 * 1024) return showMsg(msg, "The logo is too big. Use a file below 6 MB.", "error");
    try {
      showMsg(msg, "Adding logo...", "info");
      const dataUrl = await compressClubLogo(file);
      if (dataUrl.length > 240000) return showMsg(msg, "The logo is too big. Choose a smaller one.", "error");
      data.logo = dataUrl;
      logoImg.src = dataUrl;
      preview.classList.remove("hidden");
      logoRemove.classList.remove("hidden");
      showMsg(msg, "", "");
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not read the logo. Try again.", "error");
    }
  });
  logoRemove.addEventListener("click", () => {
    data.logo = "";
    logoInput.value = "";
    logoImg.removeAttribute("src");
    preview.classList.add("hidden");
    logoRemove.classList.add("hidden");
  });

  // Join application: intro text, open/closed switch and own questions.
  form.appendChild(el("h4", "builder-sub", "Join application"));
  const introField = el("div", "field");
  introField.appendChild(el("label", "", "Text above the application (optional)"));
  const intro = document.createElement("textarea");
  intro.maxLength = 300; intro.rows = 2; intro.value = data.applyIntro || "";
  intro.addEventListener("input", () => { data.applyIntro = intro.value; });
  introField.appendChild(intro);
  form.appendChild(introField);
  const openRow = el("label", "club-check");
  const openBox = document.createElement("input");
  openBox.type = "checkbox"; openBox.checked = data.applyOpen !== false;
  openBox.addEventListener("change", () => { data.applyOpen = openBox.checked; });
  openRow.appendChild(openBox);
  openRow.appendChild(el("span", "", "Accept new applications"));
  form.appendChild(openRow);
  form.appendChild(el("p", "hint", "Join questions: members with the Team role answer them when they apply. Up to 8 questions."));
  const qWrap = el("div", "builder-list");
  data.questions.forEach((q, i) => {
    const qRow = el("div", "builder-q-row");
    const qi = document.createElement("input");
    qi.type = "text"; qi.maxLength = 80; qi.value = q || ""; qi.placeholder = "Question, for example: What is your in-game name?";
    qi.addEventListener("input", () => { data.questions[i] = qi.value; });
    qRow.appendChild(qi);
    const rm = el("button", "btn btn-danger btn-sm", "Remove");
    rm.type = "button";
    rm.addEventListener("click", () => { data.questions.splice(i, 1); renderClubs(); });
    qRow.appendChild(rm);
    qWrap.appendChild(qRow);
  });
  form.appendChild(qWrap);
  const addQ = el("button", "btn btn-ghost btn-sm", "Add question");
  addQ.type = "button";
  addQ.disabled = data.questions.length >= 8;
  addQ.addEventListener("click", () => { if (data.questions.length < 8) { data.questions.push(""); renderClubs(); } });
  form.appendChild(addQ);

  // Page blocks: the club owner writes the sections the club page shows.
  form.appendChild(el("h4", "builder-sub", "Club page blocks"));
  form.appendChild(el("p", "hint", "Add your own sections to the club page: rules, schedule info, links, how to join and more. They show in this order. Up to 20 blocks."));
  const bWrap = el("div", "builder-list");
  data.sections.forEach((s, i) => {
    const card = el("div", "builder-block");
    const bh = el("div", "builder-block-head");
    bh.appendChild(el("strong", "", "Block " + (i + 1)));
    const bBtns = el("div", "club-actions");
    const up = el("button", "btn btn-ghost btn-sm", "Up");
    up.type = "button"; up.disabled = i === 0;
    up.addEventListener("click", () => { const t = data.sections[i - 1]; data.sections[i - 1] = data.sections[i]; data.sections[i] = t; renderClubs(); });
    const down = el("button", "btn btn-ghost btn-sm", "Down");
    down.type = "button"; down.disabled = i === data.sections.length - 1;
    down.addEventListener("click", () => { const t = data.sections[i + 1]; data.sections[i + 1] = data.sections[i]; data.sections[i] = t; renderClubs(); });
    const rm = el("button", "btn btn-danger btn-sm", "Remove");
    rm.type = "button";
    rm.addEventListener("click", () => { data.sections.splice(i, 1); renderClubs(); });
    bBtns.appendChild(up); bBtns.appendChild(down); bBtns.appendChild(rm);
    bh.appendChild(bBtns);
    card.appendChild(bh);
    const ti = document.createElement("input");
    ti.type = "text"; ti.maxLength = 80; ti.placeholder = "Block title"; ti.value = s.title || "";
    ti.addEventListener("input", () => { s.title = ti.value; });
    card.appendChild(ti);
    const bo = document.createElement("textarea");
    bo.maxLength = 1000; bo.rows = 4; bo.placeholder = "Write the text for this block"; bo.value = s.body || "";
    bo.addEventListener("input", () => { s.body = bo.value; });
    card.appendChild(bo);
    bWrap.appendChild(card);
  });
  form.appendChild(bWrap);
  const addB = el("button", "btn btn-ghost btn-sm", "Add block");
  addB.type = "button";
  addB.disabled = data.sections.length >= 20;
  addB.addEventListener("click", () => { if (data.sections.length < 20) { data.sections.push({ title: "", body: "" }); renderClubs(); } });
  form.appendChild(addB);

  form.appendChild(msg);
  const saveRow = el("div", "club-actions");
  const save = el("button", "btn btn-primary btn-sm", "Save club");
  save.type = "submit";
  saveRow.appendChild(save);
  form.appendChild(saveRow);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nameV = String(data.name || "").trim();
    const gameV = String(data.game || "").trim();
    const taglineV = String(data.tagline || "").trim();
    const iconV = String(data.icon || "").trim() || "🏁";
    const discordV = String(data.discordUrl || "").trim();
    const introV = String(data.applyIntro || "").trim();
    if (nameV.length < 2 || nameV.length > 40) return showMsg(msg, "The club name needs 2 to 40 characters.", "error");
    if (!gameV || gameV.length > 40) return showMsg(msg, "Write the game name.", "error");
    if (taglineV.length > 120) return showMsg(msg, "The short line is too long.", "error");
    if (iconV.length > 8) return showMsg(msg, "Use one emoji as the icon.", "error");
    if (discordV && (!safeLink(discordV) || discordV.length > 200)) return showMsg(msg, "The Discord link must start with https:// and be 200 characters or less.", "error");
    if (introV.length > 300) return showMsg(msg, "The application text is too long.", "error");
    const qs = [];
    for (const q of data.questions) {
      const t = String(q || "").trim();
      if (!t) continue;
      if (t.length > 80) return showMsg(msg, "A join question is too long. Use 80 characters or less.", "error");
      qs.push({ q: t });
    }
    if (qs.length > 8) return showMsg(msg, "Use up to 8 join questions.", "error");
    const bs = [];
    for (const s of data.sections) {
      const title = String((s && s.title) || "").trim();
      const body = String((s && s.body) || "").trim();
      if (!title && !body) continue;
      if (title.length > 80) return showMsg(msg, "A block title is too long. Use 80 characters or less.", "error");
      if (body.length > 1000) return showMsg(msg, "A block text is too long. Use 1000 characters or less.", "error");
      bs.push({ title: title, body: body });
    }
    if (bs.length > 20) return showMsg(msg, "Use up to 20 blocks.", "error");
    save.disabled = true;
    try {
      const payload = {
        name: nameV, game: gameV, tagline: taglineV, icon: iconV, logo: data.logo || "",
        discordUrl: discordV, applyIntro: introV, applyOpen: data.applyOpen !== false,
        questions: qs, sections: bs
      };
      await updateDoc(doc(db, "clubs", club.id), payload);
      const c = clubById(club.id);
      if (c) Object.assign(c, payload);
      clubBuilder = null;
      toast("Club saved.");
      await loadClubs();
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not save the club. Try again.", "error");
      save.disabled = false;
    }
  });
  return form;
}

function renderClubOwnerPanel(root, club) {
  const panel = el("section", "panel club-panel");
  const head = el("div", "club-panel-head");
  head.appendChild(el("h3", "club-panel-title", "Club owner"));
  panel.appendChild(head);
  panel.appendChild(el("p", "club-panel-sub", "Only the global FYNX Owner can set the club owner. The club owner edits the club, the Discord link, the join questions, the events, the members and the results. One member can own one or more clubs."));
  const form = el("form", "club-form");
  form.noValidate = true;
  const field = el("div", "field");
  field.appendChild(el("label", "", "Club owner"));
  const sel = document.createElement("select");
  const none = document.createElement("option");
  none.value = ""; none.textContent = "No club owner";
  sel.appendChild(none);
  const list = membersCache.slice().sort((a, b) => String(a.displayName || "").localeCompare(String(b.displayName || "")));
  for (const u of list) {
    const o = document.createElement("option");
    o.value = u.id;
    o.textContent = (u.displayName || "Member") + " (" + (roleInfo(u.role).badge || u.role || "member") + ")";
    sel.appendChild(o);
  }
  if (club.ownerId && !list.some((u) => u.id === club.ownerId)) {
    const o = document.createElement("option");
    o.value = club.ownerId; o.textContent = "Current club owner";
    sel.appendChild(o);
  }
  sel.value = club.ownerId || "";
  field.appendChild(sel);
  form.appendChild(field);
  const msg = el("p", "form-msg");
  msg.setAttribute("role", "alert");
  form.appendChild(msg);
  const btns = el("div", "club-actions");
  const save = el("button", "btn btn-primary btn-sm", "Save club owner");
  save.type = "submit";
  btns.appendChild(save);
  form.appendChild(btns);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const uid = sel.value;
    save.disabled = true;
    try {
      await updateDoc(doc(db, "clubs", club.id), { ownerId: uid });
      toast(uid ? ((memberName(uid) || "Member") + " is now the club owner.") : "The club has no club owner now.");
      await loadClubs();
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not save the club owner. Try again.", "error");
      save.disabled = false;
    }
  });
  panel.appendChild(form);
  root.appendChild(panel);
}

function buildLeagueForm(clubId) {
  const form = el("form", "club-form");
  form.noValidate = true;
  const field = el("div", "field");
  field.appendChild(el("label", "", "Event name"));
  const name = document.createElement("input");
  name.type = "text"; name.maxLength = 60; name.placeholder = "For example: Friday lobby night"; name.required = true;
  field.appendChild(name);
  form.appendChild(field);
  const dateField = el("div", "field");
  dateField.appendChild(el("label", "", "Date and time (optional)"));
  const when = document.createElement("input");
  when.type = "datetime-local";
  dateField.appendChild(when);
  form.appendChild(dateField);
  const infoField = el("div", "field");
  infoField.appendChild(el("label", "", "Info (optional)"));
  const info = document.createElement("textarea");
  info.maxLength = 600; info.placeholder = "Details: format, rules, links or what to bring";
  infoField.appendChild(info);
  form.appendChild(infoField);
  const msg = el("p", "form-msg");
  msg.setAttribute("role", "alert");
  form.appendChild(msg);
  const btns = el("div", "club-actions");
  const cancel = el("button", "btn btn-ghost btn-sm", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => { clubUi.newLeague = false; renderClubs(); });
  const save = el("button", "btn btn-primary btn-sm", "Add event");
  save.type = "submit";
  btns.appendChild(cancel);
  btns.appendChild(save);
  form.appendChild(btns);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const n = name.value.trim();
    if (n.length < 2 || n.length > 60) return showMsg(msg, "The event name needs 2 to 60 characters.", "error");
    const i = info.value.trim();
    if (i.length > 600) return showMsg(msg, "The info is too long. Use 600 characters or less.", "error");
    const date = when.value ? new Date(when.value) : null;
    if (date && isNaN(date.getTime())) return showMsg(msg, "Choose a valid date and time.", "error");
    save.disabled = true;
    try {
      const docData = {
        name: n,
        info: i,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      };
      if (date) docData.nextAt = date;
      await addDoc(collection(db, "clubs", clubId, "leagues"), docData);
      clubUi.newLeague = false;
      toast("Event added.");
      await loadClubData(clubId);
      renderClubs();
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not add the event. Try again.", "error");
      save.disabled = false;
    }
  });
  return form;
}

function buildResultForm(clubId) {
  const leagues = clubLeagues[clubId] || [];
  const members = clubMembers[clubId] || [];
  if (!leagues.length) return el("p", "empty", "Add an event first, then add results for it.");
  if (!members.length) return el("p", "empty", "Add club members first, then add results for them.");
  const form = el("form", "club-form");
  form.noValidate = true;
  const row = el("div", "club-form-row");
  const leagueField = el("div", "field");
  leagueField.appendChild(el("label", "", "Event"));
  const leagueSel = document.createElement("select");
  for (const l of leagues) {
    const o = document.createElement("option");
    o.value = l.id;
    o.textContent = l.name || "Event";
    leagueSel.appendChild(o);
  }
  leagueField.appendChild(leagueSel);
  row.appendChild(leagueField);
  const driverField = el("div", "field");
  driverField.appendChild(el("label", "", "Member"));
  const driverSel = document.createElement("select");
  const sorted = members.slice().sort((a, b) => String(a.displayName || "").localeCompare(String(b.displayName || "")));
  for (const m of sorted) {
    const o = document.createElement("option");
    o.value = m.id;
    o.textContent = m.displayName || "Member";
    driverSel.appendChild(o);
  }
  driverField.appendChild(driverSel);
  row.appendChild(driverField);
  form.appendChild(row);
  const row2 = el("div", "club-form-row");
  const placeField = el("div", "field");
  placeField.appendChild(el("label", "", "Finish place"));
  const place = document.createElement("input");
  place.type = "number"; place.min = "1"; place.max = "999"; place.value = "1";
  placeField.appendChild(place);
  row2.appendChild(placeField);
  form.appendChild(row2);
  const msg = el("p", "form-msg");
  msg.setAttribute("role", "alert");
  form.appendChild(msg);
  const btns = el("div", "club-actions");
  const cancel = el("button", "btn btn-ghost btn-sm", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", () => { clubUi.newResult = false; renderClubs(); });
  const save = el("button", "btn btn-primary btn-sm", "Save result");
  save.type = "submit";
  btns.appendChild(cancel);
  btns.appendChild(save);
  form.appendChild(btns);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const league = leagues.find((l) => l.id === leagueSel.value);
    const driver = members.find((m) => m.id === driverSel.value);
    const p = parseInt(place.value, 10);
    if (!league || !driver) return showMsg(msg, "Pick an event and a member.", "error");
    if (!Number.isInteger(p) || p < 1 || p > 999) return showMsg(msg, "The place must be 1 to 999.", "error");
    save.disabled = true;
    try {
      await addDoc(collection(db, "clubs", clubId, "results"), {
        leagueId: league.id,
        leagueName: league.name || "Event",
        driverId: driver.id,
        driverName: driver.displayName || "Member",
        place: p,
        racedAt: serverTimestamp(),
        createdBy: currentUser.uid
      });
      clubUi.newResult = false;
      toast("Result saved.");
      await loadClubData(clubId);
      renderClubs();
    } catch (err) {
      console.error(err);
      showMsg(msg, "Could not save the result. Try again.", "error");
      save.disabled = false;
    }
  });
  return form;
}
