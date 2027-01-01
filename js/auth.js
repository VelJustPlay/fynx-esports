// Login, registration and email verification with Firebase Authentication (email + password).
// A member must verify the email address before the dashboard, the chat and all data work.
// Login limit: after 4 failed tries for one email, that email waits 2 hours before the next try.
import { auth, isConfigured } from "./firebase.js";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  deleteUser,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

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

async function resetOldSessions() {
  if (!isConfigured || !isOldSession()) return;
  markSessionCurrent();
  try {
    await signOut(auth);
  } catch (err) {
    console.error("Session reset failed:", err);
  }
}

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

const authCard = $("authCard");
const verifyCard = $("verifyCard");
const verifyEmail = $("verifyEmail");
const verifyMsg = $("verifyMsg");
const verifyCheckBtn = $("verifyCheckBtn");
const verifyResendBtn = $("verifyResendBtn");
const verifyLogoutLink = $("verifyLogoutLink");
const verifyDeleteLink = $("verifyDeleteLink");
// A cached older page can load this file without the verify screen: keep the login form working.
const hasVerifyPanel = !!(authCard && verifyCard && verifyEmail && verifyMsg && verifyCheckBtn && verifyResendBtn && verifyLogoutLink && verifyDeleteLink);

let mode = "login"; // "login" | "register"
let registering = false;
let verifyUser = null;
let resendTimer = null;
let sendingVerify = false;

/* ---------- Safety limits ---------- */
const LOGIN_MAX_TRIES = 4;
const LOGIN_LOCK_MS = 2 * 60 * 60 * 1000; // 2 hours
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds between verification emails
const RESEND_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes after Firebase says "too many emails"
const RESET_COOLDOWN_MS = 60 * 1000; // 60 seconds between password reset emails
const RESET_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes after Firebase says "too many emails"
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

// Only these errors mean "wrong email or password". Network and server errors do not use up a try.
const WRONG_LOGIN_CODES = [
  "auth/invalid-credential",
  "auth/wrong-password",
  "auth/user-not-found",
  "auth/invalid-login-credentials"
];

const ERROR_TEXT = {
  "auth/email-already-in-use": "This email is already registered. Try to log in.",
  "auth/invalid-email": "This email address is not valid.",
  "auth/weak-password": "The password must have 8 or more characters, with a letter and a number.",
  "auth/user-disabled": "This account is blocked.",
  "auth/too-many-requests": "Too many tries. Wait before you try again.",
  "auth/network-request-failed": "Network error. Check your connection and try again."
};

/* ---------- Small storage helper (works when browser storage is off) ---------- */
const memStore = new Map();

function storeGet(key) {
  try {
    const value = window.localStorage.getItem(key);
    if (value !== null) return value;
  } catch (err) {
    // Browser storage can be off (private mode, strict settings).
  }
  return memStore.has(key) ? memStore.get(key) : null;
}

function storeSet(key, value) {
  memStore.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch (err) {
    // Keep the value in memory only.
  }
}

function storeRemove(key) {
  memStore.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch (err) {
    // Nothing to remove.
  }
}

function normEmail(email) {
  return String(email || "").trim().toLowerCase();
}

// Short fixed hash, so the email address itself is not saved in the browser storage.
function emailHash(email) {
  let h = 2166136261;
  const s = normEmail(email);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function plural(n, word) {
  return n + " " + word + (n === 1 ? "" : "s");
}

function formatWait(ms) {
  const total = Math.max(1, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return minutes > 0 ? plural(hours, "hour") + " " + plural(minutes, "minute") : plural(hours, "hour");
  }
  if (minutes > 0) return plural(minutes, "minute");
  return plural(seconds, "second");
}

/* ---------- Login lock: 4 failed tries, then a 2 hour wait ---------- */
function lockKey(email) {
  return "fynxLoginLock:" + emailHash(email);
}

function readLock(email) {
  try {
    const raw = storeGet(lockKey(email));
    const data = raw ? JSON.parse(raw) : null;
    if (!data || typeof data !== "object") return { fails: 0, lockedUntil: 0 };
    const fails = Number.isInteger(data.fails) && data.fails > 0 ? Math.min(data.fails, LOGIN_MAX_TRIES) : 0;
    const lockedUntil = typeof data.lockedUntil === "number" && data.lockedUntil > 0 ? data.lockedUntil : 0;
    // The wait is over: start again with 4 fresh tries.
    if (lockedUntil > 0 && Date.now() >= lockedUntil) return { fails: 0, lockedUntil: 0 };
    return { fails, lockedUntil };
  } catch (err) {
    return { fails: 0, lockedUntil: 0 };
  }
}

function recordFailedLogin(email) {
  const now = Date.now();
  const state = readLock(email);
  const fails = state.fails + 1;
  if (fails >= LOGIN_MAX_TRIES) {
    storeSet(lockKey(email), JSON.stringify({ fails: 0, lockedUntil: now + LOGIN_LOCK_MS }));
    return { locked: true, triesLeft: 0, waitMs: LOGIN_LOCK_MS };
  }
  storeSet(lockKey(email), JSON.stringify({ fails, lockedUntil: 0 }));
  return { locked: false, triesLeft: LOGIN_MAX_TRIES - fails, waitMs: 0 };
}

function clearLock(email) {
  storeRemove(lockKey(email));
}

/* ---------- Email cooldowns (stop email spam) ---------- */
function resetKey(email) {
  return "fynxResetSent:" + emailHash(email);
}

function resendKey(uid) {
  return "fynxVerifySent:" + uid;
}

// The stored value is the time when the wait ends.
function cooldownWait(key) {
  const until = Number(storeGet(key));
  if (!Number.isFinite(until) || until <= 0) return 0;
  const left = until - Date.now();
  return left > 0 ? left : 0;
}

function setCooldown(key, ms) {
  storeSet(key, String(Date.now() + ms));
}

function resetWait(email) {
  return cooldownWait(resetKey(email));
}

function resendWait(uid) {
  return cooldownWait(resendKey(uid));
}

function setVerifyMessage(text, kind = "") {
  verifyMsg.textContent = text;
  verifyMsg.className = "form-msg" + (kind ? " " + kind : "");
}

function updateResendButton() {
  if (!verifyResendBtn || !verifyUser) return;
  const wait = resendWait(verifyUser.uid);
  if (wait > 0) {
    verifyResendBtn.disabled = true;
    verifyResendBtn.textContent = `Send a new link (${Math.ceil(wait / 1000)} s)`;
    if (!resendTimer) resendTimer = setInterval(updateResendButton, 1000);
  } else {
    verifyResendBtn.disabled = false;
    verifyResendBtn.textContent = "Send a new link";
    if (resendTimer) {
      clearInterval(resendTimer);
      resendTimer = null;
    }
  }
}

function stopResendTimer() {
  if (resendTimer) {
    clearInterval(resendTimer);
    resendTimer = null;
  }
}

function showVerifyPanel(user, autoSend = false) {
  const showing = !verifyCard.classList.contains("hidden");
  const sameUser = showing && verifyUser && verifyUser.uid === user.uid;
  verifyUser = user;
  verifyEmail.textContent = user.email || "your email";
  if (sameUser) {
    updateResendButton();
    return;
  }
  authCard.classList.add("hidden");
  verifyCard.classList.remove("hidden");
  setVerifyMessage("", "");
  updateResendButton();
  // Login or page load of an unverified account: send a fresh link when the wait is over.
  if (autoSend && resendWait(user.uid) <= 0) sendVerifyLink(user, true);
}

function showAuthCard() {
  verifyUser = null;
  stopResendTimer();
  verifyCard.classList.add("hidden");
  authCard.classList.remove("hidden");
}

// The email is confirmed: get a fresh login token (with email_verified = true), then open the dashboard.
async function openDashboardAfterVerify(user) {
  try {
    await user.getIdToken(true);
  } catch (err) {
    console.error("Token refresh failed:", err);
    return false;
  }
  location.href = "dashboard.html";
  return true;
}

/* ---------- Form helpers ---------- */
function setMessage(text, kind = "") {
  formMsg.textContent = text;
  formMsg.className = "form-msg" + (kind ? " " + kind : "");
}

function setMode(next) {
  mode = next;
  const isLogin = mode === "login";

  tabLogin.classList.toggle("active", isLogin);
  tabRegister.classList.toggle("active", !isLogin);
  tabLogin.setAttribute("aria-selected", String(isLogin));
  tabRegister.setAttribute("aria-selected", String(!isLogin));
  tabLogin.tabIndex = isLogin ? 0 : -1;
  tabRegister.tabIndex = isLogin ? -1 : 0;
  form.setAttribute("aria-labelledby", isLogin ? "tabLogin" : "tabRegister");
  nameField.classList.toggle("hidden", isLogin);
  forgotRow.classList.toggle("hidden", !isLogin);
  agreeField.classList.toggle("hidden", isLogin);

  formTitle.textContent = isLogin ? "Welcome back" : "Join FYNX";
  formSub.textContent = isLogin
    ? "Log in to open and follow your tickets."
    : "Create a free account to open tickets and get your member pass.";
  submitBtn.textContent = isLogin ? "Log in" : "Create account";
  $("password").autocomplete = isLogin ? "current-password" : "new-password";
  $("password").placeholder = isLogin ? "Your password" : "At least 8 characters, with a letter and a number";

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

// Arrow keys move between the two tabs.
const tabList = tabLogin.closest ? tabLogin.closest(".tabs") : null;
if (tabList) {
  tabList.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = mode === "login" ? "register" : "login";
    setMode(next);
    (next === "login" ? tabLogin : tabRegister).focus();
  });
}

// Show or hide the password text.
const pwToggle = $("pwToggle");
const passwordInput = $("password");
if (pwToggle && passwordInput) {
  pwToggle.addEventListener("click", () => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    pwToggle.textContent = show ? "Hide" : "Show";
    pwToggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
    pwToggle.setAttribute("aria-pressed", String(show));
    passwordInput.focus({ preventScroll: true });
  });
}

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
  // A session reset logs out every browser once after a release.
  const sessionReady = resetOldSessions();
  // Signed in with a verified email: open the dashboard.
  // Signed in without a verified email: show the verify screen (no access to the site).
  onAuthStateChanged(auth, async (user) => {
    await sessionReady;
    user = auth.currentUser;
    // Let the Back shortly page know when the VelJustPlay owner account is signed in.
    try {
      if (window.fynxBackShortly && window.fynxBackShortly.setUser) {
        window.fynxBackShortly.setUser({ displayName: user ? user.displayName : "", email: user ? user.email : "" });
      }
    } catch (err) {}
    if (registering) return;
    if (!hasVerifyPanel) {
      // Cached older page: keep the login form usable.
      if (user && user.emailVerified) {
        location.href = "dashboard.html";
      } else if (user) {
        try {
          await signOut(auth);
        } catch (err) {
          console.error(err);
        }
        setMessage("Reload the page to verify your email.", "error");
      }
      return;
    }
    if (!user) {
      showAuthCard();
      return;
    }
    if (user.emailVerified) {
      location.href = "dashboard.html";
      return;
    }
    showVerifyPanel(user, true);
  });
}

function verifyErrorText(err) {
  const code = err && err.code ? String(err.code) : "";
  if (code === "auth/too-many-requests") return "Too many emails sent. Wait before you try again.";
  if (code === "auth/network-request-failed") return "Network error. Check your connection and try again.";
  if (code === "auth/unauthorized-continue-uri") return "Could not send the email. Press Send a new link.";
  return "Could not send the email. Press Send a new link.";
}

// Send a new confirmation link. The cooldown stops too many emails.
async function sendVerifyLink(user, quiet = false) {
  if (!user || sendingVerify) return;
  sendingVerify = true;
  if (hasVerifyPanel && !quiet) {
    verifyResendBtn.disabled = true;
    setVerifyMessage("Sending a new link...", "info");
  }
  try {
    await sendEmailVerification(user);
    setCooldown(resendKey(user.uid), RESEND_COOLDOWN_MS);
    if (hasVerifyPanel) setVerifyMessage("A new link is on the way. Check your inbox and spam folder.", "ok");
  } catch (err) {
    console.error("Verification email failed:", err);
    if (err && err.code === "auth/too-many-requests") setCooldown(resendKey(user.uid), RESEND_THROTTLE_MS);
    if (hasVerifyPanel) setVerifyMessage(verifyErrorText(err), "error");
  }
  sendingVerify = false;
  updateResendButton();
}

/* ---------- Verify screen buttons ---------- */
if (hasVerifyPanel) verifyCheckBtn.addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user) {
    showAuthCard();
    return;
  }
  verifyCheckBtn.disabled = true;
  setVerifyMessage("Checking...", "info");
  try {
    await user.reload();
    const fresh = auth.currentUser;
    if (fresh && fresh.emailVerified) {
      const opened = await openDashboardAfterVerify(fresh);
      if (opened) return;
      setVerifyMessage("Could not finish the check. Check your connection and try again.", "error");
    } else {
      setVerifyMessage("Your email is not verified yet. Open the link in your inbox, then try again.", "error");
    }
  } catch (err) {
    console.error(err);
    setVerifyMessage("Could not check the email. Check your connection and try again.", "error");
  }
  verifyCheckBtn.disabled = false;
});

if (hasVerifyPanel) verifyResendBtn.addEventListener("click", async () => {
  const user = auth.currentUser;
  if (!user) {
    showAuthCard();
    return;
  }
  const wait = resendWait(user.uid);
  if (wait > 0) {
    setVerifyMessage(`Wait ${formatWait(wait)} before you send a new link.`, "error");
    return;
  }
  await sendVerifyLink(user);
});

if (hasVerifyPanel) verifyLogoutLink.addEventListener("click", async (e) => {
  e.preventDefault();
  try {
    await signOut(auth);
  } catch (err) {
    console.error(err);
  }
  showAuthCard();
  setMessage("You logged out. Log in again to verify your email.", "");
});

// A wrong email address on the verify screen: let the member delete the new account.
if (hasVerifyPanel) verifyDeleteLink.addEventListener("click", async (e) => {
  e.preventDefault();
  const user = auth.currentUser;
  if (!user) {
    showAuthCard();
    return;
  }
  if (!window.confirm("Delete this account? You cannot undo this.")) return;
  try {
    await deleteUser(user);
    showAuthCard();
    setMessage("Your account was deleted.", "ok");
  } catch (err) {
    console.error(err);
    if (err && err.code === "auth/requires-recent-login") {
      try {
        await signOut(auth);
      } catch (err2) {
        console.error(err2);
      }
      showAuthCard();
      setMessage("Log in again, then press Delete this account.", "error");
    } else {
      setVerifyMessage("Could not delete the account. Try again later.", "error");
    }
  }
});

// Back from the mail app? Check again when the page becomes visible.
let lastAutoCheck = 0;
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible") return;
  if (!verifyUser || !auth.currentUser) return;
  if (verifyCard.classList.contains("hidden")) return;
  if (Date.now() - lastAutoCheck < 10000) return;
  lastAutoCheck = Date.now();
  try {
    await auth.currentUser.reload();
    const fresh = auth.currentUser;
    if (fresh && fresh.emailVerified) await openDashboardAfterVerify(fresh);
  } catch (err) {
    // Quiet check. The member can press the button to see the error.
  }
});

/* ---------- Login and register ---------- */
function handleLoginError(err, email) {
  const code = err && err.code ? String(err.code) : "";
  if (WRONG_LOGIN_CODES.includes(code)) {
    const result = recordFailedLogin(email);
    if (result.locked) {
      setMessage("Too many tries. Wait " + formatWait(result.waitMs) + " before you try again.", "error");
    } else {
      setMessage(
        `Wrong email or password. ${result.triesLeft} ${result.triesLeft === 1 ? "try" : "tries"} left.`,
        "error"
      );
    }
    return;
  }
  if (code === "auth/too-many-requests") {
    setMessage("Too many tries. Wait before you try again.", "error");
    return;
  }
  setMessage(ERROR_TEXT[code] || "Something went wrong. Try again.", "error");
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!isConfigured) return;

  const name = $("name").value.trim();
  const email = $("email").value.trim();
  const password = $("password").value;

  if (mode === "register") {
    if (name.length < 2) {
      setMessage("Enter a display name with 2 or more characters.", "error");
      return;
    }
    if (name.length > 32) {
      setMessage("The display name can have up to 32 characters.", "error");
      return;
    }
    if (!email) {
      setMessage("Enter your email address.", "error");
      return;
    }
    if (password.length < PASSWORD_MIN) {
      setMessage("The password must have 8 or more characters.", "error");
      return;
    }
    if (password.length > PASSWORD_MAX) {
      setMessage("The password must have 128 or fewer characters.", "error");
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setMessage("The password must have at least one letter and one number.", "error");
      return;
    }
    if (!agree.checked) {
      setMessage("You must be 16 or older and agree to the Terms and Privacy Policy.", "error");
      return;
    }
  } else {
    if (!email) {
      setMessage("Enter your email address.", "error");
      return;
    }
    if (!password) {
      setMessage("Enter your password.", "error");
      return;
    }
    // Locked after 4 failed tries: do not even contact Firebase.
    const lock = readLock(email);
    if (lock.lockedUntil > Date.now()) {
      setMessage("Too many tries. Wait " + formatWait(lock.lockedUntil - Date.now()) + " before you try again.", "error");
      return;
    }
  }

  submitBtn.disabled = true;
  setMessage(mode === "login" ? "Logging in..." : "Creating your account...", "info");

  if (mode === "login") {
    try {
      await signInWithEmailAndPassword(auth, email, password);
      clearLock(email);
      submitBtn.disabled = false;
      // onAuthStateChanged opens the dashboard, or the verify screen when the email is not verified yet.
    } catch (err) {
      console.error(err);
      handleLoginError(err, email);
      submitBtn.disabled = false;
    }
    return;
  }

  // Register: make the login, save the display name and send the confirmation link.
  // The profile and the member pass are made only after the email is verified.
  registering = true;
  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    try {
      await updateProfile(cred.user, { displayName: name });
    } catch (err) {
      console.error("Display name update failed:", err);
    }
    let sent = true;
    let sendErrText = "";
    try {
      await sendEmailVerification(cred.user);
      setCooldown(resendKey(cred.user.uid), RESEND_COOLDOWN_MS);
    } catch (err) {
      console.error("Verification email failed:", err);
      sent = false;
      sendErrText = verifyErrorText(err);
      if (err && err.code === "auth/too-many-requests") setCooldown(resendKey(cred.user.uid), RESEND_THROTTLE_MS);
    }
    registering = false;
    submitBtn.disabled = false;
    if (hasVerifyPanel) {
      showVerifyPanel(cred.user);
      if (!sent) setVerifyMessage(sendErrText, "error");
    } else {
      // Cached older page: sign out and ask to reload, so the verify screen can open.
      try {
        await signOut(auth);
      } catch (err) {
        console.error(err);
      }
      setMessage("Account created. Reload the page to verify your email.", "ok");
    }
  } catch (err) {
    console.error(err);
    registering = false;
    submitBtn.disabled = false;
    setMessage(ERROR_TEXT[err && err.code] || "Something went wrong. Try again.", "error");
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

  const wait = resetWait(email);
  if (wait > 0) {
    setMessage("Wait " + formatWait(wait) + " before you ask for a new reset link.", "error");
    return;
  }

  setMessage("Sending reset link...", "info");
  try {
    await sendPasswordResetEmail(auth, email);
    setCooldown(resetKey(email), RESET_COOLDOWN_MS);
    setMessage("If this email has an account, a reset link is on the way. Check your inbox.", "ok");
  } catch (err) {
    console.error(err);
    if (err && err.code === "auth/user-not-found") {
      setCooldown(resetKey(email), RESET_COOLDOWN_MS);
      setMessage("If this email has an account, a reset link is on the way. Check your inbox.", "ok");
    } else if (err && err.code === "auth/too-many-requests") {
      setCooldown(resetKey(email), RESET_THROTTLE_MS);
      setMessage("Too many emails sent. Wait before you try again.", "error");
    } else if (err && err.code === "auth/invalid-email") {
      setMessage("This email address is not valid.", "error");
    } else {
      setMessage("Could not send the email. Try again later.", "error");
    }
  }
});
