// FYNX Esports desktop app.
// The app is a window that shows the live FYNX website, so the site content is always the newest.
// The app program itself updates itself from GitHub Releases (new version made by GitHub Actions).
// Inside the app only these pages open: the login page, the dashboard and the legal pages.
// All other pages and the public home page open in the normal browser (or go to the dashboard).
const { app, BrowserWindow, shell, Menu, session, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");

const SITE_ORIGIN = "https://veljustplay.github.io";
const SITE_PATH = "/fynx-esports/";
const START_URL = SITE_ORIGIN + SITE_PATH + "dashboard.html";
const ENTRY_PAGE = "dashboard.html";
const ALLOWED_PAGES = ["login.html", "dashboard.html", "imprint.html", "privacy.html", "terms.html"];
const UPDATE_CHECK_EVERY_MS = 4 * 60 * 60 * 1000; // check again every 4 hours

let mainWindow = null;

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

// Automatic app updates. Runs only in the installed app (not with "npm start").
function setupAutoUpdate() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("error", (err) => {
    // No internet or no release yet: not an error for the user. Try again next time.
    console.error("Update check failed:", err);
  });

  autoUpdater.on("update-downloaded", async (info) => {
    if (!mainWindow) return;
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["Restart now", "Later"],
      defaultId: 0,
      cancelId: 1,
      title: "FYNX Esports update",
      message: "A new version of the FYNX app is ready.",
      detail: `Version ${info.version} is downloaded. Click "Restart now" to use it. If you click "Later", it installs by itself when you close the app.`
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });

  const check = () => {
    autoUpdater.checkForUpdates().catch((err) => console.error("Update check failed:", err));
  };

  check();
  setInterval(check, UPDATE_CHECK_EVERY_MS);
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
        spellcheck: false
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

    // Check GitHub for a newer app version. The new version installs by itself.
    setupAutoUpdate();
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
