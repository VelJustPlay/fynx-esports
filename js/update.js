// FYNX site update check. Runs on every page.
// It reads version.json from the site.
// Big update (version.json has "major": true): a popup with the download link.
// The popup has no close button. It goes away only after the member clicks the download link.
// Small update (newer version in version.json): a small "Update available" button at the bottom left.
(function () {
  "use strict";

  // The version of the files on this page.
  // The site version workflow changes this number on every new deploy. Do not edit it by hand.
  var PAGE_VERSION = "2.0.1";

  var BIG_KEY = "fynxBigUpdateSeen"; // stores the big version number the member downloaded, for example "2"
  var SITE_KEY = "fynxSiteVersionSeen"; // stores the last site version the member already loaded

  function read(key) {
    try { return window.localStorage.getItem(key) || ""; } catch (err) { return ""; }
  }
  function write(key, value) {
    try { window.localStorage.setItem(key, value); } catch (err) {}
  }
  function parts(v) {
    return String(v || "0").split(".").map(function (n) { return parseInt(n, 10) || 0; });
  }
  function isNewer(server, page) {
    var a = parts(server), b = parts(page);
    var len = Math.max(a.length, b.length);
    for (var i = 0; i < len; i++) {
      var x = a[i] || 0, y = b[i] || 0;
      if (x > y) return true;
      if (x < y) return false;
    }
    return false;
  }
  function majorOf(v) {
    return String(parts(v)[0]);
  }
  function addStyle(css) {
    if (document.getElementById("fynxUpdateStyle")) return;
    var s = document.createElement("style");
    s.id = "fynxUpdateStyle";
    s.textContent = css;
    document.head.appendChild(s);
  }

  var CSS =
    ".fynx-upd-back{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(8,6,16,.88);-webkit-backdrop-filter:blur(5px);backdrop-filter:blur(5px)}" +
    ".fynx-upd-card{width:min(430px,100%);max-height:calc(100vh - 36px);overflow:auto;padding:26px 22px;border-radius:18px;border:1px solid rgba(139,92,246,.6);background:#161226;color:#ece8f8;text-align:center;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 24px 70px rgba(0,0,0,.6)}" +
    ".fynx-upd-badge{display:inline-block;font-family:Rajdhani,Inter,system-ui,sans-serif;font-weight:700;font-size:.72rem;letter-spacing:.24em;text-transform:uppercase;color:#c9b8ff;border:1px solid rgba(139,92,246,.55);background:rgba(139,92,246,.16);border-radius:999px;padding:5px 12px}" +
    ".fynx-upd-card h2{margin:14px 0 8px;font-size:1.5rem;line-height:1.15;text-transform:uppercase;letter-spacing:.03em;color:#fff;font-family:Rajdhani,Inter,system-ui,sans-serif}" +
    ".fynx-upd-card p{margin:0 0 16px;font-size:.94rem;line-height:1.5;color:#b9b2d4}" +
    ".fynx-upd-link{display:block;width:100%;box-sizing:border-box;padding:13px 18px;border-radius:12px;background:#8b5cf6;color:#fff;font-weight:700;font-size:1rem;text-decoration:none;font-family:Rajdhani,Inter,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase}" +
    ".fynx-upd-link:hover{background:#7c3aed}" +
    ".fynx-upd-notes{display:inline-block;margin-top:12px;font-size:.82rem;color:#a5b4fc}" +
    ".fynx-upd-mini{position:fixed;left:14px;bottom:14px;z-index:9990;display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:999px;border:1px solid rgba(139,92,246,.6);background:#1d1730;color:#ece8f8;font-family:Rajdhani,Inter,system-ui,sans-serif;font-weight:700;font-size:.82rem;letter-spacing:.08em;text-transform:uppercase;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.5)}" +
    ".fynx-upd-mini:hover{border-color:#8b5cf6;background:#241c3d}" +
    ".fynx-upd-mini svg{width:15px;height:15px;flex:none}";

  function showBig(data) {
    if (document.getElementById("fynxUpdatePopup")) return;
    addStyle(CSS);

    var back = document.createElement("div");
    back.className = "fynx-upd-back";
    back.id = "fynxUpdatePopup";
    back.setAttribute("role", "dialog");
    back.setAttribute("aria-modal", "true");
    back.setAttribute("aria-labelledby", "fynxUpdateTitle");

    var card = document.createElement("div");
    card.className = "fynx-upd-card";

    var badge = document.createElement("span");
    badge.className = "fynx-upd-badge";
    badge.textContent = "Big update";
    card.appendChild(badge);

    var h = document.createElement("h2");
    h.id = "fynxUpdateTitle";
    h.textContent = data.title || "A new FYNX version is here";
    card.appendChild(h);

    var p = document.createElement("p");
    p.textContent = data.message || "Download the new version to get every new feature.";
    card.appendChild(p);

    var a = document.createElement("a");
    a.className = "fynx-upd-link";
    a.href = data.downloadUrl || data.releaseUrl || "#";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = data.buttonText || "Download the new version";
    a.addEventListener("click", function () {
      // The popup closes only after the member clicks the download link.
      write(BIG_KEY, majorOf(data.version));
      write(SITE_KEY, String(data.version || ""));
      setTimeout(function () {
        if (back.parentNode) back.parentNode.removeChild(back);
        document.body.style.overflow = "";
      }, 500);
    });
    card.appendChild(a);

    if (data.releaseUrl) {
      var notes = document.createElement("a");
      notes.className = "fynx-upd-notes";
      notes.href = data.releaseUrl;
      notes.target = "_blank";
      notes.rel = "noopener noreferrer";
      notes.textContent = "Read the release notes";
      card.appendChild(notes);
    }

    back.appendChild(card);
    // No close button, no Escape close and no backdrop close: the popup stays.
    document.body.appendChild(back);
    document.body.style.overflow = "hidden";
  }

  function showMini(version) {
    if (document.getElementById("fynxMiniUpdate")) return;
    addStyle(CSS);

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fynx-upd-mini";
    btn.id = "fynxMiniUpdate";
    btn.title = "A newer version of the site is ready. Click to load it.";
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v15M6 13l6 6 6-6"/></svg>';
    btn.appendChild(document.createTextNode("Update available"));
    btn.addEventListener("click", function () {
      write(SITE_KEY, version);
      window.location.reload();
    });
    document.body.appendChild(btn);
  }

  function check() {
    if (!window.fetch) return;
    fetch("version.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.version) return;
        var server = String(data.version);
        if (data.major && read(BIG_KEY) !== majorOf(server)) {
          showBig(data);
          return;
        }
        if (isNewer(server, PAGE_VERSION) && isNewer(server, read(SITE_KEY))) {
          showMini(server);
        }
      })
      .catch(function () {
        // No version file (for example a local copy). Nothing to show.
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", check);
  else check();
})();
