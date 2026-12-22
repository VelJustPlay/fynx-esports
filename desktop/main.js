// FYNX Esports desktop app.
// The app is a window that shows the live FYNX website, so the site content is always the newest.
// The app program itself updates from GitHub Releases (new version made by GitHub Actions).
// A new version does not install by itself at once: the app shows an Update button.
// The user clicks the button to update. If the user does not click it, the app updates itself after 7 days.
// Inside the app only these pages open: the login page, the dashboard and the legal pages.
// All other pages and the public home page open in the normal browser (or go to the dashboard).
const { app, BrowserWindow, shell, Menu, session, Notification, ipcMain } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");
const fs = require("fs");

const SITE_ORIGIN = "https://veljustplay.github.io";
const SITE_PATH = "/fynx-esports/";
const START_URL = SITE_ORIGIN + SITE_PATH + "dashboard.html";
const ENTRY_PAGE = "dashboard.html";
const ALLOWED_PAGES = ["login.html", "dashboard.html", "chat.html", "imprint.html", "privacy.html", "terms.html"];
const UPDATE_CHECK_EVERY_MS = 4 * 60 * 60 * 1000; // check again every 4 hours
const AUTO_INSTALL_AFTER_MS = 7 * 24 * 60 * 60 * 1000; // update by itself after 1 week
const UPDATE_BTN_ID = "fynxUpdateBtn";

let mainWindow = null;

// Update state.
let updateInfo = null; // { version } of the newest version found on GitHub
let updateOfferedAt = 0; // time when the Update button was first shown for this version
let updateInstalling = false; // download or install already started
let autoInstallTimer = null;

// The page name inside the FYNX site, for example "dashboard.html".
function sitePage(url) {
  try {
    const parsed = new URL(url);
    if (parsed.origin !== SITE_ORIGIN || !parsed.pathname.startsWith(SITE_PATH)) return null;
    return parsed.pathname.slice(SITE_PATH.length) || "";
  } catch (err) {
    return null;
  }
}

/* ---------- Update offer file (remembers when the Update button was first shown) ---------- */
function offerFilePath() {
  return path.join(app.getPath("userData"), "update-offer.json");
}

function readOffer() {
  try {
    const data = JSON.parse(fs.readFileSync(offerFilePath(), "utf8"));
    if (data && typeof data.version === "string" && typeof data.offeredAt === "number") return data;
  } catch (err) {
    // No file yet: the update was never offered.
  }
  return null;
}

function writeOffer(offer) {
  try {
    fs.writeFileSync(offerFilePath(), JSON.stringify(offer), "utf8");
  } catch (err) {
    console.error("Could not save the update offer:", err);
  }
}

/* ---------- Update button inside the page ---------- */
function sendUpdateStatus(text) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = mainWindow.webContents;
  wc.executeJavaScript(
    `(() => { const b = document.getElementById(${JSON.stringify(UPDATE_BTN_ID)}); if (b) b.textContent = ${JSON.stringify(text)}; })();`
  ).catch(() => {});
  try {
    wc.send("fynx:update-status", text);
  } catch (err) {
    // Page not ready yet.
  }
}

function updateButtonText() {
  if (updateInstalling) return `Downloading…`;
  return `Update app to v${updateInfo ? updateInfo.version : ""}`;
}

function showUpdateButton() {
  if (!updateInfo || !mainWindow || mainWindow.isDestroyed()) return;
  const label = updateButtonText();
  const version = updateInfo.version;
  const script = `(() => {
    const ID = ${JSON.stringify(UPDATE_BTN_ID)};
    let b = document.getElementById(ID);
    if (!b) {
      b = document.createElement("button");
      b.id = ID;
      b.type = "button";
      b.title = "FYNX Esports app update";
      Object.assign(b.style, {
        position: "fixed",
        right: "18px",
        bottom: "18px",
        zIndex: "99999",
        display: "inline-flex",
        alignItems: "center",
        gap: "8px",
        padding: "9px 16px",
        border: "0",
        borderRadius: "999px",
        background: "#8b5cf6",
        color: "#ffffff",
        fontFamily: "inherit",
        fontSize: "0.86rem",
        fontWeight: "600",
        lineHeight: "1.2",
        cursor: "pointer",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(167, 139, 250, 0.45)"
      });
      b.addEventListener("mouseenter", () => { if (!b.disabled) b.style.background = "#7c4ff0"; });
      b.addEventListener("mouseleave", () => { if (!b.disabled) b.style.background = "#8b5cf6"; });
      b.addEventListener("click", () => {
        if (b.disabled) return;
        b.disabled = true;
        b.style.opacity = "0.85";
        b.style.cursor = "default";
        b.textContent = "Downloading…";
        if (window.fynxDesktop && window.fynxDesktop.installUpdate) window.fynxDesktop.installUpdate();
      });
      document.body.appendChild(b);
    }
    b.dataset.version = ${JSON.stringify(version)};
    b.textContent = ${JSON.stringify(label)};
  })();`;
  mainWindow.webContents.executeJavaScript(script).catch((err) => console.error("Update button failed:", err));
}

function removeUpdateButton() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents
    .executeJavaScript(
      `(() => { const b = document.getElementById(${JSON.stringify(UPDATE_BTN_ID)}); if (b) b.remove(); })();`
    )
    .catch(() => {});
}

/* ---------- Update install path (button click, or automatic after 1 week) ---------- */
function startInstall() {
  if (!updateInfo || updateInstalling) return;
  updateInstalling = true;
  if (autoInstallTimer) {
    clearTimeout(autoInstallTimer);
    autoInstallTimer = null;
  }
  showUpdateButton();
  sendUpdateStatus("Downloading… 0%");
  autoUpdater.downloadUpdate().catch((err) => {
    console.error("Update download failed:", err);
    updateInstalling = false;
    showUpdateButton();
  });
}

// If the user does not click the Update button, install the update when the week is over.
function planAutoInstall() {
  if (!updateInfo || updateInstalling) return;
  const left = updateOfferedAt + AUTO_INSTALL_AFTER_MS - Date.now();
  if (left <= 0) {
    startInstall();
    return;
  }
  if (autoInstallTimer) clearTimeout(autoInstallTimer);
  autoInstallTimer = setTimeout(() => {
    autoInstallTimer = null;
    if (updateInfo && !updateInstalling) startInstall();
  }, Math.min(left, 2147483000));
}

// App updates. Runs only in the installed app (not with "npm start").
function setupAutoUpdate() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on("error", (err) => {
    // No internet or no release yet: not an error for the user. Try again next time.
    console.error("Update check failed:", err);
    if (updateInstalling) {
      updateInstalling = false;
      showUpdateButton();
    }
  });

  autoUpdater.on("update-not-available", () => {
    // Nothing new (or the release was removed): take the button away.
    if (!updateInstalling) {
      updateInfo = null;
      updateOfferedAt = 0;
      if (autoInstallTimer) {
        clearTimeout(autoInstallTimer);
        autoInstallTimer = null;
      }
      removeUpdateButton();
    }
  });

  autoUpdater.on("update-available", (info) => {
    if (!info || !info.version) return;
    updateInfo = { version: info.version };

    // Save the first time this version was offered. A newer version starts a new week.
    const saved = readOffer();
    if (!saved || saved.version !== info.version) {
      updateOfferedAt = Date.now();
      writeOffer({ version: info.version, offeredAt: updateOfferedAt });
    } else {
      updateOfferedAt = saved.offeredAt;
    }

    showUpdateButton();
    planAutoInstall();
  });

  autoUpdater.on("download-progress", (progress) => {
    if (!updateInstalling) return;
    const percent = Math.max(0, Math.min(100, Math.round((progress && progress.percent) || 0)));
    sendUpdateStatus(`Downloading… ${percent}%`);
  });

  autoUpdater.on("update-downloaded", () => {
    // The new version is ready: close and install it now.
    sendUpdateStatus("Restarting…");
    setTimeout(() => {
      try {
        autoUpdater.quitAndInstall();
      } catch (err) {
        console.error("Update install failed:", err);
        updateInstalling = false;
        showUpdateButton();
      }
    }, 600);
  });

  // The page can also ask for the install (the Update button uses this).
  ipcMain.handle("fynx:update-install", () => {
    if (!updateInfo) return false;
    startInstall();
    return true;
  });

  const check = () => {
    autoUpdater.checkForUpdates().catch((err) => console.error("Update check failed:", err));
  };

  check();
  setInterval(check, UPDATE_CHECK_EVERY_MS);
}

/* ---------- Windows notifications (new broadcast, new chat message) ---------- */
function setupNotifications() {
  ipcMain.on("fynx:notify", (_event, data) => {
    if (!data || !Notification.isSupported()) return;
    const title = String(data.title || "FYNX Esports").trim().slice(0, 120) || "FYNX Esports";
    const body = String(data.body || "").trim().slice(0, 200);
    if (!body) return;
    try {
      const note = new Notification({
        title,
        body,
        icon: path.join(__dirname, "icon.png")
      });
      note.on("click", () => {
        if (!mainWindow) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      });
      note.show();
    } catch (err) {
      console.error("Notification failed:", err);
    }
  });
}

// Only one copy of the app runs at a time.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    // No menu bar: the app is just the site in a window.
    Menu.setApplicationMenu(null);

    mainWindow = new BrowserWindow({
      width: 1240,
      height: 860,
      minWidth: 360,
      minHeight: 520,
      backgroundColor: "#0b0b12",
      title: "FYNX Esports",
      icon: path.join(__dirname, "icon.png"),
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        preload: path.join(__dirname, "preload.js")
      }
    });

    // Links that open a new window: app pages stay in the app, other links open in the normal browser.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      const page = sitePage(url);
      if (page !== null && ALLOWED_PAGES.includes(page)) {
        mainWindow.loadURL(url);
      } else {
        shell.openExternal(url);
      }
      return { action: "deny" };
    });

    // Keep the app on the login page, the dashboard and the legal pages.
    mainWindow.webContents.on("will-navigate", (event, url) => {
      const page = sitePage(url);
      if (page === null) {
        // Another website: open it in the normal browser.
        event.preventDefault();
        shell.openExternal(url);
        return;
      }
      if (page === "" || page === "/" || page === "index.html") {
        // The public home page is not part of the app: go to the dashboard (or the login page).
        event.preventDefault();
        mainWindow.loadURL(SITE_ORIGIN + SITE_PATH + ENTRY_PAGE);
        return;
      }
      if (!ALLOWED_PAGES.includes(page)) {
        event.preventDefault();
        shell.openExternal(url);
      }
    });

    // Hide links to the public home page and the marketing sections. The legal links at the bottom stay.
    mainWindow.webContents.on("dom-ready", () => {
      mainWindow.webContents
        .insertCSS(`
          .nav-links a[href="index.html"], .nav-links a[href^="#"], .nav-links a[href="index.html#register"],
          .hero-actions a[href="index.html"],
          .footer-links a[href="index.html"], .footer-links a[href="index.html#tickets"],
          a[href="login.html#register"] { display: none !important; }
        `)
        .catch(() => {});
    });

    // Every page gets the Update button again when a new version is waiting.
    mainWindow.webContents.on("did-finish-load", () => {
      if (updateInfo && !updateInstalling) showUpdateButton();
    });

    // Downloads (for example a saved file) go to the normal Downloads folder.
    session.defaultSession.on("will-download", (event, item) => {
      const name = item.getFilename();
      item.setSavePath(path.join(app.getPath("downloads"), name));
    });

    // Show the window when the page is ready (no white flash).
    mainWindow.once("ready-to-show", () => mainWindow.show());

    mainWindow.loadURL(START_URL);
    mainWindow.on("closed", () => {
      mainWindow = null;
    });

    // Show Windows notifications for new broadcasts and chat messages.
    setupNotifications();

    // Check GitHub for a newer app version. The app shows an Update button (or updates by itself after 1 week).
    setupAutoUpdate();
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
