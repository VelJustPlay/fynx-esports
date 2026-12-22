// Login and registration with Firebase Authentication (email + password).
import { auth, db, isConfigured } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  doc, serverTimestamp, runTransaction
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { allocateMemberNo } from "./pass.js";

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
const forgotRow = $("forgotRow");
const forgotLink = $("forgotLink");
const agreeField = $("agreeField");
const agree = $("agree");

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
  forgotRow.classList.toggle("hidden", !isLogin);
  agreeField.classList.toggle("hidden", isLogin);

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

// The site owner removed this account.
if (new URLSearchParams(location.search).has("removed")) {
  setMessage("This account was removed by the site owner.", "error");
}

// The account check failed on the dashboard. Ask to log in again.
if (new URLSearchParams(location.search).has("check")) {
  setMessage("We could not check your account. Please log in again.", "error");
}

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

// New member: take the next free member pass number, save the profile and claim Owner if free.
async function createProfile(uid, name, email) {
  await runTransaction(db, async (tx) => {
    const ownerRef = doc(db, "meta", "owner");
    const ownerSnap = await tx.get(ownerRef);

    // Reads first, then writes. The counter only goes up and a pass document is never deleted.
    const memberNo = await allocateMemberNo(tx, uid);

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
  if (mode === "register" && !agree.checked) {
    setMessage("You must be 16 or older and agree to the Terms and Privacy Policy.", "error");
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
      // Send the confirmation link. The dashboard shows a small banner until the address is verified.
      try {
        await sendEmailVerification(cred.user);
      } catch (err) {
        console.error("Verification email failed:", err);
      }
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

// Forgot password: send a reset link to the email in the form.
forgotLink.addEventListener("click", async (e) => {
  e.preventDefault();
  if (!isConfigured) return;

  const email = $("email").value.trim();
  if (!email) {
    setMessage("Enter your email first, then click Forgot password.", "error");
    $("email").focus();
    return;
  }

  setMessage("Sending reset link...", "info");
  try {
    await sendPasswordResetEmail(auth, email);
    setMessage("If this email has an account, a reset link is on the way. Check your inbox.", "ok");
  } catch (err) {
    console.error(err);
    if (err.code === "auth/user-not-found") {
      setMessage("If this email has an account, a reset link is on the way. Check your inbox.", "ok");
    } else {
      setMessage(ERROR_TEXT[err.code] || "Could not send the email. Try again later.", "error");
    }
  }
});
