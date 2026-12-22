// Login and registration with Firebase Authentication (email + password).
import { auth, db, isConfigured } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  doc, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const $ = (id) => document.getElementById(id);

const tabLogin = $("tabLogin");
const tabRegister = $("tabRegister");
const nameField = $("nameField");
const formTitle = $("formTitle");
const formSub = $("formSub");
const submitBtn = $("submitBtn");
const formMsg = $("formMsg");
const switchText = $("switchText");
const form = $("authForm");

let mode = "login"; // "login" | "register"
let registering = false;

const ERROR_TEXT = {
  "auth/email-already-in-use": "This email is already registered. Try to log in.",
  "auth/invalid-email": "This email address is not valid.",
  "auth/weak-password": "The password must have 6 or more characters.",
  "auth/invalid-credential": "Wrong email or password.",
  "auth/wrong-password": "Wrong email or password.",
  "auth/user-not-found": "Wrong email or password.",
  "auth/too-many-requests": "Too many tries. Wait a minute and try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again."
};

// 8 hexadecimal digits, e.g. "0000000A". This is the member pass number.
function formatMemberNo(n) {
  return n.toString(16).toUpperCase().padStart(8, "0");
}

function setMessage(text, kind = "") {
  formMsg.textContent = text;
  formMsg.className = "form-msg" + (kind ? " " + kind : "");
}

function setMode(next) {
  mode = next;
  const isLogin = mode === "login";

  tabLogin.classList.toggle("active", isLogin);
  tabRegister.classList.toggle("active", !isLogin);
  nameField.classList.toggle("hidden", isLogin);

  formTitle.textContent = isLogin ? "Welcome back" : "Join FYNX";
  formSub.textContent = isLogin
    ? "Log in to open and follow your tickets."
    : "Create a free account to open tickets and get your member pass.";
  submitBtn.textContent = isLogin ? "Log in" : "Create account";
  $("password").autocomplete = isLogin ? "current-password" : "new-password";

  switchText.innerHTML = isLogin
    ? 'New to FYNX? <a href="#register" id="switchLink">Create an account</a>'
    : 'Already have an account? <a href="#login" id="switchLink">Log in</a>';
  $("switchLink").addEventListener("click", (e) => {
    e.preventDefault();
    setMode(isLogin ? "register" : "login");
  });

  // Small swap animation on the form.
  form.classList.remove("swap");
  void form.offsetWidth;
  form.classList.add("swap");

  setMessage("");
}

tabLogin.addEventListener("click", () => setMode("login"));
tabRegister.addEventListener("click", () => setMode("register"));

// Open the register tab when the URL ends with #register.
if (location.hash === "#register") setMode("register");
if (location.hash === "#login") setMode("login");

// Show a notice when Firebase config is missing.
if (!isConfigured) {
  $("configNotice").classList.remove("hidden");
  submitBtn.disabled = true;
} else {
  // Already signed in? Go to the dashboard.
  onAuthStateChanged(auth, (user) => {
    if (user && !registering) location.href = "dashboard.html";
  });
}

// New member: take the next member pass number, save the profile and claim Owner if free.
async function createProfile(uid, name, email) {
  await runTransaction(db, async (tx) => {
    const counterRef = doc(db, "meta", "counter");
    const ownerRef = doc(db, "meta", "owner");
    const counterSnap = await tx.get(counterRef);
    const ownerSnap = await tx.get(ownerRef);

    const next = (counterSnap.exists() ? counterSnap.data().last : 0) + 1;
    const memberNo = formatMemberNo(next);

    // The counter only goes up. The pass document is never deleted, so a number is never used twice.
    tx.set(counterRef, { last: next });
    tx.set(doc(db, "passes", memberNo), { uid, createdAt: serverTimestamp() });

    let role = "member";
    if (!ownerSnap.exists()) {
      tx.set(ownerRef, { uid, email, createdAt: serverTimestamp() });
      role = "owner";
    }

    tx.set(doc(db, "users", uid), {
      displayName: name,
      email,
      role,
      memberNo,
      createdAt: serverTimestamp()
    });
  });
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isConfigured) return;

  const name = $("name").value.trim();
  const email = $("email").value.trim();
  const password = $("password").value;

  if (mode === "register" && name.length < 2) {
    setMessage("Enter a display name with 2 or more characters.", "error");
    return;
  }
  if (!email) {
    setMessage("Enter your email address.", "error");
    return;
  }
  if (password.length < 6) {
    setMessage("The password must have 6 or more characters.", "error");
    return;
  }

  submitBtn.disabled = true;
  setMessage(mode === "login" ? "Logging in..." : "Creating your account...", "info");

  try {
    if (mode === "login") {
      await signInWithEmailAndPassword(auth, email, password);
      location.href = "dashboard.html";
    } else {
      registering = true;
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });
      await createProfile(cred.user.uid, name, email);
      registering = false;
      location.href = "dashboard.html";
    }
  } catch (err) {
    console.error(err);
    registering = false;

    // The login account exists, but the profile step failed. The dashboard finishes the setup.
    if (mode === "register" && auth.currentUser) {
      location.href = "dashboard.html";
      return;
    }

    setMessage(ERROR_TEXT[err.code] || "Something went wrong. Try again.", "error");
    submitBtn.disabled = false;
  }
});
