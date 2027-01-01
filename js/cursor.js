// Liquid glass mouse cursor. Loaded by js/ui.js on every page.
// Off on touch screens and when the system asks for less motion. No account data.
(function () {
  "use strict";
  if (window.__fynxGlassCursor) return;
  window.__fynxGlassCursor = true;
  try {
    if (!window.matchMedia || !window.matchMedia("(pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  } catch (err) {
    return;
  }

  var root = document.documentElement;
  var HOVER = "a, button, label, summary, [role='button'], select, .quick-tile, .side-link, .filter-chip, .theme-option, .frame-option, .lb-tab, .dock-item";
  var TEXT = "input[type='text'], input[type='email'], input[type='password'], input[type='search'], input[type='number'], input[type='url'], input[type='tel'], input[type='date'], input[type='datetime-local'], textarea, [contenteditable='true']";
  var orb = null;
  var glass = null;
  var x = 0;
  var y = 0;
  var tx = 0;
  var ty = 0;
  var sx = 1;
  var sy = 1;
  var rot = 0;
  var last = 0;
  var raf = 0;
  var running = false;
  var visible = false;

  function mount() {
    orb = document.createElement("div");
    orb.className = "fx-cursor";
    orb.setAttribute("aria-hidden", "true");
    orb.innerHTML = '<span class="fx-cursor-glass"></span>';
    (document.body || root).appendChild(orb);
    glass = orb.firstChild;
  }

  function show(on) {
    // Hide the native cursor only while the glass orb is visible.
    root.classList.toggle("fx-cursor-on", !!on);
    if (on === visible) return;
    visible = on;
    orb.classList.toggle("is-visible", on);
  }

  function start() {
    if (running) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    var k = 1 - Math.exp(-22 * dt);
    var px = x;
    var py = y;
    x += (tx - x) * k;
    y += (ty - y) * k;
    var vx = (x - px) / dt;
    var vy = (y - py) / dt;
    var speed = Math.sqrt(vx * vx + vy * vy);
    // Stretch along the move direction, so the glass looks liquid.
    var stretch = Math.min(0.42, speed / 2600);
    var targetSx = 1 + stretch;
    var targetSy = 1 - stretch * 0.55;
    var targetRot = speed > 40 ? (Math.atan2(vy, vx) * 180) / Math.PI : rot;
    var s = 1 - Math.exp(-16 * dt);
    var delta = ((targetRot - rot + 540) % 360) - 180;
    sx += (targetSx - sx) * s;
    sy += (targetSy - sy) * s;
    rot += delta * s;
    orb.style.transform = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0)";
    glass.style.setProperty("--sx", sx.toFixed(3));
    glass.style.setProperty("--sy", sy.toFixed(3));
    glass.style.setProperty("--rot", rot.toFixed(1) + "deg");
    if (Math.abs(tx - x) < 0.08 && Math.abs(ty - y) < 0.08 && Math.abs(sx - targetSx) < 0.01 && Math.abs(sy - targetSy) < 0.01) {
      x = tx;
      y = ty;
      sx = targetSx;
      sy = targetSy;
      rot = targetRot;
      orb.style.transform = "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0)";
      running = false;
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  function isMouse(e) {
    return !e.pointerType || e.pointerType === "mouse" || e.pointerType === "pen";
  }

  function bind() {
    mount();
    document.addEventListener("pointermove", function (e) {
      if (!isMouse(e)) return;
      tx = e.clientX;
      ty = e.clientY;
      if (!visible) {
        x = tx;
        y = ty;
        show(true);
      }
      var t = e.target;
      var text = !!(t && t.closest && t.closest(TEXT));
      var hover = !!(t && t.closest && t.closest(HOVER));
      orb.classList.toggle("is-text", text);
      orb.classList.toggle("is-hover", hover && !text);
      start();
    }, { passive: true });
    document.addEventListener("pointerdown", function (e) {
      if (isMouse(e) && orb) orb.classList.add("is-down");
    }, true);
    document.addEventListener("pointerup", function () {
      if (orb) orb.classList.remove("is-down");
    }, true);
    document.addEventListener("pointercancel", function () {
      if (orb) orb.classList.remove("is-down");
    }, true);
    root.addEventListener("mouseleave", function () { show(false); });
    root.addEventListener("mouseenter", function () { show(true); });
    window.addEventListener("blur", function () {
      if (!orb) return;
      show(false);
      orb.classList.remove("is-down");
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
