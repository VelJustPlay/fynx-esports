// FYNX Esports - page layout helpers. No account data here.
// 1. Main menu button on phones.
// 2. Dashboard sections: show one part at a time, keep deep links (#tickets).
//    On phones the other screens hide the account card and news (see style.css).
// 3. Ticket form on phones: the New ticket button opens and closes the form.
// 4. When sign-in is not set up, hide the empty dashboard section menu.
// 5. Member count for Owner and Admin: read the count that the account script
//    writes and show it in the Members title and the Members menu item.
(function () {
  "use strict";

  /* ---------- Main menu on phones ---------- */
  function initMenu() {
    var btn = document.getElementById("navToggle");
    var nav = document.getElementById("navLinks");
    if (!btn || !nav) return;

    function setOpen(open) {
      nav.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    }

    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      setOpen(!nav.classList.contains("open"));
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("click", function (e) {
      if (nav.classList.contains("open") && e.target.closest && !e.target.closest(".nav")) setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setOpen(false);
    });
  }

  /* ---------- Dashboard sections ---------- */
  function initSections() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".side-link[data-section]"));
    var sections = Array.prototype.slice.call(document.querySelectorAll(".dash-sec[data-sec]"));
    if (!links.length || !sections.length) return;

    var names = links.map(function (b) { return b.getAttribute("data-section"); });
    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    // Keep the active section chip in view in the phone chip bar.
    function centerChip(btn) {
      var bar = btn.closest ? btn.closest(".side-nav") : null;
      if (!bar || bar.scrollWidth <= bar.clientWidth) return;
      var br = bar.getBoundingClientRect();
      var r = btn.getBoundingClientRect();
      var left = bar.scrollLeft + (r.left - br.left) - (bar.clientWidth - r.width) / 2;
      bar.scrollLeft = Math.max(0, left);
    }

    function show(name, scroll) {
      if (names.indexOf(name) === -1) name = "overview";
      var activeBtn = null;
      links.forEach(function (b) {
        var on = b.getAttribute("data-section") === name;
        b.classList.toggle("is-active", on);
        if (on) {
          b.setAttribute("aria-current", "true");
          activeBtn = b;
        } else {
          b.removeAttribute("aria-current");
        }
      });
      sections.forEach(function (s) {
        s.classList.toggle("is-off", s.getAttribute("data-sec") !== name);
      });
      var shell = document.querySelector(".dash-shell");
      if (shell) shell.setAttribute("data-sec", name);
      try {
        window.dispatchEvent(new CustomEvent("fynx:section", { detail: name }));
      } catch (err) {}
      if (activeBtn) centerChip(activeBtn);
      if (scroll) {
        var main = document.getElementById("dashMain");
        if (main) main.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      }
    }

    function go(name) {
      show(name, true);
      try { history.replaceState(null, "", "#" + name); } catch (err) {}
    }

    links.forEach(function (b) {
      b.addEventListener("click", function () { go(b.getAttribute("data-section")); });
    });
    document.querySelectorAll("[data-goto]").forEach(function (b) {
      b.addEventListener("click", function () { go(b.getAttribute("data-goto")); });
    });

    window.addEventListener("hashchange", function () {
      show((location.hash || "").replace("#", ""), false);
    });

    // Deep links: for example dashboard.html#tickets or dashboard.html#members.
    var start = (location.hash || "").replace("#", "");
    if (start === "membersBody") start = "members";
    show(start || "overview", false);
  }

  /* ---------- Ticket form on phones ---------- */
  function initTicketForm() {
    var btn = document.getElementById("newTicketToggle");
    var panel = document.getElementById("newTicketPanel");
    if (!btn || !panel) return;
    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    btn.addEventListener("click", function () {
      var open = !panel.classList.contains("open");
      panel.classList.toggle("open", open);
      btn.setAttribute("aria-expanded", String(open));
      btn.textContent = open ? "Close form" : "New ticket";
      if (!open) return;
      setTimeout(function () {
        panel.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
        var first = panel.querySelector("input, select, textarea");
        if (first) first.focus({ preventScroll: true });
      }, 60);
    });
  }

  /* ---------- Sign-in not set up: hide the empty dashboard menu ---------- */
  function initConfigNotice() {
    var notice = document.getElementById("configNotice");
    var main = document.getElementById("dashMain");
    if (!notice || !main || !window.MutationObserver) return;
    function sync() {
      main.classList.toggle("config-error", !notice.classList.contains("hidden"));
    }
    new MutationObserver(sync).observe(notice, { attributes: true, attributeFilter: ["class"] });
  }

  /* ---------- Member count for Owner and Admin ---------- */
  function initMemberCount() {
    var source = document.getElementById("membersCount");
    var roleBadge = document.getElementById("roleBadge");
    var label = document.getElementById("membersCountBadge");
    var nav = document.getElementById("membersNavCount");
    if (!source || !roleBadge || (!label && !nav)) return;

    function sync() {
      var role = (roleBadge.textContent || "").trim().toLowerCase();
      var canSee = role === "owner" || role === "admin";
      var match = /^\s*(\d+)/.exec(source.textContent || "");
      var total = match ? parseInt(match[1], 10) : -1;
      var show = canSee && total >= 0;
      if (label) {
        label.textContent = show ? total + (total === 1 ? " member" : " members") : "";
        label.classList.toggle("hidden", !show);
      }
      if (nav) {
        nav.textContent = show ? String(total) : "";
        nav.classList.toggle("hidden", !show);
      }
    }

    if (window.MutationObserver) {
      var watcher = new MutationObserver(sync);
      watcher.observe(source, { childList: true, characterData: true, subtree: true });
      watcher.observe(roleBadge, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    }
    sync();
  }

  initMenu();
  initSections();
  initTicketForm();
  initConfigNotice();
  initMemberCount();
})();

// Small visual touches loaded next to this file.
// They have no account data, no network calls and no saved files.
(function () {
  try {
    var s = document.currentScript || document.querySelector('script[src*="ui.js"]');
    if (!s || !s.src) return;
    var src = s.src.replace(/\/ui\.js(\?.*)?$/, "/fx.js$1");
    if (src === s.src) return;
    if (document.querySelector('script[src*="fx.js"]')) return;
    var el = document.createElement("script");
    el.src = src;
    el.async = true;
    (document.head || document.documentElement).appendChild(el);
  } catch (err) {}
})();
