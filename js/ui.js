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
    var dockLinks = Array.prototype.slice.call(document.querySelectorAll(".mobile-dock [data-dock]"));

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
      dockLinks.forEach(function (b) {
        var on = b.getAttribute("data-dock") === name;
        b.classList.toggle("is-active", on);
        if (on) b.setAttribute("aria-current", "true");
        else b.removeAttribute("aria-current");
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

  /* ---------- Legal pages: on-this-page menu ---------- */
  function initLegalToc() {
    var box = document.getElementById("legalTocBox");
    var toc = document.getElementById("legalToc");
    var card = document.querySelector(".legal-card");
    if (!box || !toc || !card) return;
    var heads = Array.prototype.slice.call(card.querySelectorAll("h2"));
    if (!heads.length) return;

    var used = {};
    var items = [];
    heads.forEach(function (h) {
      var id = h.id;
      if (!id) {
        id = (h.textContent || "section").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "section";
        var base = id;
        var n = 2;
        while (used[id] || document.getElementById(id)) { id = base + "-" + n; n++; }
        h.id = id;
      }
      used[id] = true;
      var a = document.createElement("a");
      a.href = "#" + id;
      a.textContent = h.textContent;
      toc.appendChild(a);
      items.push({ link: a, head: h });
    });
    box.classList.add("is-ready");

    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    items.forEach(function (item) {
      item.link.addEventListener("click", function (e) {
        e.preventDefault();
        try { history.replaceState(null, "", "#" + item.head.id); } catch (err) {}
        item.head.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      });
    });

    var ticking = false;
    function sync() {
      ticking = false;
      var line = 180;
      var active = items[0];
      for (var i = 0; i < items.length; i++) {
        if (items[i].head.getBoundingClientRect().top <= line) active = items[i];
      }
      items.forEach(function (item) {
        var on = item === active;
        item.link.classList.toggle("is-active", on);
        if (on) item.link.setAttribute("aria-current", "location");
        else item.link.removeAttribute("aria-current");
      });
    }
    function onScroll() {
      if (ticking) return;
      ticking = true;
      if (window.requestAnimationFrame) window.requestAnimationFrame(sync);
      else sync();
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    sync();

    // Deep link: show the right part when the page opens with a hash.
    if (location.hash) {
      var target = document.getElementById(location.hash.slice(1));
      if (target) setTimeout(function () { target.scrollIntoView(); }, 0);
    }
  }

  /* ---------- Sliding highlight for tabs, menu bars and chips ---------- */
  function initSliders() {
    if (!window.MutationObserver || !Element.prototype.matches) return;
    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    var GROUPS = [
      { kind: "nav", sel: ".nav-links", item: "a:not(.nav-logout)", active: ".active, [aria-current='page']", remember: true },
      { kind: "auth", sel: ".tabs", item: ".tab", active: ".active" },
      { kind: "lb", sel: ".lb-tabs", item: ".lb-tab", active: ".active, [aria-selected='true']" },
      { kind: "legal", sel: ".legal-tabs", item: "a", active: ".active, [aria-current='page']", remember: true },
      { kind: "club", sel: ".club-bar, .club-tabs", item: ".club-tab", active: ".active" },
      { kind: "filters", sel: ".ticket-filters", item: ".filter-chip", active: ".active" },
      { kind: "sections", sel: ".side-nav", item: ".side-link[data-section]", active: ".is-active" },
      { kind: "dock", sel: ".mobile-dock", item: ".dock-item", active: ".is-active, [aria-current]" },
      { kind: "toc", sel: ".legal-toc nav", item: "a", active: ".is-active" },
      { kind: "dm", sel: ".dm-list", item: ".dm-item", active: ".active" }
    ];

    var lastKey = {};
    var tracked = [];

    function itemsOf(container, cfg) {
      return Array.prototype.slice.call(container.querySelectorAll(cfg.item));
    }

    function keyOf(el) {
      if (!el) return "";
      return el.getAttribute("data-section") || el.getAttribute("data-dock") || el.getAttribute("data-filter") ||
        el.getAttribute("href") || el.id || (el.textContent || "").trim().toLowerCase();
    }

    function activeOf(items, cfg) {
      for (var i = 0; i < items.length; i++) {
        try { if (items[i].matches(cfg.active)) return items[i]; } catch (err) {}
      }
      return null;
    }

    function setPosition(state, item, animate) {
      var s = state.slider;
      var c = state.container;
      if (!c.isConnected) return false;
      var ir = item.getBoundingClientRect();
      var cr = c.getBoundingClientRect();
      if (ir.width < 1 || ir.height < 1 || cr.width < 1 || cr.height < 1) return false;
      var x = ir.left - cr.left - c.clientLeft + c.scrollLeft;
      var y = ir.top - cr.top - c.clientTop + c.scrollTop;
      if (animate && !reduce) {
        s.classList.remove("no-anim");
        void s.offsetWidth;
      } else {
        s.classList.add("no-anim");
      }
      s.style.width = ir.width.toFixed(2) + "px";
      s.style.height = ir.height.toFixed(2) + "px";
      s.style.transform = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0)";
      return true;
    }

    function place(state, item, animate) {
      var ok = setPosition(state, item, animate);
      state.slider.classList.toggle("is-on", ok);
      return ok;
    }

    function refresh(state, animate) {
      if (!state.container.isConnected) return;
      var items = itemsOf(state.container, state.cfg);
      items.forEach(function (el) {
        if (!el.classList.contains("fx-tab-item")) el.classList.add("fx-tab-item");
      });
      var active = activeOf(items, state.cfg);
      if (!active) {
        state.slider.classList.remove("is-on");
        return;
      }
      lastKey[state.cfg.kind] = keyOf(active);
      place(state, active, animate);
    }

    function enhance(container, cfg) {
      var items = itemsOf(container, cfg);
      if (!items.length) return;

      var slider = document.createElement("span");
      slider.className = "fx-slider no-anim";
      slider.setAttribute("aria-hidden", "true");
      container.insertBefore(slider, container.firstChild);
      container.classList.add("fx-slider-ready");

      var state = { container: container, cfg: cfg, slider: slider, lockSnapUntil: 0 };
      container.__fxSlider = state;
      items.forEach(function (el) { el.classList.add("fx-tab-item"); });

      // Start from the old tab after a page change, or after a redraw of the same bar.
      var prevKey = lastKey[cfg.kind] || null;
      if (cfg.remember) {
        try {
          var saved = sessionStorage.getItem("fynxTabPrev:" + cfg.kind);
          if (saved) {
            prevKey = saved;
            sessionStorage.removeItem("fynxTabPrev:" + cfg.kind);
          }
        } catch (err) {}
      }
      var active = activeOf(items, cfg);
      if (active) lastKey[cfg.kind] = keyOf(active);

      var prevEl = null;
      if (prevKey) {
        for (var i = 0; i < items.length; i++) {
          if (keyOf(items[i]) === prevKey) { prevEl = items[i]; break; }
        }
      }

      if (active && prevEl && prevEl !== active && place(state, prevEl, false)) {
        state.lockSnapUntil = Date.now() + 520;
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { refresh(state, true); });
        });
      } else {
        refresh(state, false);
      }

      // Remember the active link before a page change, so the bar can slide over.
      if (cfg.remember) {
        container.addEventListener("click", function (e) {
          var a = e.target.closest ? e.target.closest("a[href]") : null;
          if (!a || !container.contains(a) || a.classList.contains("nav-logout")) return;
          var cur = activeOf(itemsOf(container, cfg), cfg);
          if (!cur || cur === a) return;
          try { sessionStorage.setItem("fynxTabPrev:" + cfg.kind, keyOf(cur)); } catch (err) {}
        });
      }

      var scheduled = false;
      function queue(animate) {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(function () {
          scheduled = false;
          refresh(state, animate !== false);
        });
      }

      var mo = new MutationObserver(function () {
        if (Date.now() < state.lockSnapUntil) return;
        queue(true);
      });
      mo.observe(container, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "aria-current", "aria-selected", "aria-pressed"]
      });
      state.mo = mo;

      if (window.ResizeObserver) {
        var ro = new ResizeObserver(function () {
          if (Date.now() < state.lockSnapUntil) return;
          queue(false);
        });
        ro.observe(container);
        state.ro = ro;
      }

      tracked.push(state);
    }

    function scan() {
      tracked = tracked.filter(function (state) {
        if (state.container.isConnected) return true;
        if (state.mo) state.mo.disconnect();
        if (state.ro) state.ro.disconnect();
        return false;
      });
      GROUPS.forEach(function (cfg) {
        var list = document.querySelectorAll(cfg.sel);
        for (var i = 0; i < list.length; i++) {
          var c = list[i];
          var old = c.__fxSlider;
          if (old) {
            if (old.slider && old.slider.isConnected) continue;
            // A redraw cleared the old bar (for example the DM list), so build it again.
            if (old.mo) old.mo.disconnect();
            if (old.ro) old.ro.disconnect();
            delete c.__fxSlider;
            tracked = tracked.filter(function (state) { return state !== old; });
          }
          if (!c.querySelector(cfg.item)) continue;
          enhance(c, cfg);
        }
      });
    }

    function snapAll() {
      var now = Date.now();
      tracked.forEach(function (state) {
        if (now < state.lockSnapUntil) return;
        refresh(state, false);
      });
    }

    scan();

    var scanRaf = 0;
    new MutationObserver(function () {
      if (scanRaf) return;
      scanRaf = requestAnimationFrame(function () {
        scanRaf = 0;
        scan();
      });
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "aria-current", "aria-selected", "aria-pressed"]
    });

    window.addEventListener("resize", function () {
      setTimeout(snapAll, 80);
    });
    window.addEventListener("load", function () {
      setTimeout(snapAll, 450);
    });
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(function () {
        setTimeout(snapAll, 40);
      });
    }
  }

  // Horizontal bars scroll with mouse click + drag, with the normal click kept.
  function initDragScroll() {
    var SEL = ".side-nav, .legal-toc nav";
    var drag = null;
    var suppressClick = false;
    var skipClickTimer = 0;

    function refresh() {
      var bars = document.querySelectorAll(SEL);
      for (var i = 0; i < bars.length; i++) {
        var bar = bars[i];
        var canDrag = bar.scrollWidth > bar.clientWidth + 2;
        bar.classList.toggle("fx-drag-scroll", canDrag);
      }
    }

    function onMove(e) {
      if (!drag) return;
      var dx = e.clientX - drag.startX;
      if (!drag.moved) {
        if (Math.abs(dx) < 5) return;
        drag.moved = true;
        suppressClick = true;
        drag.bar.classList.add("fx-dragging");
        document.body.classList.add("fx-drag-active");
        try { drag.bar.setPointerCapture(drag.pointerId); } catch (err) {}
      }
      e.preventDefault();
      drag.bar.scrollLeft = drag.startLeft - dx;
    }

    function onUp() {
      if (!drag) return;
      var moved = drag.moved;
      var bar = drag.bar;
      try { bar.releasePointerCapture(drag.pointerId); } catch (err) {}
      bar.classList.remove("fx-dragging");
      document.body.classList.remove("fx-drag-active");
      drag = null;
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      if (moved) {
        // Swallow the click that follows a real drag, but not the next normal click.
        clearTimeout(skipClickTimer);
        skipClickTimer = setTimeout(function () { suppressClick = false; }, 90);
      } else {
        suppressClick = false;
      }
    }

    document.addEventListener("pointerdown", function (e) {
      if (e.pointerType && e.pointerType !== "mouse") return;
      if (e.button !== 0) return;
      var bar = e.target.closest ? e.target.closest(SEL) : null;
      if (!bar || bar.scrollWidth <= bar.clientWidth + 2) return;
      // A click on the native scrollbar must stay a native scrollbar drag.
      var r = bar.getBoundingClientRect();
      if (e.clientY > r.top + bar.clientHeight) return;
      if (e.target.closest("input, textarea, select")) return;
      drag = {
        bar: bar,
        pointerId: e.pointerId,
        startX: e.clientX,
        startLeft: bar.scrollLeft,
        moved: false
      };
      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", onUp, true);
      window.addEventListener("pointercancel", onUp, true);
    }, true);

    document.addEventListener("click", function (e) {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    }, true);

    document.addEventListener("dragstart", function (e) {
      if (drag && drag.moved) e.preventDefault();
    }, true);

    var refreshRaf = 0;
    function queueRefresh() {
      if (refreshRaf) return;
      refreshRaf = requestAnimationFrame(function () {
        refreshRaf = 0;
        refresh();
      });
    }

    refresh();
    new MutationObserver(queueRefresh).observe(document.body, {
      childList: true,
      subtree: true
    });
    window.addEventListener("resize", function () { setTimeout(refresh, 80); });
    window.addEventListener("load", function () { setTimeout(refresh, 450); });
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(function () { setTimeout(refresh, 40); });
    }
  }

  initMenu();
  initSections();
  initTicketForm();
  initConfigNotice();
  initMemberCount();
  initLegalToc();
  initSliders();
  initDragScroll();
})();

// Small visual touches loaded next to this file.
// They have no account data, no network calls and no saved files.
(function () {
  try {
    var s = document.currentScript || document.querySelector('script[src*="ui.js"]');
    if (!s || !s.src) return;
    ["fx.js", "cursor.js"].forEach(function (name) {
      var src = s.src.replace(/\/ui\.js(\?.*)?$/, "/" + name + "$1");
      if (src === s.src) return;
      if (document.querySelector('script[src*="' + name + '"]')) return;
      var el = document.createElement("script");
      el.src = src;
      el.async = true;
      (document.head || document.documentElement).appendChild(el);
    });
  } catch (err) {}
})();
