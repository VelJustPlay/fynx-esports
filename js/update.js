// FYNX Esports - site update button.
// The page reads version.json and shows one small Update button when a newer
// version of the site is live. The button stays until the member clicks it.
// There is no popup and no file download. A click loads the page again with the
// new files (?v=<version>).
// The site version workflow (.github/workflows/site-version.yml) changes
// PAGE_VERSION and the ?v= keys in the HTML pages on every deploy.
(function () {
  "use strict";

  // The site version of the files on this page. Do not edit it by hand.
  var PAGE_VERSION = "2.0.1";

  var BTN_ID = "fynxSiteUpdateBtn";
  var CHECK_EVERY_MS = 3 * 60 * 1000;
  var checking = false;

  function parts(v) {
    return String(v || "0").split(".").map(function (n) { return parseInt(n, 10) || 0; });
  }

  // True when version a is newer than version b. Example: 2.0.3 > 2.0.2.
  function isNewer(a, b) {
    var x = parts(a);
    var y = parts(b);
    var len = Math.max(x.length, y.length);
    for (var i = 0; i < len; i++) {
      var n = x[i] || 0;
      var m = y[i] || 0;
      if (n > m) return true;
      if (n < m) return false;
    }
    return false;
  }

  // Load the page again with the new version in the URL, so no browser cache
  // gives the old files. A new ?v= key is a new address for the same page.
  function reloadTo(version, btn) {
    btn.disabled = true;
    btn.classList.add("is-updating");
    var label = btn.querySelector(".site-update-label");
    if (label) label.textContent = "Updating...";
    try {
      var url = new URL(window.location.href);
      url.searchParams.set("v", version);
      window.location.replace(url.href);
    } catch (err) {
      window.location.reload();
    }
  }

  function showButton(version) {
    var btn = document.getElementById(BTN_ID);
    if (!btn) {
      btn = document.createElement("button");
      btn.id = BTN_ID;
      btn.type = "button";
      btn.className = "site-update-btn";
      btn.title = "A newer version of the site is ready. Click to load it.";
      btn.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v4h-4"/></svg>' +
        '<span class="site-update-label"></span>';
      btn.addEventListener("click", function () {
        if (btn.disabled) return;
        reloadTo(btn.getAttribute("data-version") || version, btn);
      });
      document.body.appendChild(btn);
    }
    if (btn.getAttribute("data-version") !== version) {
      btn.setAttribute("data-version", version);
      btn.disabled = false;
      btn.classList.remove("is-updating");
      var label = btn.querySelector(".site-update-label");
      if (label) label.textContent = "Update to v" + version;
      btn.setAttribute("aria-label", "Update the site to version " + version);
    }
  }

  function hideButton() {
    var btn = document.getElementById(BTN_ID);
    if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
  }

  function check() {
    if (checking) return;
    checking = true;
    fetch("version.json", { cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        checking = false;
        if (!data || !data.version) return;
        var server = String(data.version);
        if (isNewer(server, PAGE_VERSION)) showButton(server);
        else hideButton();
      })
      .catch(function () {
        checking = false;
      });
  }

  // On the Messages page the button sits above the message box. Tell the CSS
  // how tall the message box is, also when the text box grows.
  function trackMessageBox() {
    var form = document.getElementById("msgForm");
    if (!form) return;
    function setHeight() {
      document.documentElement.style.setProperty("--chat-form-h", form.offsetHeight + "px");
    }
    setHeight();
    if (window.ResizeObserver) new ResizeObserver(setHeight).observe(form);
    window.addEventListener("resize", setHeight);
  }

  function start() {
    trackMessageBox();
    check();
    window.setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) check();
    });
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
