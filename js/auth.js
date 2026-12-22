// Login and registration with Firebase Authentication (email + password).
import { auth, db, isConfigured } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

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

// 8 random hexadecimal digits, e.g. "A7F319C4". This is the member pass.
function makeMemberNo() {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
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
    if (user) location.href = "dashboard.html";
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
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName: name });

      // Save the user profile in Cloud Firestore: users/{uid}
      await setDoc(doc(db, "users", cred.user.uid), {
        displayName: name,
        email: email,
        role: "member",
        memberNo: makeMemberNo(),
        createdAt: serverTimestamp()
      });

      location.href = "dashboard.html";
    }
  } catch (err) {
    console.error(err);
    setMessage(ERROR_TEXT[err.code] || "Something went wrong. Try again.", "error");
    submitBtn.disabled = false;
  }
});
