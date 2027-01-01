// FYNX Esports - silent update check. No button and no popup.
// 1. Each page carries the version of the files it loaded (PAGE_VERSION).
// 2. version.json holds the version that is live now.
// 3. When a newer version is live, the page waits until the tab is hidden,
//    then loads again with the new version in the address (so no old cache).
// 4. If the member typed text in a field and did not send it, the page waits.
//    No text is lost.
(function () {
  "use strict";
  var PAGE_VERSION = "2.1.15";
  var pending = "";
  var dirty = [];
  var CHECK_MS = 3 * 60 * 1000;

  function parts(v) {
    return String(v || "").replace(/^v/i, "").split(".").map(function (n) {
      var num = parseInt(n, 10);
      return isNaN(num) ? 0 : num;
    });
  }

  // True only when the live version is newer than this page.
  function isNewer(live, mine) {
    var a = parts(live);
    var b = parts(mine);
    var len = Math.max(a.length, b.length);
    for (var i = 0; i < len; i++) {
      var d = (a[i] || 0) - (b[i] || 0);
      if (d !== 0) return d > 0;
    }
    return false;
  }

  // Text the member typed but did not send yet. Search boxes do not count.
  document.addEventListener("input", function (e) {
    var t = e.target;
    if (!t || !t.tagName) return;
    var tag = t.tagName.toUpperCase();
    if (tag !== "INPUT" && tag !== "TEXTAREA") return;
    if (tag === "INPUT" && (t.type === "search" || t.type === "hidden" || t.type === "file")) return;
    if (dirty.indexOf(t) === -1) dirty.push(t);
  }, true);

  // A sent form is not a draft any more.
  document.addEventListener("submit", function (e) {
    var form = e.target;
    dirty = dirty.filter(function (n) {
      return !(form && form.contains && form.contains(n));
    });
  }, true);

  function hasDraft() {
    dirty = dirty.filter(function (n) {
      return document.documentElement.contains(n) && String(n.value || "").trim() !== "";
    });
    return dirty.length > 0;
  }

  function reload() {
    var url;
    try {
      url = new URL(window.location.href);
      url.searchParams.set("v", pending);
    } catch (err) {
      return;
    }
    window.location.replace(url.toString());
  }

  // Load the new version only while the tab is hidden and no draft is waiting.
  function maybeReload() {
    if (!pending || !document.hidden) return;
    if (hasDraft()) return;
    reload();
  }

  function check() {
    if (typeof window.fetch !== "function") return;
    window.fetch("version.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        var live = data && typeof data.version === "string" ? data.version : "";
        if (!live || !isNewer(live, PAGE_VERSION)) return;
        pending = live;
        maybeReload();
      })
      .catch(function () {});
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) maybeReload();
    else check();
  });
  window.addEventListener("focus", check);
  window.addEventListener("online", check);
  maybeReload();
  check();
  window.setInterval(check, CHECK_MS);
})();
