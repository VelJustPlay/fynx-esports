// FYNX Esports desktop app.
// The app is a window that shows the live FYNX website, so it always has the latest version.
const { app, BrowserWindow, shell, Menu, session } = require("electron");
const path = require("path");

const SITE_URL = "https://veljustplay.github.io/fynx-esports/dashboard.html";
const SITE_ORIGIN = "https://veljustplay.github.io";
const SITE_PATH = "/fynx-esports/";

let mainWindow = null;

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

    // Links that open a new window (for example Terms) open in the normal browser.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      shell.openExternal(url);
      return { action: "deny" };
    });

    // Keep the app on the FYNX site. Any other address opens in the normal browser.
    mainWindow.webContents.on("will-navigate", (event, url) => {
      let target;
      try {
        target = new URL(url);
      } catch (err) {
        event.preventDefault();
        return;
      }
      const onSite = target.origin === SITE_ORIGIN && target.pathname.startsWith(SITE_PATH);
      if (!onSite) {
        event.preventDefault();
        shell.openExternal(url);
      }
    });

    // Downloads (for example a saved file) go to the normal Downloads folder.
    session.defaultSession.on("will-download", (event, item) => {
      const name = item.getFilename();
      item.setSavePath(path.join(app.getPath("downloads"), name));
    });

    // Show the window when the page is ready (no white flash).
    mainWindow.once("ready-to-show", () => mainWindow.show());

    mainWindow.loadURL(SITE_URL);
    mainWindow.on("closed", () => {
      mainWindow = null;
    });
  });

  app.on("window-all-closed", () => {
    app.quit();
  });
}
