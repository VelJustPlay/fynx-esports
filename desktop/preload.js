// Bridge between the FYNX website (inside the app window) and the desktop app.
// The site can show a Windows notification and ask the app to install an update.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("fynxDesktop", {
  // Show a Windows notification. Title and body are cut to a safe length in main.js.
  notify: (title, body) => {
    try {
      ipcRenderer.send("fynx:notify", {
        title: String(title || ""),
        body: String(body || "")
      });
    } catch (err) {
      // Notifications are a nice extra only: never break the page.
    }
  },

  // Start the update that the app found (download, then restart into the new version).
  installUpdate: () => ipcRenderer.invoke("fynx:update-install").catch(() => false),

  // Small text updates for the Update button, for example "Downloading… 42%".
  onUpdateStatus: (callback) => {
    if (typeof callback !== "function") return;
    ipcRenderer.on("fynx:update-status", (_event, text) => callback(String(text || "")));
  }
});
