// Messages page: one room for all members ("All messages") and private one-to-one chats.
// There are no servers and no group chats. A private chat is only between two members.
import { auth, db, isConfigured } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, deleteDoc,
  serverTimestamp, onSnapshot, runTransaction
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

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
let profile = { displayName: "", avatar: "", role: "member" };
let members = [];
let active = { type: "all", peer: null };
let publicMsgs = [];
let dmMsgs = [];
let publicUnsub = null;
let dmUnsub = null;
let publicReady = false;
let dmReady = false;
let forceScroll = false;
const knownPublic = new Set();
const knownDm = new Set();

const ROLE_INFO = {
  owner: { badge: "Owner", cls: "role-owner" },
  admin: { badge: "Admin", cls: "role-admin" },
  moderator: { badge: "Moderator", cls: "role-moderator" },
  "vip+": { badge: "VIP+", cls: "role-vip-plus" },
  vip: { badge: "VIP", cls: "role-vip" },
  team: { badge: "Team", cls: "role-team" },
  member: { badge: "Member", cls: "role-member" }
};
const ROLE_RANK = { owner: 0, admin: 1, moderator: 2, "vip+": 3, vip: 4, team: 5, member: 6 };

function roleInfo(role) {
  return ROLE_INFO[role] || ROLE_INFO.member;
}
function isStaff() {
  return ["owner", "admin", "moderator"].includes(profile.role);
}

/* ---------- Helpers ---------- */
function tsMillis(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  return 0;
}

// A pending server timestamp reads as 0 in the same session. Treat it as the newest value.
function tsNewest(v) {
  return tsMillis(v) || Number.MAX_SAFE_INTEGER;
}

function formatDate(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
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

function showErr(node, text) {
  node.textContent = text;
  node.className = "form-msg" + (text ? " error" : "");
}

function notifyDesktop(title, body) {
  try {
    if (window.fynxDesktop && typeof window.fynxDesktop.notify === "function") {
      window.fynxDesktop.notify(title, body);
    }
  } catch (err) {
    console.error(err);
  }
}

// Turn @name into a highlighted mention. Mark when the mention is for the current member.
function mentionFragment(text) {
  const frag = document.createDocumentFragment();
  const str = String(text || "");
  const myName = String(profile.displayName || "").trim().toLowerCase();
  const myFlat = myName.replace(/\s+/g, "");
  const re = /@[A-Za-z0-9_.\-+]+/g;
  let last = 0;
  let mentionsMe = false;
  let m;
  while ((m = re.exec(str))) {
    if (m.index > last) frag.appendChild(document.createTextNode(str.slice(last, m.index)));
    const token = m[0].slice(1).toLowerCase();
    const me = !!myName && (token === myName || token === myFlat || (token.length >= 3 && myName.startsWith(token)));
    frag.appendChild(el("span", "mention" + (me ? " me" : ""), m[0]));
    if (me) mentionsMe = true;
    last = m.index + m[0].length;
  }
  if (last < str.length) frag.appendChild(document.createTextNode(str.slice(last)));
  return { frag, mentionsMe };
}

function dmIdFor(peerId) {
  return [currentUser.uid, peerId].sort().join("__");
}

/* ---------- Unread badge for "All messages" ---------- */
function seenKey() {
  return "fynxChatSeen:" + (currentUser ? currentUser.uid : "");
}
function seenAt() {
  try {
    return Number(localStorage.getItem(seenKey())) || 0;
  } catch (err) {
    return 0;
  }
}
function markAllSeen() {
  try {
    localStorage.setItem(seenKey(), String(Date.now()));
  } catch (err) {
    console.error(err);
  }
}
function renderUnread() {
  const badge = $("allUnread");
  if (!badge || !currentUser) return;
  const seen = seenAt();
  const count = publicMsgs.filter((m) => m.authorId !== currentUser.uid && tsMillis(m.createdAt) > seen).length;
  badge.textContent = count > 99 ? "99+" : String(count);
  badge.classList.toggle("hidden", count === 0 || active.type === "all");
}

/* ---------- Login check (same as the dashboard) ---------- */
window.addEventListener("pageshow", (e) => {
  if (e.persisted) location.reload();
});

if (!isConfigured) {
  $("chatMain").hidden = false;
  $("configNotice").classList.remove("hidden");
  $("chatApp").classList.add("hidden");
} else {
  onAuthStateChanged(auth, async (user) => {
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

    // A member removed by the Owner cannot use the site. If the check fails, go back to login (fail closed).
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
      const snap = await getDoc(doc(db, "users", user.uid));
      const d = snap.exists() ? snap.data() : {};
      profile = {
        displayName: d.displayName || user.displayName || "Member",
        avatar: d.avatar || "",
        role: d.role || "member"
      };
    } catch (err) {
      console.error("Profile load failed:", err);
      profile = { displayName: user.displayName || "Member", avatar: "", role: "member" };
    }

    $("chatMain").hidden = false;
    renderAvatar($("chatMe"), profile.avatar, profile.displayName);
    await loadMembers();
    watchPublic();
    openFromUrl();
  });
}

async function logout() {
  if (isConfigured) await signOut(auth);
  location.href = "index.html";
}
$("logoutLink").addEventListener("click", (e) => {
  e.preventDefault();
  logout();
});

/* ---------- Member list on the left ---------- */
async function loadMembers() {
  const box = $("dmList");
  try {
    const snap = await getDocs(collection(db, "users"));
    members = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    members.sort((a, b) => {
      const ra = ROLE_RANK[a.role] ?? 9;
      const rb = ROLE_RANK[b.role] ?? 9;
      if (ra !== rb) return ra - rb;
      return String(a.displayName || "").localeCompare(String(b.displayName || ""), undefined, { sensitivity: "base" });
    });
    renderDmList();
  } catch (err) {
    console.error(err);
    box.innerHTML = "";
    box.appendChild(el("p", "empty", "Could not load members."));
  }
}

function renderDmList() {
  const box = $("dmList");
  if (!box || !currentUser) return;
  const q = ($("dmSearch") ? $("dmSearch").value : "").trim().toLowerCase();
  const list = members.filter((m) => {
    if (m.id === currentUser.uid) return false;
    if (!q) return true;
    return String(m.displayName || "").toLowerCase().includes(q) || roleInfo(m.role).badge.toLowerCase().includes(q);
  });

  box.innerHTML = "";
  if (!members.length) {
    box.appendChild(el("p", "empty", "No members yet."));
    return;
  }
  if (!list.length) {
    box.appendChild(el("p", "empty", `No member matches "${$("dmSearch").value.trim()}".`));
    return;
  }
  for (const m of list) {
    const on = active.type === "dm" && active.peer && active.peer.id === m.id;
    const item = el("button", "dm-item" + (on ? " active" : ""));
    item.type = "button";
    const av = el("div", "avatar dm-avatar");
    renderAvatar(av, m.avatar || "", m.displayName || "Member");
    item.appendChild(av);
    const txt = el("span", "dm-text");
    txt.appendChild(el("strong", "", m.displayName || "Member"));
    const role = m.role || "member";
    if (role !== "member" && ROLE_INFO[role]) {
      txt.appendChild(el("span", "badge badge-" + roleInfo(role).cls, roleInfo(role).badge));
    }
    item.appendChild(txt);
    item.addEventListener("click", () => openDm(m));
    box.appendChild(item);
  }
}

$("dmSearch").addEventListener("input", renderDmList);

/* ---------- Rooms ---------- */
function openFromUrl() {
  const dmUid = new URLSearchParams(location.search).get("dm");
  const peer = dmUid ? members.find((m) => m.id === dmUid) : null;
  if (peer && currentUser && peer.id !== currentUser.uid) openDm(peer);
  else openAll();
}

function setRoomHeader() {
  const avatar = $("peerAvatar");
  const badge = $("peerBadge");
  if (active.type === "dm" && active.peer) {
    const peer = members.find((m) => m.id === active.peer.id) || active.peer;
    avatar.classList.remove("hidden");
    renderAvatar(avatar, peer.avatar || "", peer.displayName || "Member");
    $("roomTitle").textContent = peer.displayName || "Member";
    $("roomSub").textContent = "Private message";
    const role = peer.role || "member";
    badge.textContent = roleInfo(role).badge;
    badge.className = "badge badge-" + roleInfo(role).cls;
    $("msgInput").placeholder = "Message " + (peer.displayName || "member") + "...";
  } else {
    avatar.classList.add("hidden");
    avatar.innerHTML = "";
    badge.className = "badge hidden";
    $("roomTitle").textContent = "All messages";
    $("roomSub").textContent = "Open to all logged-in FYNX members";
    $("msgInput").placeholder = "Write a message for all members...";
  }
}

function openAll() {
  active = { type: "all", peer: null };
  if (dmUnsub) {
    dmUnsub();
    dmUnsub = null;
  }
  dmMsgs = [];
  dmReady = false;
  knownDm.clear();
  $("roomAll").classList.add("active");
  setRoomHeader();
  renderDmList();
  markAllSeen();
  renderUnread();
  renderMessages();
  focusInput();
}

function openDm(peer) {
  active = { type: "dm", peer };
  if (dmUnsub) {
    dmUnsub();
    dmUnsub = null;
  }
  dmMsgs = [];
  dmReady = false;
  knownDm.clear();
  $("roomAll").classList.remove("active");
  setRoomHeader();
  renderDmList();
  renderMessages();
  subscribeDm(peer.id);
  focusInput();

  // Keep the address bar in sync, so a reload opens the same chat.
  try {
    const url = new URL(location.href);
    url.searchParams.set("dm", peer.id);
    history.replaceState(null, "", url);
  } catch (err) {
    console.error(err);
  }
}

$("roomAll").addEventListener("click", () => {
  openAll();
  try {
    const url = new URL(location.href);
    url.searchParams.delete("dm");
    history.replaceState(null, "", url);
  } catch (err) {
    console.error(err);
  }
});

function focusInput() {
  const input = $("msgInput");
  if (input && window.matchMedia("(min-width: 821px)").matches) input.focus();
}

/* ---------- The room for all members (live) ---------- */
function watchPublic() {
  if (publicUnsub || !currentUser) return;
  publicReady = false;
  knownPublic.clear();
  publicUnsub = onSnapshot(collection(db, "chat"), (snap) => {
    const msgs = snap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));

    // New messages from other members: notify in the desktop app.
    const fresh = msgs.filter((m) => !knownPublic.has(m.id));
    msgs.forEach((m) => knownPublic.add(m.id));
    if (publicReady && fresh.length) {
      const others = fresh.filter((m) => m.authorId !== currentUser.uid);
      if (others.length) {
        const last = others[others.length - 1];
        notifyDesktop("New chat message", `${last.authorName || "Member"}: ${String(last.body || "").slice(0, 140)}`);
      }
    }
    publicReady = true;
    publicMsgs = msgs;

    if (active.type === "all") {
      markAllSeen();
      renderMessages();
    }
    renderUnread();
  }, (err) => {
    console.error(err);
    if (active.type === "all") {
      const list = $("msgList");
      list.innerHTML = "";
      list.appendChild(el("p", "empty", "Could not load the messages. Please try again later."));
    }
  });
}

/* ---------- A private chat (live) ---------- */
function subscribeDm(peerId) {
  const dmId = dmIdFor(peerId);
  dmUnsub = onSnapshot(collection(db, "dms", dmId, "messages"), (snap) => {
    if (active.type !== "dm" || !active.peer || active.peer.id !== peerId) return;
    const msgs = snap.docs.map((d) => ({ id: d.id, ref: d.ref, ...d.data() }));

    const fresh = msgs.filter((m) => !knownDm.has(m.id));
    msgs.forEach((m) => knownDm.add(m.id));
    if (dmReady && fresh.length) {
      const others = fresh.filter((m) => m.authorId !== currentUser.uid);
      if (others.length) {
        const last = others[others.length - 1];
        notifyDesktop("New message from " + (active.peer.displayName || "Member"), String(last.body || "").slice(0, 170));
      }
    }
    dmReady = true;
    dmMsgs = msgs;
    renderMessages();
  }, (err) => {
    console.error(err);
    const list = $("msgList");
    list.innerHTML = "";
    list.appendChild(el("p", "empty", "Could not load this chat. Please try again later."));
  });
}

/* ---------- Draw the messages ---------- */
function renderMessages() {
  const list = $("msgList");
  if (!list) return;
  const isAll = active.type === "all";
  const msgs = (isAll ? publicMsgs : dmMsgs).slice();

  // Keep the view at the newest message when the reader is already near the bottom.
  const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 130 || !list.querySelector(".msg-row");
  msgs.sort((a, b) => tsNewest(a.createdAt) - tsNewest(b.createdAt));

  list.innerHTML = "";
  if (!msgs.length) {
    list.appendChild(el("p", "empty", isAll ? "No messages yet. Say hello to the team!" : "No messages yet. Write the first one."));
    return;
  }

  for (const m of msgs) {
    const mine = m.authorId === currentUser.uid;
    const row = el("div", "msg-row" + (mine ? " own" : ""));
    const avatar = el("div", "avatar msg-avatar");
    renderAvatar(avatar, m.authorAvatar || "", m.authorName || "Member");
    row.appendChild(avatar);

    const main = el("div", "msg-main");
    const meta = el("div", "msg-meta");
    meta.appendChild(el("strong", "", m.authorName || "Member"));
    const role = m.authorRole || "member";
    if (isAll && !mine && role !== "member" && ROLE_INFO[role]) {
      meta.appendChild(el("span", "badge badge-" + roleInfo(role).cls, roleInfo(role).badge));
    }
    meta.appendChild(el("span", "msg-time", formatDate(tsMillis(m.createdAt))));
    if (mine || (isAll && isStaff())) {
      const del = el("button", "chat-link danger msg-del", "Delete");
      del.type = "button";
      del.title = "Delete this message";
      del.addEventListener("click", () => deleteMessage(m, del));
      meta.appendChild(del);
    }
    main.appendChild(meta);

    const text = mentionFragment(m.body || "");
    const p = el("p", "chat-text");
    p.appendChild(text.frag);
    if (text.mentionsMe && !mine) row.classList.add("mentions-me");
    main.appendChild(p);

    row.appendChild(main);
    list.appendChild(row);
  }

  if (nearBottom || forceScroll) list.scrollTop = list.scrollHeight;
  forceScroll = false;
}

async function deleteMessage(m, btn) {
  if (!window.confirm("Delete this message? This cannot be undone.")) return;
  if (btn) btn.disabled = true;
  try {
    await deleteDoc(m.ref);
    toast("Message deleted.");
  } catch (err) {
    console.error(err);
    if (btn) btn.disabled = false;
    toast("Could not delete the message. Please try again later.");
  }
}

/* ---------- Write a message ---------- */
// Rate limit: block spam. One message at a time, a short pause between messages,
// and a maximum number of messages in a short window.
// The real limit is in the Firestore rules (rate/{uid}). Each message writes the
// counter document in the same transaction, so reloading the page or changing
// the browser code does not reset the limit. This local check only gives a fast message.
const RATE_COOLDOWN_MS = 1500;
const RATE_WINDOW_MS = 30000;
const RATE_MAX = 10;
let lastSentAt = 0;
let sendTimes = [];
let sending = false;

function rateLimitWait() {
  const now = Date.now();
  if (now - lastSentAt < RATE_COOLDOWN_MS) {
    return RATE_COOLDOWN_MS - (now - lastSentAt);
  }
  sendTimes = sendTimes.filter((t) => now - t < RATE_WINDOW_MS);
  if (sendTimes.length >= RATE_MAX) {
    return RATE_WINDOW_MS - (now - sendTimes[0]);
  }
  return 0;
}

// Save the counter document and the new message together. The rules accept the
// message only when this counter document is written in the same transaction.
async function sendWithRateLimit(base, body, isAll) {
  const rateRef = doc(db, "rate", currentUser.uid);
  const msgRef = isAll
    ? doc(collection(db, "chat"))
    : doc(collection(db, "dms", dmIdFor(active.peer.id), "messages"));

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(rateRef);
    const now = Date.now();
    const data = snap.exists() ? snap.data() : null;
    const count = (data && Number(data.count)) || 0;
    const inWindow = !!data && now - tsMillis(data.windowStart) < RATE_WINDOW_MS;
    if (inWindow && count >= RATE_MAX) {
      const wait = RATE_WINDOW_MS - (now - tsMillis(data.windowStart));
      const e = new Error("rate-limited");
      e.rateWait = wait;
      throw e;
    }

    tx.set(rateRef, inWindow
      ? { uid: currentUser.uid, windowStart: data.windowStart, count: count + 1, last: serverTimestamp() }
      : { uid: currentUser.uid, windowStart: serverTimestamp(), count: 1, last: serverTimestamp() });

    tx.set(msgRef, isAll
      ? { ...base, authorRole: profile.role || "member", parentId: "", createdAt: serverTimestamp() }
      : { ...base, createdAt: serverTimestamp() });
  });
}

const input = $("msgInput");
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    $("msgForm").requestSubmit();
  }
});

$("msgForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  const err = $("msgErr");
  const btn = $("msgSendBtn");
  const body = input.value.trim();
  if (!body) {
    showErr(err, "Write a message first.");
    input.focus();
    return;
  }
  if (active.type === "dm" && !active.peer) return;

  if (sending) return;
  const waitMs = rateLimitWait();
  if (waitMs > 0) {
    const secs = Math.max(1, Math.ceil(waitMs / 1000));
    showErr(err, `Slow down. Wait ${secs} second${secs === 1 ? "" : "s"} before the next message.`);
    return;
  }

  sending = true;
  btn.disabled = true;
  showErr(err, "");
  try {
    const base = {
      authorId: currentUser.uid,
      authorName: profile.displayName || "Member",
      authorAvatar: profile.avatar || "",
      body
    };
    await sendWithRateLimit(base, body, active.type === "all");
    const sentAt = Date.now();
    lastSentAt = sentAt;
    sendTimes.push(sentAt);
    input.value = "";
    input.style.height = "auto";
    forceScroll = true;
  } catch (err2) {
    console.error(err2);
    const code = err2 && err2.code ? String(err2.code) : "";
    if (err2 && err2.rateWait > 0) {
      const secs = Math.max(1, Math.ceil(err2.rateWait / 1000));
      showErr(err, `Slow down. Wait ${secs} second${secs === 1 ? "" : "s"} before the next message.`);
    } else if (code.includes("permission-denied")) {
      showErr(err, "Slow down. Wait a moment before the next message.");
    } else {
      showErr(err, "Could not send the message. Try again.");
    }
  } finally {
    sending = false;
    btn.disabled = false;
    input.focus();
  }
});
