// Tickets dashboard: users create tickets and reply; staff see all tickets.
import { auth, db, isConfigured } from "./firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, addDoc, updateDoc,
  query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let isStaff = false;
let tickets = [];
let activeId = null;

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
    $("whoami").textContent = `Signed in as ${user.displayName || user.email} (${user.email})`;

    // Staff check: users/{uid}.role === "admin"
    try {
      const snap = await getDoc(doc(db, "users", user.uid));
      isStaff = snap.exists() && snap.data().role === "admin";
    } catch (err) {
      console.error("Role check failed:", err);
      isStaff = false;
    }
    $("adminBadge").classList.toggle("hidden", !isStaff);
    $("staffControls").classList.toggle("hidden", !isStaff);

    await loadTickets();
  });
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
    list.appendChild(el("p", "empty", isStaff ? "No tickets yet." : "You have no tickets yet. Open one to get help."));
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
      authorName: currentUser.displayName || currentUser.email,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // The first message is the first reply in the thread.
    await addDoc(collection(db, "tickets", ticketRef.id, "replies"), {
      authorId: currentUser.uid,
      authorName: currentUser.displayName || currentUser.email,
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
      authorName: currentUser.displayName || currentUser.email,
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
