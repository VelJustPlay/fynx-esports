// FYNX visual touches.
// Small effects with no account data, no network calls and no saved files.
// Loaded by js/ui.js on every page. Nothing here touches Firestore.
(function () {
  "use strict";
  if (window.__fynxFx) return;
  window.__fynxFx = true;

  var reduce = false;
  try {
    reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (err) {}

  /* ---------- Styles (one style tag, hidden from the page layout) ---------- */
  var css = [
    "#eggLayer { position: fixed; inset: 0; pointer-events: none; z-index: 2147483000; overflow: hidden; }",
    ".egg-piece { position: fixed; pointer-events: none; user-select: none; line-height: 1; will-change: transform, opacity; }",

    /* Soft aurora bands across the screen. */
    ".egg-aurora { position: fixed; inset: -20%; z-index: 2147482900; pointer-events: none; mix-blend-mode: screen; opacity: 0; animation: eggAurora 3.4s ease both; background: radial-gradient(38% 48% at 20% 35%, var(--a, #8b5cf6) 0%, transparent 70%), radial-gradient(42% 52% at 78% 30%, var(--b, #22d3ee) 0%, transparent 70%), radial-gradient(46% 48% at 50% 82%, var(--c, #f472b6) 0%, transparent 72%); filter: blur(42px) saturate(1.25); }",
    "@keyframes eggAurora { 0% { opacity: 0; transform: translate3d(-5%, 3%, 0) scale(1.05) rotate(-2deg); } 22% { opacity: .55; } 55% { opacity: .42; transform: translate3d(4%, -2%, 0) scale(1.12) rotate(2deg); } 100% { opacity: 0; transform: translate3d(-2%, -4%, 0) scale(1.06) rotate(0deg); } }",

    /* Firework sparkles that burst from a point. */
    "@keyframes eggBurst { 0% { transform: translate(-50%, -50%) scale(.35); opacity: 0; } 12% { opacity: 1; } 100% { transform: translate(calc(-50% + var(--dx, 0px)), calc(-50% + var(--dy, 0px))) scale(var(--sc, 1.15)) rotate(var(--rot, 90deg)); opacity: 0; } }",
    ".egg-burst { animation: eggBurst var(--dur, .82s) cubic-bezier(.16,.72,.28,1) both; text-shadow: 0 0 12px currentColor, 0 0 26px rgba(255,255,255,.25); }",

    /* Confetti: small glowing paper slips that flutter down. */
    ".egg-confetti { position: fixed; top: -24px; width: 7px; height: 12px; border-radius: 2px; pointer-events: none; opacity: 0; will-change: transform, opacity; animation: eggConfetti var(--dur, 2.6s) cubic-bezier(.25,.6,.4,1) both; box-shadow: 0 0 8px currentColor; }",
    "@keyframes eggConfetti { 0% { transform: translate3d(0, -4vh, 0) rotate3d(1, 1, .4, 0deg) scale(.8); opacity: 0; } 10% { opacity: 1; } 55% { transform: translate3d(calc(var(--drift, 0px) * .55), 46vh, 0) rotate3d(1, 1, .4, 420deg) scale(1); opacity: 1; } 100% { transform: translate3d(var(--drift, 0px), 110vh, 0) rotate3d(1, .4, 1, calc(var(--spin, 720deg) + 360deg)) scale(.92); opacity: 0; } }",

    /* Falling glyphs and rising embers. */
    "@keyframes eggFall { 0% { transform: translate3d(0, -10vh, 0) rotate(0deg); opacity: 0; } 10% { opacity: var(--op, .95); } 88% { opacity: var(--op, .95); } 100% { transform: translate3d(var(--x1, 0px), 110vh, 0) rotate(var(--rot, 180deg)); opacity: 0; } }",
    "@keyframes eggRise { 0% { transform: translate3d(0, 4vh, 0) scale(.55) rotate(0deg); opacity: 0; } 14% { opacity: var(--op, .95); } 100% { transform: translate3d(var(--x1, 0px), -112vh, 0) scale(1.05) rotate(var(--rot, 24deg)); opacity: 0; } }",
    ".egg-fall { top: 0; animation: eggFall linear both; text-shadow: 0 0 12px currentColor; }",
    ".egg-rise { bottom: 0; animation: eggRise linear both; text-shadow: 0 0 14px currentColor; }",

    /* Soft snow and embers look cleaner with round dots. */
    ".egg-dot { width: 5px; height: 5px; border-radius: 50%; background: currentColor; box-shadow: 0 0 10px 2px currentColor; }",

    /* Glass toast. */
    ".egg-toast { position: fixed; left: 50%; bottom: 28px; z-index: 2147483002; pointer-events: none; display: inline-flex; align-items: center; gap: 9px; max-width: min(86vw, 420px); padding: 10px 16px 10px 13px; border-radius: 999px; color: #f7f5ff; font-size: .82rem; font-weight: 600; letter-spacing: .01em; white-space: nowrap; transform: translate(-50%, 12px); opacity: 0; background: linear-gradient(180deg, rgba(34,32,52,.86), rgba(14,13,22,.92)); border: 1px solid rgba(255,255,255,.14); box-shadow: 0 14px 38px rgba(0,0,0,.5), 0 0 0 1px rgba(167,139,250,.14) inset, 0 1px 0 rgba(255,255,255,.12) inset; backdrop-filter: blur(14px) saturate(1.3); -webkit-backdrop-filter: blur(14px) saturate(1.3); animation: eggToast 2.7s cubic-bezier(.2,.8,.2,1) both; }",
    ".egg-toast::before { content: ''; flex: none; width: 7px; height: 7px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff, #c4b5fd 45%, #7c3aed); box-shadow: 0 0 12px 2px rgba(167,139,250,.75); }",
    "@keyframes eggToast { 0% { opacity: 0; transform: translate(-50%, 14px) scale(.94); } 11%, 86% { opacity: 1; transform: translate(-50%, 0) scale(1); } 100% { opacity: 0; transform: translate(-50%, -8px) scale(.98); } }",

    /* Floating message with gradient text and a hairline. */
    ".egg-ghost { position: fixed; left: 50%; top: 40%; z-index: 2147483000; pointer-events: none; text-align: center; width: min(92vw, 720px); padding: 0 12px; font-weight: 800; letter-spacing: .06em; font-size: clamp(1.55rem, 6.2vw, 3.2rem); line-height: 1.05; background: linear-gradient(100deg, #ffffff 0%, #d8ccff 35%, #a5f3fc 65%, #ffffff 100%); background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 22px rgba(139,92,246,.5)) drop-shadow(0 2px 10px rgba(0,0,0,.55)); animation: eggGhost 2.5s cubic-bezier(.2,.8,.2,1) both, eggShine 2.2s ease both; }",
    ".egg-ghost small { display: block; margin-top: 10px; font-size: max(.72rem, 13px); font-weight: 600; letter-spacing: .04em; color: rgba(245,243,255,.82); -webkit-text-fill-color: rgba(245,243,255,.82); text-shadow: 0 1px 8px rgba(0,0,0,.6); }",
    ".egg-ghost::after { content: ''; display: block; width: 64px; height: 1px; margin: 14px auto 0; background: linear-gradient(90deg, transparent, rgba(196,181,253,.9), transparent); box-shadow: 0 0 12px rgba(196,181,253,.8); }",
    "@keyframes eggGhost { 0% { opacity: 0; transform: translate(-50%, -42%) scale(.94); filter: blur(6px); } 16%, 74% { opacity: 1; transform: translate(-50%, -50%) scale(1); filter: blur(0); } 100% { opacity: 0; transform: translate(-50%, -57%) scale(1.03); filter: blur(3px); } }",
    "@keyframes eggShine { 0% { background-position: 0% 50%; } 100% { background-position: 100% 50%; } }",

    /* Light flash and vignette. */
    ".egg-flash { position: fixed; inset: 0; z-index: 2147482890; pointer-events: none; animation: eggFlash .7s ease both; }",
    "@keyframes eggFlash { 0% { opacity: .55; } 100% { opacity: 0; } }",
    ".egg-vignette { position: fixed; inset: 0; z-index: 2147482880; pointer-events: none; animation: eggVignette 3s ease both; background: radial-gradient(120% 90% at 50% 50%, transparent 42%, var(--v, rgba(3,2,12,.78)) 100%); }",
    "@keyframes eggVignette { 0%, 100% { opacity: 0; } 25%, 70% { opacity: 1; } }",

    /* Shooting star with a soft tail. */
    ".egg-comet { position: fixed; z-index: 2147482980; pointer-events: none; width: 190px; height: 2px; border-radius: 999px; background: linear-gradient(90deg, rgba(255,255,255,0), rgba(191,219,254,.55) 40%, #fff); box-shadow: 0 0 14px rgba(191,219,254,.8); opacity: 0; transform-origin: right center; animation: eggComet var(--dur, 1.25s) cubic-bezier(.2,.6,.3,1) both; }",
    ".egg-comet::after { content: ''; position: absolute; right: -3px; top: 50%; width: 7px; height: 7px; border-radius: 50%; transform: translateY(-50%); background: #fff; box-shadow: 0 0 16px 4px rgba(191,219,254,.95); }",
    "@keyframes eggComet { 0% { transform: translate3d(0, 0, 0) rotate(var(--ang, -28deg)) scaleX(.5); opacity: 0; } 14% { opacity: 1; } 100% { transform: translate3d(var(--tx, -128vw), var(--ty, 70vh), 0) rotate(var(--ang, -28deg)) scaleX(1); opacity: 0; } }",

    /* Twinkling stars. */
    ".egg-twinkle { position: fixed; z-index: 2147482970; pointer-events: none; color: #fde68a; text-shadow: 0 0 10px rgba(253,230,138,.85); animation: eggTwinkle var(--dur, 2.1s) ease-in-out both; }",
    "@keyframes eggTwinkle { 0%, 100% { opacity: 0; transform: scale(.3) rotate(0deg); } 50% { opacity: 1; transform: scale(1) rotate(110deg); } }",

    /* Double ripple rings. */
    ".egg-ripple { position: fixed; z-index: 2147482960; pointer-events: none; width: 12px; height: 12px; border-radius: 50%; border: 1.5px solid rgba(196,181,253,.9); box-shadow: 0 0 14px rgba(139,92,246,.55), 0 0 6px rgba(255,255,255,.4) inset; transform: translate(-50%, -50%); animation: eggRipple .95s cubic-bezier(.2,.7,.3,1) both; }",
    "@keyframes eggRipple { 0% { opacity: .95; transform: translate(-50%, -50%) scale(.2); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(17); } }",

    /* Matrix rain. */
    ".egg-matrix { position: fixed; inset: 0; z-index: 2147482950; pointer-events: none; overflow: hidden; background: radial-gradient(90% 80% at 50% 40%, rgba(2,10,6,.18), rgba(1,6,3,.72)); animation: eggMatrixFade 2.4s ease both; }",
    ".egg-matrix span { position: absolute; top: -24vh; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 14px; line-height: 1.2; color: #4ade80; text-shadow: 0 0 10px rgba(74,222,128,.65); writing-mode: vertical-rl; letter-spacing: 4px; mask-image: linear-gradient(180deg, transparent, #000 18%, #000 70%, transparent); -webkit-mask-image: linear-gradient(180deg, transparent, #000 18%, #000 70%, transparent); animation: eggMatrix linear both; }",
    "@keyframes eggMatrix { 0% { transform: translateY(0); } 100% { transform: translateY(150vh); } }",
    "@keyframes eggMatrixFade { 0%, 100% { opacity: 0; } 14%, 80% { opacity: 1; } }",

    /* Element accents. */
    ".egg-glow { animation: eggGlow 1.5s ease 2; }",
    "@keyframes eggGlow { 0%, 100% { box-shadow: 0 0 0 0 rgba(251,191,36,0); } 50% { box-shadow: 0 0 26px 5px rgba(251,191,36,.55), 0 0 60px 10px rgba(167,139,250,.28); } }",
    ".egg-wobble { animation: eggWobble .56s ease 2; }",
    "@keyframes eggWobble { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-5deg) scale(1.025); } 75% { transform: rotate(5deg) scale(1.025); } }",
    ".egg-hue { animation: eggHue 2s linear; }",
    "@keyframes eggHue { from { filter: hue-rotate(0deg) saturate(1.1); } to { filter: hue-rotate(360deg) saturate(1.1); } }",
    ".egg-spin { animation: eggSpin 1.1s cubic-bezier(.2,.8,.2,1); }",
    "@keyframes eggSpin { from { transform: rotateY(0deg); } to { transform: rotateY(360deg); } }",
    ".egg-float { animation: eggFloat 1.8s ease-in-out 2; }",
    "@keyframes eggFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }",

    /* Glossy sheen sweeping over an element. */
    ".egg-sheen { position: relative; overflow: hidden; }",
    ".egg-sheen::after { content: ''; position: absolute; inset: -20% -60%; pointer-events: none; background: linear-gradient(105deg, transparent 38%, rgba(255,255,255,.55) 50%, transparent 62%); transform: translateX(-70%); animation: eggSheen 1.15s ease both; }",
    "@keyframes eggSheen { 0% { transform: translateX(-70%); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateX(70%); opacity: 0; } }",

    /* Small fading sparkle (used for cursor trails). */
    ".egg-fade { animation: eggFade .85s ease-out both; }",
    "@keyframes eggFade { 0% { opacity: 1; transform: scale(1) rotate(0deg); } 100% { opacity: 0; transform: scale(.35) rotate(90deg) translateY(-10px); } }",

    "@media (prefers-reduced-motion: reduce) { .egg-toast { animation: none !important; opacity: 1 !important; transform: translate(-50%, 0) !important; } .egg-ghost { animation: none !important; opacity: 1 !important; transform: translate(-50%, -50%) !important; filter: none !important; } .egg-piece, .egg-comet, .egg-twinkle, .egg-ripple, .egg-matrix span, .egg-matrix, .egg-flash, .egg-aurora, .egg-vignette, .egg-confetti { animation: none !important; opacity: 0 !important; } }"
  ].join("\n");

  function addStyles() {
    if (document.getElementById("eggStyles")) return;
    var st = document.createElement("style");
    st.id = "eggStyles";
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------- Effects ---------- */
  var layer = null;
  function getLayer() {
    if (!layer || !layer.isConnected) {
      layer = document.createElement("div");
      layer.id = "eggLayer";
      layer.setAttribute("aria-hidden", "true");
      (document.body || document.documentElement).appendChild(layer);
    }
    return layer;
  }

  function piece(text, cls, style, life) {
    var s = document.createElement("span");
    s.className = "egg-piece " + cls;
    s.textContent = text;
    if (style) s.setAttribute("style", style);
    getLayer().appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, life);
    return s;
  }

  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function body() { return document.body || document.documentElement; }

  var FX = {
    toast: function (text) {
      var old = document.querySelectorAll(".egg-toast");
      for (var i = 0; i < old.length; i++) old[i].remove();
      var t = document.createElement("div");
      t.className = "egg-toast";
      t.textContent = text;
      body().appendChild(t);
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2750);
    },

    ghost: function (text, sub) {
      var old = document.querySelectorAll(".egg-ghost");
      for (var i = 0; i < old.length; i++) old[i].remove();
      var g = document.createElement("div");
      g.className = "egg-ghost";
      g.appendChild(document.createTextNode(text));
      if (sub) {
        var sm = document.createElement("small");
        sm.textContent = sub;
        g.appendChild(sm);
      }
      body().appendChild(g);
      setTimeout(function () { if (g.parentNode) g.parentNode.removeChild(g); }, 2550);
    },

    burst: function (x, y, chars, count, color) {
      if (reduce) { FX.toast(String(chars[0] || "pop")); return; }
      if (typeof x !== "number") x = window.innerWidth / 2;
      if (typeof y !== "number") y = window.innerHeight * 0.38;
      var colors = Array.isArray(color) ? color : (color ? [color] : ["#fde68a", "#c4b5fd", "#fff", "#f9a8d4", "#93c5fd", "#86efac"]);
      for (var i = 0; i < count; i++) {
        var a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
        var d = 52 + Math.random() * 110;
        var size = 11 + ((Math.random() * 11) | 0);
        piece(
          chars[i % chars.length],
          "egg-burst",
          "left:" + x + "px;top:" + y + "px;--dx:" + (Math.cos(a) * d).toFixed(1) + "px;--dy:" + (Math.sin(a) * d).toFixed(1) + "px;--rot:" + (((Math.random() * 360) | 0) - 180) + "deg;--sc:" + (0.9 + Math.random() * 0.45).toFixed(2) + ";--dur:" + (0.7 + Math.random() * 0.3).toFixed(2) + "s;font-size:" + size + "px;color:" + pick(colors) + ";",
          1150
        );
      }
    },

    centerBurst: function (chars, count, color) {
      FX.burst(window.innerWidth / 2, window.innerHeight * 0.36, chars, count, color);
    },

    fireworks: function (n, chars, colors) {
      if (reduce) { FX.toast("✦"); return; }
      var total = n || 3;
      for (var k = 0; k < total; k++) {
        (function (k) {
          setTimeout(function () {
            FX.burst(
              window.innerWidth * (0.2 + Math.random() * 0.6),
              window.innerHeight * (0.18 + Math.random() * 0.34),
              chars || ["✦", "✧", "·", "×"],
              16 + ((Math.random() * 8) | 0),
              colors
            );
          }, k * 340 + Math.random() * 160);
        })(k);
      }
    },

    rain: function (chars, count, opts) {
      opts = opts || {};
      if (reduce) { FX.toast(String(chars[0] || "✦")); return; }
      var dur = opts.dur || 2800;
      var spread = opts.spread || 800;
      var colors = opts.colors || ["#fde68a", "#c4b5fd", "#fff", "#f9a8d4", "#93c5fd", "#86efac"];
      for (var i = 0; i < count; i++) {
        var size = (opts.min || 13) + Math.random() * ((opts.max || 24) - (opts.min || 13));
        var delay = Math.random() * spread;
        var life = dur + delay + 250;
        piece(
          chars[i % chars.length],
          "egg-fall",
          "left:" + (Math.random() * 98) + "vw;--x1:" + ((Math.random() * 16) - 8).toFixed(1) + "vw;--rot:" + (((Math.random() * 540) | 0) - 270) + "deg;--op:" + (0.55 + Math.random() * 0.45).toFixed(2) + ";font-size:" + size.toFixed(0) + "px;color:" + pick(colors) + ";animation-duration:" + (dur + Math.random() * 700).toFixed(0) + "ms;animation-delay:" + delay.toFixed(0) + "ms;",
          life
        );
      }
    },

    snow: function (count) {
      if (reduce) { FX.toast("❄"); return; }
      var n = count || 26;
      for (var i = 0; i < n; i++) {
        var size = 3 + Math.random() * 4;
        var delay = Math.random() * 1400;
        var dur = 3600 + Math.random() * 1800;
        piece(
          "",
          "egg-fall egg-dot",
          "left:" + (Math.random() * 100) + "vw;width:" + size.toFixed(1) + "px;height:" + size.toFixed(1) + "px;--x1:" + ((Math.random() * 18) - 9).toFixed(1) + "vw;--op:" + (0.5 + Math.random() * 0.45).toFixed(2) + ";color:" + pick(["#e0f2fe", "#ffffff", "#bae6fd"]) + ";animation-duration:" + dur.toFixed(0) + "ms;animation-delay:" + delay.toFixed(0) + "ms;",
          dur + delay + 250
        );
      }
    },

    rise: function (chars, count, opts) {
      opts = opts || {};
      if (reduce) { FX.toast(String(chars[0] || "✦")); return; }
      var dur = opts.dur || 2600;
      var color = opts.color || pick(["#fde68a", "#c4b5fd", "#f9a8d4", "#fff", "#fca5a5"]);
      for (var i = 0; i < count; i++) {
        var size = (opts.min || 14) + Math.random() * ((opts.max || 26) - (opts.min || 14));
        var delay = Math.random() * 750;
        var life = dur + delay + 250;
        piece(
          chars[i % chars.length],
          "egg-rise",
          "left:" + (Math.random() * 94) + "vw;--x1:" + ((Math.random() * 14) - 7).toFixed(1) + "vw;--rot:" + (((Math.random() * 70) | 0) - 35) + "deg;--op:" + (0.55 + Math.random() * 0.45).toFixed(2) + ";font-size:" + size.toFixed(0) + "px;color:" + pick(opts.colors || [color, "#fff", "#fde68a"]) + ";animation-duration:" + (dur + Math.random() * 700).toFixed(0) + "ms;animation-delay:" + delay.toFixed(0) + "ms;",
          life + delay
        );
      }
    },

    embers: function (count) {
      if (reduce) { FX.toast("✦"); return; }
      var n = count || 20;
      for (var i = 0; i < n; i++) {
        var size = 3 + Math.random() * 4;
        var delay = Math.random() * 900;
        var dur = 2300 + Math.random() * 1400;
        piece(
          "",
          "egg-rise egg-dot",
          "left:" + (Math.random() * 100) + "vw;width:" + size.toFixed(1) + "px;height:" + size.toFixed(1) + "px;--x1:" + ((Math.random() * 10) - 5).toFixed(1) + "vw;--op:" + (0.55 + Math.random() * 0.45).toFixed(2) + ";color:" + pick(["#fb923c", "#fbbf24", "#f87171"]) + ";animation-duration:" + dur.toFixed(0) + "ms;animation-delay:" + delay.toFixed(0) + "ms;",
          dur + delay + 250
        );
      }
    },

    confetti: function (count, colors) {
      if (reduce) { FX.toast("✦"); return; }
      var n = count || 30;
      var cols = colors || ["#a78bfa", "#f472b6", "#fbbf24", "#34d399", "#60a5fa", "#ffffff"];
      var host = getLayer();
      for (var i = 0; i < n; i++) {
        var c = document.createElement("i");
        c.className = "egg-confetti";
        var dur = 2.3 + Math.random() * 1.3;
        var delay = Math.random() * 450;
        c.style.cssText = "left:" + (Math.random() * 100) + "vw;background:" + pick(cols) + ";color:" + pick(cols) + ";--drift:" + ((Math.random() * 180) - 90).toFixed(0) + "px;--spin:" + ((Math.random() * 540) | 0) + "deg;--dur:" + dur.toFixed(2) + "s;animation-delay:" + delay.toFixed(0) + "ms;" + (Math.random() < 0.3 ? "width:5px;height:5px;border-radius:50%;" : "");
        host.appendChild(c);
        (function (node) { setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, (dur + delay / 1000 + 0.4) * 1000); })(c);
      }
    },

    aurora: function (colors) {
      if (reduce) { FX.toast("✦"); return; }
      var a = document.createElement("div");
      a.className = "egg-aurora";
      var c = colors || ["#8b5cf6", "#22d3ee", "#f472b6"];
      a.style.setProperty("--a", c[0] || "#8b5cf6");
      a.style.setProperty("--b", c[1] || "#22d3ee");
      a.style.setProperty("--c", c[2] || "#f472b6");
      body().appendChild(a);
      setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); }, 3600);
    },

    flash: function (color) {
      if (reduce) return;
      var f = document.createElement("div");
      f.className = "egg-flash";
      f.style.background = color || "rgba(196,181,253,.32)";
      body().appendChild(f);
      setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 760);
    },

    vignette: function (color, ms) {
      if (reduce) return;
      var v = document.createElement("div");
      v.className = "egg-vignette";
      if (color) v.style.setProperty("--v", color);
      body().appendChild(v);
      setTimeout(function () { if (v.parentNode) v.parentNode.removeChild(v); }, ms || 3100);
    },

    comet: function (delay) {
      if (reduce) { FX.toast("✦"); return; }
      var c = document.createElement("div");
      c.className = "egg-comet";
      var top = 4 + Math.random() * 30;
      var right = -20 - Math.random() * 40;
      c.style.top = top + "vh";
      c.style.right = right + "vw";
      c.style.setProperty("--ang", (-24 - Math.random() * 14).toFixed(1) + "deg");
      c.style.setProperty("--tx", (-70 - Math.random() * 45).toFixed(0) + "vw");
      c.style.setProperty("--ty", (34 + Math.random() * 30).toFixed(0) + "vh");
      c.style.setProperty("--dur", (1.0 + Math.random() * 0.45).toFixed(2) + "s");
      if (delay) c.style.animationDelay = delay + "ms";
      body().appendChild(c);
      setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, (delay || 0) + 1700);
    },

    shootingStars: function (n) {
      if (reduce) { FX.toast("✦"); return; }
      var total = n || 2;
      for (var i = 0; i < total; i++) FX.comet(i * 260 + Math.random() * 200);
    },

    starfield: function (count) {
      if (reduce) { FX.toast("✦"); return; }
      var n = count || 24;
      for (var i = 0; i < n; i++) {
        piece(
          pick(["✦", "✧", "·", "⋆"]),
          "egg-twinkle",
          "left:" + (Math.random() * 96) + "vw;top:" + (Math.random() * 92) + "vh;font-size:" + (8 + Math.random() * 13).toFixed(0) + "px;color:" + pick(["#fde68a", "#e0e7ff", "#bae6fd", "#fff"]) + ";--dur:" + (1.6 + Math.random() * 1.4).toFixed(2) + "s;animation-delay:" + (Math.random() * 1000).toFixed(0) + "ms;",
          3600
        );
      }
    },

    matrix: function () {
      if (reduce) { FX.toast("0 1 0 1"); return; }
      var box = document.createElement("div");
      box.className = "egg-matrix";
      var chars = "01FYNX01LIVE01";
      for (var col = 0; col < 18; col++) {
        var s = document.createElement("span");
        var txt = "";
        for (var j = 0; j < 24; j++) txt += chars.charAt((Math.random() * chars.length) | 0);
        s.textContent = txt;
        s.style.left = (col * 5.7 + Math.random() * 2) + "vw";
        s.style.animationDuration = (1.5 + Math.random() * 0.9).toFixed(2) + "s";
        s.style.animationDelay = (Math.random() * 0.3).toFixed(2) + "s";
        s.style.opacity = (0.28 + Math.random() * 0.5).toFixed(2);
        box.appendChild(s);
      }
      body().appendChild(box);
      setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 2600);
    },

    ripple: function (x, y, count) {
      if (reduce) { FX.toast("✦"); return; }
      if (typeof x !== "number") { x = window.innerWidth / 2; y = window.innerHeight / 2; }
      var n = count || 2;
      for (var i = 0; i < n; i++) {
        (function (i) {
          setTimeout(function () {
            var r = document.createElement("div");
            r.className = "egg-ripple";
            r.style.left = x + "px";
            r.style.top = y + "px";
            body().appendChild(r);
            setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 1050);
          }, i * 130);
        })(i);
      }
    },

    clouds: function (colors) {
      if (reduce) { FX.toast("✦"); return; }
      var cols = colors || ["#c4b5fd", "#f9a8d4", "#fde68a", "#93c5fd"];
      for (var i = 0; i < 10; i++) {
        var size = 30 + Math.random() * 60;
        var dur = 2.6 + Math.random() * 1.2;
        var s = document.createElement("span");
        s.className = "egg-piece egg-burst";
        s.textContent = "●";
        s.style.cssText = "left:" + (Math.random() * 100) + "vw;top:" + (10 + Math.random() * 80) + "vh;font-size:" + size.toFixed(0) + "px;color:" + pick(cols) + ";opacity:.28;filter:blur(" + (10 + Math.random() * 14).toFixed(0) + "px);--dx:" + ((Math.random() * 60) - 30).toFixed(0) + "px;--dy:" + ((Math.random() * 30) - 15).toFixed(0) + "px;--dur:" + dur.toFixed(2) + "s;";
        getLayer().appendChild(s);
        (function (node, life) { setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, life); })(s, (dur + 0.3) * 1000);
      }
    },

    pulse: function (sel, cls, ms) {
      if (reduce) return;
      var els = typeof sel === "string" ? document.querySelectorAll(sel) : [sel];
      for (var i = 0; i < els.length; i++) {
        (function (el) {
          if (!el || !el.classList) return;
          el.classList.remove(cls);
          void el.offsetWidth;
          el.classList.add(cls);
          setTimeout(function () { el.classList.remove(cls); }, ms || 1200);
        })(els[i]);
      }
    },

    sheen: function (sel) {
      if (reduce) return;
      FX.pulse(sel, "egg-sheen", 1300);
    },

    cursorSparkle: function (ms) {
      if (reduce) { FX.toast("✦"); return; }
      var last = 0;
      function onMove(e) {
        var now = Date.now();
        if (now - last < 60) return;
        last = now;
        piece(pick(["✦", "·", "✧"]), "egg-fade", "left:" + (e.clientX + (Math.random() * 14 - 7)) + "px;top:" + (e.clientY + (Math.random() * 14 - 7)) + "px;font-size:" + (8 + Math.random() * 6).toFixed(0) + "px;color:" + pick(["#fde68a", "#c4b5fd", "#fff"]) + ";text-shadow:0 0 8px currentColor;", 900);
      }
      document.addEventListener("pointermove", onMove, { passive: true });
      setTimeout(function () { document.removeEventListener("pointermove", onMove); }, ms || 2800);
    }
  };

  /* ---------- Helpers for egg definitions ---------- */
  function atPoint(ctx) { return ctx && typeof ctx.x === "number" ? ctx : null; }
  function tapBurst(chars, n, color) {
    return function (ctx) {
      if (atPoint(ctx)) FX.burst(ctx.x, ctx.y, chars, n, color);
      else FX.centerBurst(chars, n, color);
    };
  }

  /* ---------- The extras (100) ---------- */
  var EGGS = [

    // Typed secret words (outside form fields). Rare words only.
    { id: "word-fynx", t: "type", seq: "fynx", run: function () { FX.aurora(["#7c3aed", "#22d3ee", "#f472b6"]); FX.ghost("FYNX", "the name stays"); } },
    { id: "word-klyro", t: "type", seq: "klyro", run: function () { FX.shootingStars(3); FX.ghost("KLYRO", "a name with weight"); } },
    { id: "word-axion", t: "type", seq: "axion", run: function () { FX.centerBurst(["⚡", "✦", "◆"], 16, ["#60a5fa", "#c4b5fd", "#fff"]); FX.toast("axion spark"); } },
    { id: "word-nitro", t: "type", seq: "nitro", run: function () { FX.embers(26); FX.toast("nitro boost"); } },
    { id: "word-drift", t: "type", seq: "drift", run: function () { FX.clouds(["#c4b5fd", "#93c5fd", "#e9d5ff"]); FX.ghost("drift", "smooth through the corner"); } },
    { id: "word-clutch", t: "type", seq: "clutch", run: function () { FX.flash("rgba(196,181,253,.32)"); FX.ghost("CLUTCH", "one versus many"); } },
    { id: "word-checkpoint", t: "type", seq: "checkpoint", run: function () { FX.rise(["✦", "✧", "⋆"], 12); FX.toast("checkpoint saved"); } },
    { id: "word-paddock", t: "type", seq: "paddock", run: function () { FX.sheen(".site-header"); FX.embers(16); } },
    { id: "word-apex", t: "type", seq: "apex", run: function () { FX.centerBurst(["✦", "◆"], 14, ["#fde68a", "#fff", "#fbbf24"]); FX.sheen(".brand-logo"); } },
    { id: "word-finish", t: "type", seq: "finish", run: function () { FX.confetti(36); FX.ghost("FINISH", "chequered flag"); } },
    { id: "word-poleposition", t: "type", seq: "poleposition", run: function () { FX.shootingStars(2); FX.toast("pole position"); } },
    { id: "word-redline", t: "type", seq: "redline", run: function () { FX.flash("rgba(248,113,113,.26)"); FX.embers(22); } },
    { id: "word-golden", t: "type", seq: "golden", run: function () { FX.rise(["✦", "◆", "✧"], 16, { colors: ["#fde68a", "#fbbf24", "#fff"] }); FX.sheen(".brand-name"); FX.toast("golden hour"); } },
    { id: "word-midnight", t: "type", seq: "midnight", run: function () { FX.starfield(30); FX.ghost("midnight", "the quiet hours"); } },
    { id: "word-aurora", t: "type", seq: "aurora", run: function () { FX.aurora(["#34d399", "#22d3ee", "#a78bfa"]); } },
    { id: "word-nebula", t: "type", seq: "nebula", run: function () { FX.clouds(["#a78bfa", "#f472b6", "#60a5fa"]); FX.starfield(18); } },
    { id: "word-cosmos", t: "type", seq: "cosmos", run: function () { FX.starfield(28); FX.shootingStars(2); } },
    { id: "word-spectrum", t: "type", seq: "spectrum", run: function () { FX.confetti(28, ["#f87171", "#fb923c", "#fbbf24", "#34d399", "#60a5fa", "#a78bfa"]); FX.pulse(".site-header", "egg-hue", 2000); } },
    { id: "word-sapphire", t: "type", seq: "sapphire", run: function () { FX.centerBurst(["◆", "✦"], 14, ["#38bdf8", "#818cf8", "#fff"]); FX.sheen(".brand-logo"); } },
    { id: "word-zenith", t: "type", seq: "zenith", run: function () { FX.rise(["✦", "·", "✧"], 14, { colors: ["#e0e7ff", "#fff", "#c4b5fd"] }); FX.starfield(16); } },
    { id: "word-cipher", t: "type", seq: "cipher", run: function () { FX.matrix(); } },
    { id: "word-quasar", t: "type", seq: "quasar", run: function () { FX.flash("rgba(224,231,255,.34)"); FX.centerBurst(["✦", "✧", "◆"], 20, ["#fff", "#bae6fd", "#c4b5fd"]); FX.comet(); } },
    { id: "word-raven", t: "type", seq: "raven", run: function () { FX.vignette("rgba(5,4,14,.8)"); FX.rise(["❖", "✦"], 10, { colors: ["#a78bfa", "#c4b5fd", "#fff"] }); FX.ghost("raven", "eyes in the dark"); } },
    { id: "word-onyx", t: "type", seq: "onyx", run: function () { FX.vignette("rgba(0,0,0,.85)"); FX.sheen(".brand-name"); FX.toast("onyx"); } },
    { id: "word-prism", t: "type", seq: "prism", run: function () { FX.rain(["◆", "✦", "▮"], 18, { colors: ["#f87171", "#fbbf24", "#34d399", "#60a5fa", "#a78bfa", "#f472b6"], dur: 2400 }); } },
    { id: "word-ember", t: "type", seq: "ember", run: function () { FX.embers(26); FX.ghost("ember", "small fire, long night"); } },
    { id: "word-arcade", t: "type", seq: "arcade", run: function () { FX.rain(["✦", "◆", "●"], 14, { colors: ["#fbbf24", "#f472b6", "#22d3ee"], dur: 2300 }); FX.toast("insert coin"); } },
    { id: "word-podium", t: "type", seq: "podium", run: function () { FX.rise(["Ⅰ", "Ⅱ", "Ⅲ", "✦"], 12, { colors: ["#fde68a", "#e2e8f0", "#fdba74"] }); FX.confetti(16, ["#fde68a", "#fff", "#fbbf24"]); } },
    { id: "word-champion", t: "type", seq: "champion", run: function () { FX.confetti(42); FX.sheen(".brand-logo"); FX.ghost("CHAMPION", "top of the list"); } },
    { id: "word-legend", t: "type", seq: "legend", run: function () { FX.starfield(26); FX.sheen(".brand-name"); FX.ghost("LEGEND", "they remember the name"); } },

    // Typed number codes.
    { id: "num-1337", t: "type", seq: "1337", run: function () { FX.ghost("1337", "old internet magic"); FX.centerBurst(["1", "3", "7", "✦"], 14, ["#86efac", "#fff"]); } },
    { id: "num-404", t: "type", seq: "404", run: function () { FX.vignette("rgba(8,6,20,.72)"); FX.ghost("404", "not all who wander are lost"); } },
    { id: "num-314", t: "type", seq: "314", run: function () { FX.ripple(window.innerWidth / 2, window.innerHeight * 0.42, 3); FX.ghost("π", "3.14159..."); } },
    { id: "num-777", t: "type", seq: "777", run: function () { FX.confetti(30, ["#fde68a", "#fbbf24", "#fff"]); FX.sheen(".brand-name"); } },
    { id: "num-1024", t: "type", seq: "1024", run: function () { FX.centerBurst(["■", "□", "▪"], 16, ["#93c5fd", "#c4b5fd", "#fff"]); FX.toast("powers of two"); } },
    { id: "num-9001", t: "type", seq: "9001", run: function () { FX.flash("rgba(248,113,113,.22)"); FX.ghost("9001", "over nine thousand"); } },

    // The old arrow code.
    { id: "keys-konami", t: "keys", keys: ["arrowup", "arrowup", "arrowdown", "arrowdown", "arrowleft", "arrowright", "arrowleft", "arrowright", "b", "a"], run: function () { FX.fireworks(3, ["✦", "✧", "◆", "·"], ["#c4b5fd", "#fbbf24", "#93c5fd", "#fff"]); FX.aurora(["#7c3aed", "#f472b6", "#22d3ee"]); FX.ghost("↑↑↓↓←→←→BA", "old code, new trick"); } },

    // Quiet modifier combos.
    { id: "combo-ctrl-shift-e", t: "combo", ctrl: true, shift: true, key: "e", run: function () { FX.matrix(); } },
    { id: "combo-ctrl-shift-k", t: "combo", ctrl: true, shift: true, key: "k", run: function () { FX.shootingStars(2); FX.toast("klyro unlocked"); } },
    { id: "combo-alt-shift-g", t: "combo", alt: true, shift: true, key: "g", run: function () { FX.rise(["✦", "◆", "✧"], 18, { colors: ["#fde68a", "#fbbf24", "#fff"] }); FX.sheen(".brand-logo"); } },

    // Modifier clicks.
    { id: "altclick-avatar", t: "comboClick", sel: ".avatar", alt: true, run: function () { FX.sheen(".avatar"); FX.centerBurst(["✦", "◆"], 12, ["#f9a8d4", "#fff"]); } },
    { id: "shiftclick-pass", t: "comboClick", sel: ".pass", shift: true, run: function () { FX.aurora(["#6366f1", "#a855f7", "#ec4899"]); } },
    { id: "ctrlclick-year", t: "comboClick", sel: "#year", ctrl: true, run: function () { FX.shootingStars(2); FX.toast("another lap around the sun"); } },
    { id: "altclick-coin", t: "comboClick", sel: ".coin-icon", alt: true, run: function () { FX.sheen(".coin-icon"); FX.starfield(18); } },

    // Click counts. High counts only, so a normal visit never fires them.
    { id: "click-h1-7", t: "click", sel: "h1", n: 7, run: tapBurst(["✦", "◆"], 10, "#c4b5fd") },
    { id: "click-h1-14", t: "click", sel: "h1", n: 14, run: function () { FX.ghost("TITLE MASTER", "patience pays"); FX.confetti(24); } },
    { id: "click-h2-9", t: "click", sel: "h2", n: 9, run: function () { FX.rise(["✦", "✧", "⋆"], 10); } },
    { id: "click-h2-18", t: "click", sel: "h2", n: 18, run: function () { FX.starfield(20); FX.toast("heading hunter"); } },
    { id: "click-year-12", t: "click", sel: "#year", n: 12, run: function () { FX.comet(); FX.toast("time flies"); } },
    { id: "click-coin-9", t: "click", sel: ".coin-icon", n: 9, run: tapBurst(["✦", "·"], 8, ["#fde68a", "#fff"]) },
    { id: "click-coin-18", t: "click", sel: ".coin-icon", n: 18, run: function () { FX.rise(["✦", "◆", "✧"], 14, { colors: ["#fde68a", "#fbbf24", "#fff"] }); FX.sheen(".coin-icon"); } },
    { id: "click-pass-10", t: "click", sel: ".pass", n: 10, run: function () { FX.pulse(".pass", "egg-glow", 1600); FX.toast("shiny pass"); } },
    { id: "click-pass-20", t: "click", sel: ".pass", n: 20, run: function () { FX.pulse(".pass", "egg-hue", 2000); FX.sheen(".pass"); FX.confetti(18); } },
    { id: "click-avatar-11", t: "click", sel: ".avatar", n: 11, run: function () { FX.pulse(".avatar", "egg-float", 1900); FX.toast("hello you"); } },
    { id: "click-panel-7", t: "click", sel: ".panel", n: 7, run: function (ctx) { if (atPoint(ctx)) FX.burst(ctx.x, ctx.y, ["✦", "·"], 10, ["#c4b5fd", "#fff"]); FX.sheen(".panel"); } },
    { id: "click-fyplus-10", t: "click", sel: ".fyplus-tag", n: 10, run: function () { FX.rise(["✦", "◆", "✧"], 12, { colors: ["#fde68a", "#fbbf24", "#fff"] }); FX.sheen(".fyplus-tag"); } },
    { id: "click-footer-7", t: "click", sel: ".site-footer", n: 7, run: function (ctx) { if (atPoint(ctx)) FX.ripple(ctx.x, ctx.y, 2); FX.toast("the small print waves"); } },
    { id: "click-badge-13", t: "click", sel: ".badge", n: 13, run: function () { FX.pulse(".badge", "egg-wobble", 1100); FX.confetti(14); } },
    { id: "click-card-15", t: "click", sel: ".club-card", n: 15, run: function () { FX.sheen(".club-card"); FX.toast("club spirit"); } },

    // Double clicks.
    { id: "dbl-h1", t: "dblclick", sel: "h1", run: function (ctx) { if (atPoint(ctx)) FX.burst(ctx.x, ctx.y, ["✦", "◆", "✧"], 14, ["#fde68a", "#c4b5fd", "#fff"]); FX.ghost("double", "one more time"); } },
    { id: "dbl-year", t: "dblclick", sel: "#year", run: function () { FX.comet(); FX.toast("double vision"); } },
    { id: "dbl-pass", t: "dblclick", sel: ".pass", run: function () { FX.pulse(".pass", "egg-hue", 1800); FX.starfield(20); } },
    { id: "dbl-avatar", t: "dblclick", sel: ".avatar", run: function () { FX.rise(["✦", "✧"], 12, { colors: ["#f9a8d4", "#c4b5fd", "#fff"] }); FX.toast("hi twice"); } },

    // Long press.
    { id: "hold-coin", t: "hold", sel: ".coin-icon", ms: 1600, run: function () { FX.ghost("still here", "you held on"); FX.rise(["✦", "·"], 10); } },
    { id: "hold-pass", t: "hold", sel: ".pass", ms: 1600, run: function () { FX.pulse(".pass", "egg-glow", 1600); FX.toast("saved for later"); } },
    { id: "hold-year", t: "hold", sel: "#year", ms: 2000, run: function () { FX.comet(); FX.toast("slow time"); } },

    // Two quick back-and-forth flicks on touch screens.
    { id: "swipe-down", t: "swipe", dir: "down", run: function () { FX.shootingStars(2); FX.ghost("pulling the sky", "a little closer"); } },
    { id: "swipe-up", t: "swipe", dir: "up", run: function () { FX.rise(["○", "◌", "✦"], 12, { colors: ["#c4b5fd", "#93c5fd", "#fff"] }); FX.toast("up we go"); } },

    // Long hover.
    { id: "hover-logo", t: "hover", sel: ".brand-logo", ms: 3200, run: function () { FX.sheen(".brand-logo"); FX.toast("the logo noticed you"); } },
    { id: "hover-pass", t: "hover", sel: ".pass", ms: 3600, run: function () { FX.pulse(".pass", "egg-glow", 1500); FX.toast("warm..."); } },
    { id: "hover-coin", t: "hover", sel: ".coin-icon", ms: 2800, run: function () { FX.pulse(".coin-icon", "egg-spin", 1000); FX.toast("the coin blinked"); } },

    // Right click and text secrets.
    { id: "right-logo", t: "rightclick", sel: ".brand-logo", run: function () { FX.ghost("context", "the menu is a suggestion"); } },
    { id: "select-phrase", t: "select", word: "fynx esports", run: function () { FX.centerBurst(["✦", "◆"], 12, ["#c4b5fd", "#fff"]); FX.toast("selected: FYNX Esports"); } },
    { id: "copy-phrase", t: "copy", word: "fynx esports", run: function () { FX.sheen(".site-footer"); FX.toast("copycat"); } },

    // Scroll and resize.
    { id: "scroll-roundtrip", t: "scrollTopAfterBottom", run: function () { FX.shootingStars(1); FX.ghost("back to the top", "like a boss"); } },
    { id: "scroll-bottom2", t: "scrollBottomTwice", run: function () { FX.ripple(window.innerWidth / 2, window.innerHeight - 80, 2); FX.toast("you really like the bottom"); } },
    { id: "scroll-fast", t: "scrollFast", run: function () { FX.centerBurst(["✦", "·", "✧"], 12, ["#93c5fd", "#c4b5fd", "#fff"]); FX.toast("wheee"); } },
    { id: "resize-twice", t: "resizeTwice", run: function () { FX.toast("wiggle room"); FX.sheen(".site-header"); } },

    // Quiet idle and tab moments.
    { id: "idle-240", t: "idle", ms: 240000, once: true, run: function () { FX.starfield(22); FX.ghost("...", "did you fall asleep?"); } },
    { id: "idle-420", t: "idle", ms: 420000, once: true, run: function () { FX.shootingStars(3); FX.toast("the stars kept you company"); } },
    { id: "tab-away", t: "hidden", ms: 30000, run: function () { FX.starfield(24); FX.toast("missed you"); } },
    { id: "stay-8min", t: "timer", ms: 480000, run: function () { FX.aurora(["#6366f1", "#22d3ee", "#f472b6"]); FX.ghost("8 minutes", "thanks for staying"); } },

    // Dates and clock times.
    { id: "date-christmas", t: "date", once: true, test: function (d) { return d.getMonth() === 11 && d.getDate() === 25; }, run: function () { FX.snow(34); FX.ghost("merry everything", "warm inside"); } },
    { id: "date-halloween", t: "date", once: true, test: function (d) { return d.getMonth() === 9 && d.getDate() === 31; }, run: function () { FX.vignette("rgba(10,4,20,.78)"); FX.rain(["✦", "◆", "❖"], 14, { colors: ["#fb923c", "#a78bfa", "#f472b6"], dur: 2600 }); FX.toast("boo season"); } },
    { id: "date-newyear", t: "date", once: true, test: function (d) { return d.getMonth() === 0 && d.getDate() === 1; }, run: function () { FX.fireworks(4, ["✦", "✧", "◆", "·"], ["#fde68a", "#f472b6", "#60a5fa", "#fff"]); FX.ghost("happy new year", "new season, same fire"); } },
    { id: "date-friday13", t: "date", once: true, test: function (d) { return d.getDay() === 5 && d.getDate() === 13; }, run: function () { FX.vignette("rgba(0,0,0,.85)"); FX.ghost("Friday the 13th", "lucky you"); } },
    { id: "date-pi", t: "date", once: true, test: function (d) { return d.getMonth() === 2 && d.getDate() === 14; }, run: function () { FX.ripple(window.innerWidth / 2, window.innerHeight * 0.42, 3); FX.ghost("π", "3.14159..."); } },
    { id: "date-420", t: "date", once: true, test: function (d) { return d.getHours() === 4 && d.getMinutes() === 20; }, run: function () { FX.aurora(["#34d399", "#a3e635", "#22d3ee"]); FX.ghost("4:20", "the clock is kind today"); } },
    { id: "date-1111", t: "date", once: true, test: function (d) { return d.getHours() === 11 && d.getMinutes() === 11; }, run: function () { FX.starfield(18); FX.toast("make a wish"); } },
    { id: "date-1234", t: "date", once: true, test: function (d) { return d.getHours() === 12 && d.getMinutes() === 34; }, run: function () { FX.rise(["1", "2", "3", "4", "✦"], 12, { colors: ["#fde68a", "#c4b5fd", "#fff"] }); } },

    // URL options (only when typed by hand).
    { id: "query-fynx", t: "query", key: "fynx", val: "1", run: function () { FX.aurora(["#7c3aed", "#22d3ee", "#f472b6"]); FX.ghost("hello, insider", "welcome behind the glass"); } },
    { id: "query-fx-aurora", t: "query", key: "fx", val: "aurora", run: function () { FX.aurora(["#34d399", "#60a5fa", "#c084fc"]); FX.starfield(20); } },
    { id: "hash-fynx", t: "hash", val: "#fynx", run: function () { FX.ghost("FYNX", "the address remembers"); FX.sheen(".brand-logo"); } },
    { id: "hash-klyro", t: "hash", val: "#klyro", run: function () { FX.shootingStars(2); FX.toast("the address remembers"); } },

    // Console names.
    { id: "console-fynx", t: "console", name: "fynx", run: function () { FX.confetti(32); FX.ghost("FYNX", "found in the console"); } },
    { id: "console-klyro", t: "console", name: "klyro", run: function () { FX.shootingStars(2); FX.toast("klyro from the console"); } },
    { id: "console-axion", t: "console", name: "axion", run: function () { FX.centerBurst(["⚡", "✦"], 14, ["#60a5fa", "#fff"]); FX.toast("axion"); } },

    // Secret multi-finger taps on touch screens.
    { id: "tap3", t: "tap", fingers: 3, run: function () { FX.confetti(22); FX.toast("three fingers"); } },
    { id: "tap4", t: "tap", fingers: 4, run: function () { FX.aurora(["#a78bfa", "#f472b6", "#22d3ee"]); FX.starfield(20); } },

    // One rare quiet comet.
    { id: "random-comet", t: "random", chance: 1 / 140, run: function () { FX.comet(); } }
  ];

  /* ---------- Engine ---------- */
  var fired = {};
  var onceDone = {};
  function fire(egg, ctx) {
    if (!egg) return;
    var now = Date.now();
    if (fired[egg.id] && now - fired[egg.id] < 1400) return;
    if (egg.once && onceDone[egg.id]) return;
    fired[egg.id] = now;
    if (egg.once) onceDone[egg.id] = true;
    try { egg.run(ctx || {}); } catch (err) { /* stay quiet */ }
  }

  function isField(t) {
    if (!t) return false;
    var tag = (t.tagName || "").toUpperCase();
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!t.isContentEditable;
  }

  function isInteractive(t) {
    return !!(t && t.closest && t.closest("a, button, input, textarea, select, label, summary, [role='button']"));
  }

  // Keyboard: rare words, number codes, the old arrow code and modifier combos.
  (function initKeys() {
    var typed = "";
    var hist = [];
    document.addEventListener("keydown", function (e) {
      if (isField(e.target) || e.isComposing) return;
      var k = String(e.key || "").toLowerCase();
      var i, egg;

      for (i = 0; i < EGGS.length; i++) {
        egg = EGGS[i];
        if (egg.t !== "combo") continue;
        if (k !== egg.key) continue;
        if (!!e.ctrlKey !== !!egg.ctrl || !!e.metaKey || !!e.altKey !== !!egg.alt || !!e.shiftKey !== !!egg.shift) continue;
        fire(egg);
      }

      if (k.indexOf("arrow") === 0 || k.length === 1) {
        hist.push(k);
        if (hist.length > 16) hist.shift();
        for (i = 0; i < EGGS.length; i++) {
          egg = EGGS[i];
          if (egg.t !== "keys") continue;
          if (hist.length < egg.keys.length) continue;
          var ok = true;
          for (var j = 0; j < egg.keys.length; j++) {
            if (hist[hist.length - egg.keys.length + j] !== egg.keys[j]) { ok = false; break; }
          }
          if (ok) fire(egg);
        }
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k.length === 1 && /[a-z0-9]/.test(k)) {
        typed = (typed + k).slice(-24);
        for (i = 0; i < EGGS.length; i++) {
          egg = EGGS[i];
          if (egg.t !== "type") continue;
          if (typed.slice(-egg.seq.length) === egg.seq) fire(egg);
        }
      } else if (k === " " || k === "enter" || k === "escape" || k === "backspace" || k === "tab") {
        typed = "";
      }
    }, true);
  })();

  // Clicks, double clicks and modifier clicks on quiet page parts.
  (function initClicks() {
    var counts = {};
    var lastHit = {};
    function matched(t, sel) {
      if (!t || !t.classList) return false;
      if (sel === "body") return t === document.body || t === document.documentElement;
      if (sel === ".panel-blank") return t.classList.contains("panel");
      if (sel === ".club-card-blank") return t.classList.contains("club-card");
      return !!(t.closest && t.closest(sel));
    }
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (!t) return;

      // Modifier clicks work on any part of the chosen element, even links.
      for (var m = 0; m < EGGS.length; m++) {
        var ce = EGGS[m];
        if (ce.t !== "comboClick") continue;
        if (!!e.altKey !== !!ce.alt || !!e.shiftKey !== !!ce.shift || !!e.ctrlKey !== !!ce.ctrl || !!e.metaKey) continue;
        if (t.closest && t.closest(ce.sel)) fire(ce, { el: t.closest(ce.sel), x: e.clientX, y: e.clientY });
      }

      var now = Date.now();
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t !== "click") continue;
        if (isInteractive(t)) continue;
        if (!matched(t, egg.sel)) continue;
        // A slow spread of single clicks never counts. Only a quick run of taps does.
        if (!lastHit[egg.id] || now - lastHit[egg.id] > 12000) counts[egg.id] = 0;
        lastHit[egg.id] = now;
        counts[egg.id] = (counts[egg.id] || 0) + 1;
        if (counts[egg.id] >= egg.n) {
          counts[egg.id] = 0;
          fire(egg, { el: (t.closest ? t.closest(egg.sel) : null) || t, x: e.clientX, y: e.clientY });
        }
      }
    }, false);

    document.addEventListener("dblclick", function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t !== "dblclick") continue;
        if (isInteractive(t) && !egg.link) continue;
        if (t.closest(egg.sel)) fire(egg, { el: t.closest(egg.sel), x: e.clientX, y: e.clientY });
      }
    }, false);
  })();

  // Long press (mouse or touch).
  (function initHold() {
    var timers = [];
    function clearAll() {
      for (var i = 0; i < timers.length; i++) clearTimeout(timers[i].timer);
      timers = [];
    }
    document.addEventListener("pointerdown", function (e) {
      var t = e.target;
      if (isInteractive(t) || !t || !t.closest) return;
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t !== "hold") continue;
        var el = t.closest(egg.sel);
        if (!el) continue;
        (function (egg, el, x, y) {
          timers.push({ timer: setTimeout(function () { fire(egg, { el: el, x: x, y: y }); }, egg.ms) });
        })(egg, el, e.clientX, e.clientY);
      }
    }, true);
    ["pointerup", "pointercancel", "scroll", "touchmove"].forEach(function (ev) {
      document.addEventListener(ev, clearAll, true);
    });
  })();

  // Two quick opposite flicks on touch screens (not a normal page scroll).
  (function initSwipe() {
    var start = null;
    var lastDir = "";
    var lastAt = 0;
    document.addEventListener("touchstart", function (e) {
      if (e.touches && e.touches.length === 1) start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
      else start = null;
    }, { passive: true });
    document.addEventListener("touchend", function (e) {
      if (!start || !e.changedTouches || !e.changedTouches.length) { start = null; return; }
      var dx = e.changedTouches[0].clientX - start.x;
      var dy = e.changedTouches[0].clientY - start.y;
      var dt = Date.now() - start.t;
      start = null;
      if (dt > 500 || Math.abs(dy) < 110 || Math.abs(dy) < Math.abs(dx) * 1.8) return;
      var dir = dy > 0 ? "down" : "up";
      var now = Date.now();
      if (dir !== lastDir && now - lastAt < 1500) {
        lastDir = "";
        lastAt = 0;
        for (var i = 0; i < EGGS.length; i++) {
          var egg = EGGS[i];
          if (egg.t === "swipe" && egg.dir === dir) fire(egg);
        }
        return;
      }
      lastDir = dir;
      lastAt = now;
    }, { passive: true });
  })();

  // Secret multi-finger taps on touch screens.
  (function initTaps() {
    var starts = {};
    document.addEventListener("touchstart", function (e) {
      var n = e.touches ? e.touches.length : 0;
      if (n < 3) return;
      starts[n] = { t: Date.now(), x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });
    document.addEventListener("touchend", function (e) {
      if (e.touches && e.touches.length) return;
      for (var n = 3; n <= 4; n++) {
        var st = starts[n];
        if (!st) continue;
        delete starts[n];
        if (Date.now() - st.t > 450) continue;
        var ch = e.changedTouches && e.changedTouches[0];
        if (ch && (Math.abs(ch.clientX - st.x) > 40 || Math.abs(ch.clientY - st.y) > 40)) continue;
        for (var i = 0; i < EGGS.length; i++) {
          var egg = EGGS[i];
          if (egg.t === "tap" && egg.fingers === n) fire(egg);
        }
      }
    }, { passive: true });
  })();

  // Long hover.
  (function initHover() {
    var timers = {};
    function findEggs(t) {
      var out = [];
      if (!t || !t.closest) return out;
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t !== "hover") continue;
        var el = t.closest(egg.sel);
        if (el) out.push({ egg: egg, el: el });
      }
      return out;
    }
    document.addEventListener("mouseover", function (e) {
      var list = findEggs(e.target);
      for (var i = 0; i < list.length; i++) {
        var egg = list[i].egg, el = list[i].el;
        if (e.relatedTarget && el.contains(e.relatedTarget)) continue;
        clearTimeout(timers[egg.id]);
        (function (egg, el) {
          timers[egg.id] = setTimeout(function () { fire(egg, { el: el }); }, egg.ms);
        })(egg, el);
      }
    });
    document.addEventListener("mouseout", function (e) {
      var list = findEggs(e.target);
      for (var i = 0; i < list.length; i++) {
        var egg = list[i].egg, el = list[i].el;
        if (e.relatedTarget && el.contains(e.relatedTarget)) continue;
        clearTimeout(timers[egg.id]);
      }
    });
  })();

  // Right click (the normal menu still opens).
  document.addEventListener("contextmenu", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    for (var i = 0; i < EGGS.length; i++) {
      var egg = EGGS[i];
      if (egg.t !== "rightclick") continue;
      if (t.closest(egg.sel)) fire(egg, { el: t.closest(egg.sel), x: e.clientX, y: e.clientY });
    }
  }, false);

  // Selecting a special phrase.
  (function initSelection() {
    var timer = null;
    document.addEventListener("selectionchange", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var s = "";
        try { s = String(window.getSelection ? window.getSelection() : ""); } catch (err) {}
        if (!s || s.length > 160) return;
        var low = s.toLowerCase().replace(/\s+/g, " ");
        for (var i = 0; i < EGGS.length; i++) {
          var egg = EGGS[i];
          if (egg.t !== "select") continue;
          if (low.indexOf(egg.word) === -1) continue;
          if (fired[egg.id] && Date.now() - fired[egg.id] < 5000) continue;
          fire(egg);
        }
      }, 420);
    });
  })();

  // Copying a special phrase (the normal copy still works).
  document.addEventListener("copy", function () {
    var s = "";
    try { s = String(window.getSelection ? window.getSelection() : ""); } catch (err) {}
    if (!s) return;
    var low = s.toLowerCase().replace(/\s+/g, " ");
    for (var i = 0; i < EGGS.length; i++) {
      var egg = EGGS[i];
      if (egg.t !== "copy") continue;
      if (low.indexOf(egg.word) === -1) continue;
      fire(egg);
    }
  }, true);

  // Scroll patterns and window resize.
  (function initScroll() {
    var bottomCount = 0;
    var wasBottom = false;
    var hadBottom = false;
    var lastY = window.scrollY || 0;
    var lastT = Date.now();
    window.addEventListener("scroll", function () {
      var y = window.scrollY || document.documentElement.scrollTop || 0;
      var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      var atBottom = y >= max - 6;
      var now = Date.now();
      if (atBottom && !wasBottom) {
        bottomCount++;
        hadBottom = true;
        if (bottomCount === 2) {
          for (var i = 0; i < EGGS.length; i++) if (EGGS[i].t === "scrollBottomTwice") fire(EGGS[i]);
        }
      }
      if (hadBottom && y < 30 && max > 60) {
        hadBottom = false;
        for (var j = 0; j < EGGS.length; j++) if (EGGS[j].t === "scrollTopAfterBottom") fire(EGGS[j]);
      }
      if (now - lastT < 420 && y - lastY > 1400) {
        for (var k = 0; k < EGGS.length; k++) if (EGGS[k].t === "scrollFast") fire(EGGS[k]);
      }
      wasBottom = atBottom;
      lastY = y;
      lastT = now;
    }, { passive: true });

    // Only real width changes count, so phone address-bar show/hide is ignored.
    var rTimer = null;
    var rHits = 0;
    var rFirst = 0;
    var rLastW = window.innerWidth || 0;
    window.addEventListener("resize", function () {
      clearTimeout(rTimer);
      rTimer = setTimeout(function () {
        var w = window.innerWidth || 0;
        if (Math.abs(w - rLastW) < 80) return;
        var now = Date.now();
        if (now - rFirst > 1800) { rFirst = now; rHits = 1; } else { rHits++; }
        rLastW = w;
        if (rHits === 2) {
          rHits = 0;
          for (var i = 0; i < EGGS.length; i++) if (EGGS[i].t === "resizeTwice") fire(EGGS[i]);
        }
      }, 220);
    });
  })();

  // Idle, tabs and time on page.
  (function initTime() {
    var lastActive = Date.now();
    function active() { lastActive = Date.now(); }
    ["pointerdown", "keydown", "wheel", "touchstart", "scroll"].forEach(function (ev) {
      window.addEventListener(ev, active, { passive: true });
    });
    setInterval(function () {
      var idle = Date.now() - lastActive;
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t === "idle" && idle >= egg.ms) fire(egg);
      }
    }, 4000);

    var hiddenAt = 0;
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt) {
        var away = Date.now() - hiddenAt;
        hiddenAt = 0;
        if (away >= 30000) {
          for (var i = 0; i < EGGS.length; i++) if (EGGS[i].t === "hidden") fire(EGGS[i]);
        }
      }
    });

    for (var i = 0; i < EGGS.length; i++) {
      var egg = EGGS[i];
      if (egg.t === "timer") {
        (function (egg) { setTimeout(function () { fire(egg); }, egg.ms); })(egg);
      }
    }
  })();

  // Add the small style block first so all checks below can show effects.
  addStyles();

  // Dates and clock times (one time per page load).
  (function initDates() {
    function check() {
      var d = new Date();
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t !== "date") continue;
        try { if (egg.test(d)) fire(egg); } catch (err) {}
      }
    }
    check();
    setInterval(check, 20000);
  })();

  // URL parameters: ?fynx=1 and ?fx=aurora.
  (function initQuery() {
    var params;
    try { params = new URLSearchParams(window.location.search || ""); } catch (err) { return; }
    for (var i = 0; i < EGGS.length; i++) {
      var egg = EGGS[i];
      if (egg.t !== "query") continue;
      if (params.get(egg.key) === egg.val) fire(egg);
    }
  })();

  // URL hash: #fynx and #klyro.
  (function initHash() {
    function check() {
      var h = String(window.location.hash || "").toLowerCase();
      if (!h) return;
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t === "hash" && h === egg.val) fire(egg);
      }
    }
    check();
    window.addEventListener("hashchange", check);
  })();

  // Console names: fynx(), klyro() and axion(). Hidden from normal page use.
  (function initConsole() {
    for (var i = 0; i < EGGS.length; i++) {
      var egg = EGGS[i];
      if (egg.t !== "console") continue;
      (function (egg) {
        try {
          Object.defineProperty(window, egg.name, {
            value: function () { fire(egg); return "FYNX."; },
            configurable: true,
            writable: true,
            enumerable: false
          });
        } catch (err) {}
      })(egg);
    }
  })();

  // One rare quiet extra.
  (function initRandom() {
    for (var i = 0; i < EGGS.length; i++) {
      var egg = EGGS[i];
      if (egg.t === "random" && Math.random() < egg.chance) fire(egg);
    }
  })();
})();
