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
    "@keyframes eggFall { 0% { transform: translate3d(0, -12vh, 0) rotate(0deg); opacity: 0; } 8% { opacity: 1; } 88% { opacity: 1; } 100% { transform: translate3d(var(--x1, 0), 108vh, 0) rotate(var(--rot, 180deg)); opacity: 0; } }",
    "@keyframes eggRise { 0% { transform: translate3d(0, 0, 0) scale(.8) rotate(0deg); opacity: 0; } 12% { opacity: 1; } 100% { transform: translate3d(var(--x1, 0), -112vh, 0) scale(1.08) rotate(var(--rot, 30deg)); opacity: 0; } }",
    "@keyframes eggBurst { 0% { transform: translate(-50%, -50%) scale(.5); opacity: 1; } 100% { transform: translate(calc(-50% + var(--dx, 0)), calc(-50% + var(--dy, 0))) scale(1.15) rotate(var(--rot, 90deg)); opacity: 0; } }",
    ".egg-burst { animation: eggBurst .78s cubic-bezier(.15,.7,.3,1) both; }",
    ".egg-fall { top: 0; animation: eggFall linear both; }",
    ".egg-rise { bottom: -6vh; animation: eggRise linear both; }",
    ".egg-toast { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 2147483001; pointer-events: none; padding: 9px 15px; border-radius: 999px; border: 1px solid var(--line-strong, rgba(255,255,255,.18)); background: rgba(17,17,24,.92); color: #f5f3ff; font-size: .84rem; font-weight: 600; white-space: nowrap; box-shadow: 0 10px 30px rgba(0,0,0,.4); animation: eggToast 2.35s ease both; }",
    "@keyframes eggToast { 0% { opacity: 0; transform: translate(-50%, 10px) scale(.95); } 10%, 84% { opacity: 1; transform: translate(-50%, 0) scale(1); } 100% { opacity: 0; transform: translate(-50%, -6px) scale(1); } }",
    ".egg-ghost { position: fixed; left: 50%; top: 42%; transform: translate(-50%, -50%); z-index: 2147483000; pointer-events: none; text-align: center; font-weight: 800; letter-spacing: .05em; font-size: clamp(1.5rem, 6vw, 3rem); color: rgba(255,255,255,.92); text-shadow: 0 0 28px rgba(139,92,246,.75), 0 2px 12px rgba(0,0,0,.5); animation: eggGhost 2.25s ease both; }",
    ".egg-ghost small { display: block; margin-top: 6px; font-size: max(.72rem, 13px); font-weight: 600; letter-spacing: .02em; opacity: .78; text-shadow: none; }",
    "@keyframes eggGhost { 0% { opacity: 0; transform: translate(-50%, -44%) scale(.92); } 14%, 72% { opacity: 1; transform: translate(-50%, -50%) scale(1); } 100% { opacity: 0; transform: translate(-50%, -57%) scale(1.04); } }",
    ".egg-flash { position: fixed; inset: 0; z-index: 2147482999; pointer-events: none; animation: eggFlash .55s ease both; }",
    "@keyframes eggFlash { 0% { opacity: .5; } 100% { opacity: 0; } }",
    ".egg-comet { position: fixed; z-index: 2147482998; pointer-events: none; width: 150px; height: 2px; border-radius: 2px; background: linear-gradient(90deg, rgba(255,255,255,0), #fff); box-shadow: 0 0 10px rgba(191,219,254,.9); animation: eggComet 1.15s ease-out both; }",
    "@keyframes eggComet { 0% { transform: translate3d(0, 0, 0) rotate(-30deg); opacity: 0; } 12% { opacity: 1; } 100% { transform: translate3d(-125vw, 68vh, 0) rotate(-30deg); opacity: 0; } }",
    ".egg-twinkle { position: fixed; z-index: 2147482997; pointer-events: none; color: #fde68a; animation: eggTwinkle 1.9s ease-in-out both; }",
    "@keyframes eggTwinkle { 0%, 100% { opacity: 0; transform: scale(.4) rotate(0deg); } 50% { opacity: .95; transform: scale(1) rotate(90deg); } }",
    ".egg-ripple { position: fixed; z-index: 2147482996; pointer-events: none; border-radius: 50%; border: 2px solid rgba(196,181,253,.85); animation: eggRipple .75s ease-out both; }",
    "@keyframes eggRipple { 0% { width: 10px; height: 10px; opacity: .9; transform: translate(-50%, -50%); } 100% { width: 170px; height: 170px; opacity: 0; transform: translate(-50%, -50%); } }",
    ".egg-matrix { position: fixed; inset: 0; z-index: 2147482995; pointer-events: none; overflow: hidden; background: rgba(2, 8, 6, .5); animation: eggFlash 2s ease both; }",
    ".egg-matrix span { position: absolute; top: -20vh; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 15px; line-height: 1.15; color: #4ade80; text-shadow: 0 0 8px rgba(74,222,128,.7); writing-mode: vertical-rl; letter-spacing: 4px; animation: eggMatrix linear both; }",
    "@keyframes eggMatrix { 0% { transform: translateY(0); opacity: 1; } 85% { opacity: 1; } 100% { transform: translateY(135vh); opacity: 0; } }",
    ".egg-wobble { animation: eggWobble .46s ease 2; }",
    "@keyframes eggWobble { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-6deg) scale(1.03); } 75% { transform: rotate(6deg) scale(1.03); } }",
    ".egg-shake { animation: eggShake .45s linear; }",
    "@keyframes eggShake { 0%, 100% { transform: translate(0, 0); } 20% { transform: translate(-4px, 2px); } 40% { transform: translate(4px, -2px); } 60% { transform: translate(-3px, -1px); } 80% { transform: translate(2px, 2px); } }",
    ".egg-glow { animation: eggGlow 1s ease 2; }",
    "@keyframes eggGlow { 0%, 100% { box-shadow: 0 0 0 0 rgba(251,191,36,0); } 50% { box-shadow: 0 0 24px 4px rgba(251,191,36,.55); } }",
    ".egg-spin { animation: eggSpin .9s cubic-bezier(.2,.8,.2,1); }",
    "@keyframes eggSpin { from { transform: rotateY(0deg); } to { transform: rotateY(360deg); } }",
    ".egg-hue { animation: eggHue 1.5s linear; }",
    "@keyframes eggHue { from { filter: hue-rotate(0deg); } to { filter: hue-rotate(360deg); } }",
    ".egg-fade { animation: eggFade .7s ease-out both; }",
    "@keyframes eggFade { 0% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(.4); } }",
    "@media (prefers-reduced-motion: reduce) { .egg-toast { animation: none !important; opacity: 1 !important; transform: translate(-50%, 0) !important; } .egg-ghost { animation: none !important; opacity: 1 !important; transform: translate(-50%, -50%) !important; } .egg-piece, .egg-comet, .egg-twinkle, .egg-ripple, .egg-matrix span, .egg-matrix, .egg-flash { animation: none !important; opacity: 0 !important; } }"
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

  var FX = {
    toast: function (text, icon) {
      var old = document.querySelectorAll(".egg-toast");
      for (var i = 0; i < old.length; i++) old[i].remove();
      var t = document.createElement("div");
      t.className = "egg-toast";
      t.textContent = (icon ? icon + " " : "") + text;
      (document.body || document.documentElement).appendChild(t);
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2400);
    },

    ghost: function (text, sub) {
      var old = document.querySelectorAll(".egg-ghost");
      for (var i = 0; i < old.length; i++) old[i].remove();
      var g = document.createElement("div");
      g.className = "egg-ghost";
      g.textContent = text;
      if (sub) {
        var sm = document.createElement("small");
        sm.textContent = sub;
        g.appendChild(sm);
      }
      (document.body || document.documentElement).appendChild(g);
      setTimeout(function () { if (g.parentNode) g.parentNode.removeChild(g); }, 2300);
    },

    burst: function (x, y, chars, count, color) {
      if (reduce) { FX.toast(String(chars[0] || "pop")); return; }
      if (typeof x !== "number") x = window.innerWidth / 2;
      if (typeof y !== "number") y = window.innerHeight * 0.38;
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI * 2;
        var d = 46 + Math.random() * 95;
        var size = 12 + ((Math.random() * 10) | 0);
        piece(
          chars[i % chars.length],
          "egg-burst",
          "left:" + x + "px;top:" + y + "px;--dx:" + (Math.cos(a) * d).toFixed(1) + "px;--dy:" + (Math.sin(a) * d).toFixed(1) + "px;--rot:" + (((Math.random() * 360) | 0) - 180) + "deg;font-size:" + size + "px;color:" + (color || pick(["#fde68a", "#c4b5fd", "#fff", "#f9a8d4", "#93c5fd"])) + ";",
          820
        );
      }
    },

    centerBurst: function (chars, count, color) {
      FX.burst(window.innerWidth / 2, window.innerHeight * 0.36, chars, count, color);
    },

    rain: function (chars, count, opts) {
      opts = opts || {};
      if (reduce) { FX.toast(String(chars[0] || "✦")); return; }
      var dur = opts.dur || 2600;
      var spread = opts.spread || 700;
      var colors = opts.colors || ["#fde68a", "#c4b5fd", "#fff", "#f9a8d4", "#93c5fd", "#86efac"];
      for (var i = 0; i < count; i++) {
        var size = (opts.min || 14) + Math.random() * ((opts.max || 26) - (opts.min || 14));
        var life = dur + Math.random() * 1000 + 150;
        var delay = Math.random() * spread;
        piece(
          chars[i % chars.length],
          "egg-fall",
          "left:" + (Math.random() * 98) + "vw;--x1:" + ((Math.random() * 16) - 8).toFixed(1) + "vw;--rot:" + (((Math.random() * 540) | 0) - 270) + "deg;font-size:" + size.toFixed(0) + "px;color:" + pick(colors) + ";animation-duration:" + dur + "ms;animation-delay:" + delay.toFixed(0) + "ms;",
          life + delay
        );
      }
    },

    rise: function (chars, count, opts) {
      opts = opts || {};
      if (reduce) { FX.toast(String(chars[0] || "✦")); return; }
      var dur = opts.dur || 2400;
      for (var i = 0; i < count; i++) {
        var size = (opts.min || 16) + Math.random() * ((opts.max || 28) - (opts.min || 16));
        var life = dur + Math.random() * 900 + 150;
        var delay = Math.random() * 600;
        piece(
          chars[i % chars.length],
          "egg-rise",
          "left:" + (Math.random() * 92) + "vw;--x1:" + ((Math.random() * 12) - 6).toFixed(1) + "vw;--rot:" + (((Math.random() * 80) | 0) - 40) + "deg;font-size:" + size.toFixed(0) + "px;color:" + (opts.color || pick(["#fde68a", "#c4b5fd", "#f9a8d4", "#fff"])) + ";animation-duration:" + dur + "ms;animation-delay:" + delay.toFixed(0) + "ms;",
          life + delay
        );
      }
    },

    confetti: function (count) {
      FX.rain(["▮", "▬", "✦", "◆", "●"], count || 34, { dur: 2400, spread: 600, min: 8, max: 15, colors: ["#a78bfa", "#f472b6", "#fbbf24", "#34d399", "#60a5fa", "#fff"] });
    },

    flash: function (color) {
      if (reduce) return;
      var f = document.createElement("div");
      f.className = "egg-flash";
      f.style.background = color || "rgba(196,181,253,.4)";
      document.body.appendChild(f);
      setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 560);
    },

    comet: function () {
      if (reduce) { FX.toast("✦"); return; }
      var c = document.createElement("div");
      c.className = "egg-comet";
      c.style.top = (8 + Math.random() * 26) + "vh";
      c.style.right = "-160px";
      document.body.appendChild(c);
      setTimeout(function () { if (c.parentNode) c.parentNode.removeChild(c); }, 1300);
    },

    starfield: function () {
      if (reduce) { FX.toast("✦"); return; }
      var n = 22;
      for (var i = 0; i < n; i++) {
        piece(
          pick(["✦", "✧", "·", "⋆"]),
          "egg-twinkle",
          "left:" + (Math.random() * 96) + "vw;top:" + (Math.random() * 92) + "vh;font-size:" + (9 + Math.random() * 13).toFixed(0) + "px;animation-delay:" + (Math.random() * 900).toFixed(0) + "ms;",
          3000
        );
      }
    },

    matrix: function () {
      if (reduce) { FX.toast("0 1 0 1"); return; }
      var box = document.createElement("div");
      box.className = "egg-matrix";
      var chars = "01FYNX01LIVE";
      for (var col = 0; col < 16; col++) {
        var s = document.createElement("span");
        var txt = "";
        for (var j = 0; j < 22; j++) txt += chars.charAt((Math.random() * chars.length) | 0);
        s.textContent = txt;
        s.style.left = (col * 6.5 + Math.random() * 2) + "vw";
        s.style.animationDuration = (1.5 + Math.random() * 0.8).toFixed(2) + "s";
        s.style.animationDelay = (Math.random() * 0.25).toFixed(2) + "s";
        s.style.opacity = (0.35 + Math.random() * 0.5).toFixed(2);
        box.appendChild(s);
      }
      document.body.appendChild(box);
      setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 2300);
    },

    ripple: function (x, y) {
      if (reduce) { FX.toast("knock knock"); return; }
      if (typeof x !== "number") { x = window.innerWidth / 2; y = window.innerHeight / 2; }
      var r = document.createElement("div");
      r.className = "egg-ripple";
      r.style.left = x + "px";
      r.style.top = y + "px";
      document.body.appendChild(r);
      setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 800);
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
          setTimeout(function () { el.classList.remove(cls); }, ms || 950);
        })(els[i]);
      }
    },

    cursorSparkle: function (ms) {
      if (reduce) { FX.toast("✦"); return; }
      var last = 0;
      function onMove(e) {
        var now = Date.now();
        if (now - last < 55) return;
        last = now;
        piece(pick(["✦", "·", "✧"]), "egg-fade", "left:" + (e.clientX + (Math.random() * 10 - 5)) + "px;top:" + (e.clientY + (Math.random() * 10 - 5)) + "px;font-size:11px;color:#fde68a;", 760);
      }
      document.addEventListener("pointermove", onMove, { passive: true });
      setTimeout(function () { document.removeEventListener("pointermove", onMove); }, ms || 2600);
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
  function selOf(ctx, sel) {
    if (ctx && ctx.el) return ctx.el;
    var el = document.querySelector(sel);
    return el || null;
  }

  /* ---------- The extras (100) ---------- */
  var EGGS = [
    // Typed words (outside form fields)
    { id: "word-fynx", t: "type", seq: "fynx", run: function () { FX.ghost("FYNX", "you typed the name"); FX.centerBurst(["✦", "◆", "⚡"], 12, "#c4b5fd"); } },
    { id: "word-klyro", t: "type", seq: "klyro", run: function () { FX.ghost("klyro", "a name with weight"); FX.centerBurst(["✦", "✧"], 10, "#93c5fd"); } },
    { id: "word-axion", t: "type", seq: "axion", run: function () { FX.toast("axion spark", "⚡"); FX.centerBurst(["⚡", "✦"], 14, "#60a5fa"); } },
    { id: "word-lobby", t: "type", seq: "lobby", run: function () { FX.ghost("lobby open", "take a seat"); } },
    { id: "word-podium", t: "type", seq: "podium", run: function () { FX.rise(["🥇", "🥈", "🥉"], 6); FX.toast("top three"); } },
    { id: "word-nitro", t: "type", seq: "nitro", run: function () { FX.toast("nitro boost", "💨"); FX.centerBurst(["✦", "◆", "·"], 16, "#fb923c"); FX.cursorSparkle(1400); } },
    { id: "word-turbo", t: "type", seq: "turbo", run: function () { FX.pulse(".brand-logo, .brand-name", "egg-wobble", 950); FX.toast("turbo"); } },
    { id: "word-drift", t: "type", seq: "drift", run: function () { FX.toast("drift...", "〜"); FX.centerBurst(["〜", "✦"], 10, "#c4b5fd"); } },
    { id: "word-clutch", t: "type", seq: "clutch", run: function () { FX.ghost("CLUTCH", "one versus many"); FX.flash("rgba(196,181,253,.28)"); } },
    { id: "word-ace", t: "type", seq: "ace", run: function () { FX.toast("ace"); FX.centerBurst(["♠", "✦", "♣"], 10, "#fff"); } },
    { id: "word-gg", t: "type", seq: "gg", run: function () { FX.toast("gg wp", "◆"); } },
    { id: "word-wp", t: "type", seq: "wp", run: function () { FX.toast("well played"); } },
    { id: "word-ggwp", t: "type", seq: "ggwp", run: function () { FX.confetti(26); FX.toast("good game, well played"); } },
    { id: "word-ez", t: "type", seq: "ez", run: function () { FX.ghost("ez", "too easy"); } },
    { id: "word-owned", t: "type", seq: "owned", run: function () { FX.pulse("body", "egg-shake", 480); FX.toast("owned"); } },
    { id: "word-legend", t: "type", seq: "legend", run: function () { FX.starfield(); FX.toast("legend status"); } },
    { id: "word-champion", t: "type", seq: "champion", run: function () { FX.confetti(42); FX.ghost("CHAMPION"); } },
    { id: "word-arcade", t: "type", seq: "arcade", run: function () { FX.rain(["🪙", "✦", "🪙"], 8, { dur: 2200 }); FX.toast("insert coin"); } },
    { id: "word-pixel", t: "type", seq: "pixel", run: function () { FX.centerBurst(["■", "□", "▪", "▫"], 16, "#fbbf24"); FX.toast("8-bit mode"); } },
    { id: "word-combo", t: "type", seq: "combo", run: function () { FX.centerBurst(["×2", "×3", "×4", "✦"], 10, "#f472b6"); FX.toast("combo!"); } },
    { id: "word-streak", t: "type", seq: "streak", run: function () { FX.rise(["🔥", "✦"], 8); FX.toast("streak alive"); } },
    { id: "word-spark", t: "type", seq: "spark", run: function () { FX.centerBurst(["✦", "✧", "·"], 16, "#fde68a"); FX.toast("spark"); } },
    { id: "word-moon", t: "type", seq: "moon", run: function () { FX.rain(["🌙", "✦"], 6, { dur: 3200 }); FX.toast("good night"); } },
    { id: "word-star", t: "type", seq: "star", run: function () { FX.starfield(); FX.toast("wish granted"); } },
    { id: "word-magic", t: "type", seq: "magic", run: function () { FX.confetti(18); FX.toast("✨"); } },
    { id: "word-secret", t: "type", seq: "secret", run: function () { FX.ghost("secret", "you found a word"); } },
    { id: "word-hello", t: "type", seq: "hello", run: function () { FX.toast("hello there"); } },
    { id: "word-boo", t: "type", seq: "boo", run: function () { FX.ghost("boo", "did I scare you?"); FX.flash("rgba(255,255,255,.15)"); } },
    { id: "word-meow", t: "type", seq: "meow", run: function () { FX.toast("meow", "🐾"); FX.rise(["🐾", "✦"], 5); } },
    { id: "word-woof", t: "type", seq: "woof", run: function () { FX.toast("woof", "🐾"); } },

    // Typed number codes
    { id: "num-1337", t: "type", seq: "1337", run: function () { FX.ghost("1337", "l33t"); FX.centerBurst(["1", "3", "7", "✦"], 12, "#86efac"); } },
    { id: "num-404", t: "type", seq: "404", run: function () { FX.ghost("404", "not all who wander are lost"); } },
    { id: "num-360", t: "type", seq: "360", run: function () { FX.pulse(".coin-icon", "egg-spin", 900); FX.ghost("360", "full circle"); } },
    { id: "num-777", t: "type", seq: "777", run: function () { FX.confetti(28); FX.ghost("777"); } },
    { id: "num-42", t: "type", seq: "42", run: function () { FX.ghost("42", "the answer"); } },

    // Key combos
    { id: "keys-konami", t: "keys", keys: ["arrowup", "arrowup", "arrowdown", "arrowdown", "arrowleft", "arrowright", "arrowleft", "arrowright", "b", "a"], run: function () { FX.confetti(50); FX.pulse(".site-header", "egg-hue", 1600); FX.ghost("↑↑↓↓←→←→BA", "old code, new trick"); } },
    { id: "combo-ctrl-shift-f", t: "combo", ctrl: true, shift: true, key: "f", run: function () { FX.pulse(".brand-logo", "egg-glow", 1500); FX.toast("FYNX mode"); } },
    { id: "combo-ctrl-shift-k", t: "combo", ctrl: true, shift: true, key: "k", run: function () { FX.toast("klyro unlocked", "◆"); FX.centerBurst(["K", "✦"], 8, "#93c5fd"); } },
    { id: "combo-ctrl-shift-e", t: "combo", ctrl: true, shift: true, key: "e", run: function () { FX.matrix(); } },
    { id: "combo-alt-shift-g", t: "combo", alt: true, shift: true, key: "g", run: function () { FX.rain(["🪙", "✦"], 12, { dur: 2200 }); FX.toast("golden touch"); } },
    { id: "combo-alt-shift-p", t: "combo", alt: true, shift: true, key: "p", run: function () { FX.confetti(20); FX.toast("party mode"); } },

    // Clicks and taps on quiet parts of the page
    { id: "click-h1-3", t: "click", sel: "h1", n: 3, run: tapBurst(["✦", "◆"], 8, "#c4b5fd") },
    { id: "click-h1-7", t: "click", sel: "h1", n: 7, run: function () { FX.ghost("nice rhythm", "keep tapping"); } },
    { id: "click-h1-12", t: "click", sel: "h1", n: 12, run: function () { FX.confetti(32); FX.ghost("TITLE MASTER"); } },
    { id: "click-h2-4", t: "click", sel: "h2", n: 4, run: function () { FX.pulse("h2", "egg-wobble", 950); } },
    { id: "click-h2-9", t: "click", sel: "h2", n: 9, run: function () { FX.rise(["✦", "✧", "⋆"], 9); } },
    { id: "click-h2-15", t: "click", sel: "h2", n: 15, run: function () { FX.starfield(); FX.toast("heading hunter"); } },
    { id: "click-year-3", t: "click", sel: "#year", n: 3, run: function () { FX.toast("time flies"); } },
    { id: "click-year-8", t: "click", sel: "#year", n: 8, run: function () { FX.comet(); FX.toast("another lap around the sun"); } },
    { id: "click-coin-4", t: "click", sel: ".coin-icon", n: 4, run: function () { FX.pulse(".coin-icon", "egg-spin", 900); FX.toast("coin flip"); } },
    { id: "click-coin-8", t: "click", sel: ".coin-icon", n: 8, run: function () { FX.rain(["🪙", "✦"], 12, { dur: 2100 }); FX.toast("ka-ching"); } },
    { id: "click-pass-4", t: "click", sel: ".pass", n: 4, run: function () { FX.pulse(".pass", "egg-glow", 1600); FX.toast("shiny pass"); } },
    { id: "click-pass-8", t: "click", sel: ".pass", n: 8, run: function () { FX.pulse(".pass", "egg-hue", 1500); FX.confetti(20); } },
    { id: "click-avatar-4", t: "click", sel: ".avatar", n: 4, run: function () { FX.pulse(".avatar", "egg-wobble", 950); FX.toast("hello you"); } },
    { id: "click-avatar-8", t: "click", sel: ".avatar", n: 8, run: tapBurst(["✦", "✧"], 9, "#f9a8d4") },
    { id: "click-body-5", t: "click", sel: "body", n: 5, run: function (ctx) { if (atPoint(ctx)) FX.ripple(ctx.x, ctx.y); FX.toast("knock knock"); } },
    { id: "click-body-10", t: "click", sel: "body", n: 10, run: function () { FX.starfield(); } },
    { id: "click-body-20", t: "click", sel: "body", n: 20, run: function () { FX.ghost("still here?", "the quiet door opened"); } },
    { id: "click-panel-3", t: "click", sel: ".panel-blank", n: 3, run: function (ctx) { var el = selOf(ctx, ".panel"); if (el) FX.pulse(el, "egg-glow", 1500); } },
    { id: "click-panel-7", t: "click", sel: ".panel-blank", n: 7, run: function (ctx) { if (atPoint(ctx)) FX.burst(ctx.x, ctx.y, ["✦", "·"], 8, "#c4b5fd"); FX.toast("panel whisper"); } },
    { id: "click-sectitle-4", t: "click", sel: ".sec-title", n: 4, run: function () { FX.pulse(".sec-title", "egg-wobble", 950); FX.toast("section surfing"); } },
    { id: "click-card-4", t: "click", sel: ".club-card-blank", n: 4, run: function () { FX.confetti(16); FX.toast("club spirit"); } },
    { id: "click-fyplus-4", t: "click", sel: ".fyplus-tag", n: 4, run: function () { FX.rain(["👑", "✦"], 6, { dur: 2000 }); FX.toast("golden"); } },

    // Double clicks
    { id: "dbl-h1", t: "dblclick", sel: "h1", run: function (ctx) { if (atPoint(ctx)) FX.burst(ctx.x, ctx.y, ["■", "□", "✦"], 12, "#fde68a"); FX.ghost("double", "one more time"); } },
    { id: "dbl-h2", t: "dblclick", sel: "h2", run: function () { FX.comet(); FX.toast("double vision"); } },
    { id: "dbl-pass", t: "dblclick", sel: ".pass", run: function () { FX.pulse(".pass", "egg-hue", 1500); FX.starfield(); } },
    { id: "dbl-avatar", t: "dblclick", sel: ".avatar", run: function () { FX.rise(["💜", "✦"], 8); FX.toast("hi twice"); } },

    // Long press and swipes (phones)
    { id: "hold-h1", t: "hold", sel: "h1", ms: 650, run: function () { FX.ghost("patience", "you held on"); } },
    { id: "hold-coin", t: "hold", sel: ".coin-icon", ms: 650, run: function () { FX.pulse(".coin-icon", "egg-spin", 900); FX.toast("saved for later"); } },
    { id: "swipe-down", t: "swipe", dir: "down", run: function () { FX.toast("pulling the sky"); FX.comet(); } },
    { id: "swipe-up", t: "swipe", dir: "up", run: function () { FX.rise(["○", "◌", "✦"], 10); FX.toast("up we go"); } },

    // Hover
    { id: "hover-logo", t: "hover", sel: ".brand-logo", ms: 1600, run: function () { FX.pulse(".brand-logo", "egg-glow", 1400); FX.toast("logo says hi"); } },
    { id: "hover-coin", t: "hover", sel: ".coin-icon", ms: 1400, run: function () { FX.pulse(".coin-icon", "egg-spin", 900); FX.toast("coin noticed you"); } },
    { id: "hover-pass", t: "hover", sel: ".pass", ms: 1800, run: function () { FX.pulse(".pass", "egg-glow", 1400); FX.toast("warm..."); } },
    { id: "hover-avatar", t: "hover", sel: ".avatar", ms: 1400, run: function () { FX.pulse(".avatar", "egg-wobble", 950); FX.toast("hi!"); } },

    // Right click, selection and copy
    { id: "right-h1", t: "rightclick", sel: "h1", run: function () { FX.ghost("context", "the menu is a suggestion"); } },
    { id: "right-coin", t: "rightclick", sel: ".coin-icon", run: function () { FX.toast("no shortcuts, just coins"); } },
    { id: "select-fynx", t: "select", word: "fynx", run: function () { FX.centerBurst(["✦", "◆"], 10, "#c4b5fd"); FX.toast("selected: FYNX"); } },
    { id: "select-esports", t: "select", word: "esports", run: function () { FX.comet(); FX.toast("selected: Esports"); } },
    { id: "copy-any", t: "copy", run: function () { FX.toast("copycat", "◆"); FX.centerBurst(["✦", "·"], 6, "#93c5fd"); } },

    // Scroll and resize
    { id: "scroll-roundtrip", t: "scrollTopAfterBottom", run: function () { FX.ghost("back to the top", "like a boss"); } },
    { id: "scroll-bottom2", t: "scrollBottomTwice", run: function () { FX.toast("you really like the bottom"); FX.ripple(window.innerWidth / 2, window.innerHeight - 70); } },
    { id: "scroll-fast", t: "scrollFast", run: function () { FX.centerBurst(["✦", "·", "✧"], 12, "#93c5fd"); FX.toast("wheee"); } },
    { id: "resize-twice", t: "resizeTwice", run: function () { FX.toast("wiggle room"); FX.pulse(".site-header", "egg-wobble", 950); } },

    // Idle, tabs and time on page
    { id: "idle-60", t: "idle", ms: 60000, once: true, run: function () { FX.ghost("...", "did you fall asleep?"); } },
    { id: "idle-180", t: "idle", ms: 180000, once: true, run: function () { FX.comet(); FX.toast("the stars kept you company"); } },
    { id: "tab-back", t: "blurFocus", run: function () { FX.toast("welcome back"); } },
    { id: "tab-away", t: "hidden", ms: 15000, run: function () { FX.toast("missed you"); FX.starfield(); } },
    { id: "stay-5min", t: "timer", ms: 300000, run: function () { FX.ghost("5 minutes", "thanks for staying"); } },

    // Dates and times
    { id: "date-christmas", t: "date", once: true, test: function (d) { return d.getMonth() === 11 && d.getDate() === 25; }, run: function () { FX.rain(["❄", "✦"], 22, { dur: 3600 }); FX.toast("merry everything"); } },
    { id: "date-halloween", t: "date", once: true, test: function (d) { return d.getMonth() === 9 && d.getDate() === 31; }, run: function () { FX.rain(["🎃", "🦇", "✦"], 12, { dur: 2600 }); FX.toast("boo season"); } },
    { id: "date-newyear", t: "date", once: true, test: function (d) { return d.getMonth() === 0 && d.getDate() === 1; }, run: function () { FX.confetti(44); FX.ghost("happy new year"); } },
    { id: "date-friday13", t: "date", once: true, test: function (d) { return d.getDay() === 5 && d.getDate() === 13; }, run: function () { FX.ghost("Friday the 13th", "lucky you"); FX.flash("rgba(0,0,0,.35)"); } },
    { id: "date-pi", t: "date", once: true, test: function (d) { return d.getMonth() === 2 && d.getDate() === 14; }, run: function () { FX.ghost("π", "3.14159..."); } },
    { id: "date-420", t: "date", once: true, test: function (d) { return d.getHours() === 4 && d.getMinutes() === 20; }, run: function () { FX.ghost("4:20", "the clock is kind today"); } },

    // URL parameters
    { id: "query-fynx", t: "query", key: "fynx", val: "1", run: function () { FX.pulse(".site-header", "egg-hue", 1600); FX.ghost("hello, insider"); } },
    { id: "query-party", t: "query", key: "party", val: "1", run: function () { FX.confetti(56); FX.rain(["✦", "◆", "●"], 16, { dur: 2200 }); FX.toast("party mode"); } },

    // Console names
    { id: "console-fynx", t: "console", name: "fynx", run: function () { FX.confetti(30); FX.ghost("FYNX", "found in the console"); } },
    { id: "console-klyro", t: "console", name: "klyro", run: function () { FX.toast("klyro from the console"); FX.centerBurst(["K", "✦"], 10, "#93c5fd"); } },

    // A rare quiet one
    { id: "random-comet", t: "random", chance: 1 / 80, run: function () { FX.comet(); } }
  ];

  /* ---------- Engine ---------- */
  var fired = {};        // egg id -> last run time (ms)
  var onceDone = {};     // egg id -> true for eggs that show one time per page load
  var byId = {};
  for (var i = 0; i < EGGS.length; i++) byId[EGGS[i].id] = EGGS[i];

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

  // Keyboard: typed words, number codes, the old code and modifier combos.
  (function initKeys() {
    var typed = "";
    var hist = [];
    document.addEventListener("keydown", function (e) {
      if (isField(e.target) || e.isComposing) return;
      var k = String(e.key || "").toLowerCase();
      var i, egg;

      // Modifier combos.
      for (i = 0; i < EGGS.length; i++) {
        egg = EGGS[i];
        if (egg.t !== "combo") continue;
        if (k !== egg.key) continue;
        if (!!e.ctrlKey !== !!egg.ctrl || !!e.metaKey || !!e.altKey !== !!egg.alt || !!e.shiftKey !== !!egg.shift) continue;
        fire(egg);
      }

      // Sequence keys (arrows and letters).
      if (k.indexOf("arrow") === 0 || k.length === 1) {
        hist.push(k);
        if (hist.length > 12) hist.shift();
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

      // Typed letters and numbers.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k.length === 1 && /[a-z0-9]/.test(k)) {
        typed = (typed + k).slice(-20);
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

  // Clicks and taps on quiet areas.
  (function initClicks() {
    var counts = {};
    function matched(t, sel) {
      if (!t || !t.classList) return false;
      if (sel === "body") return t === document.body || t === document.documentElement;
      if (sel === ".panel-blank") return t.classList.contains("panel");
      if (sel === ".club-card-blank") return t.classList.contains("club-card");
      return !!(t.closest && t.closest(sel));
    }
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (isInteractive(t)) return;
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t !== "click") continue;
        if (!matched(t, egg.sel)) continue;
        counts[egg.id] = (counts[egg.id] || 0) + 1;
        if (counts[egg.id] >= egg.n) {
          counts[egg.id] = 0;
          fire(egg, { el: (egg.sel === "body" || egg.sel === ".panel-blank" || egg.sel === ".club-card-blank") ? t : (t.closest ? t.closest(egg.sel) : null) || t, x: e.clientX, y: e.clientY });
        }
      }
    }, false);

    document.addEventListener("dblclick", function (e) {
      var t = e.target;
      if (isInteractive(t) || !t || !t.closest) return;
      for (var i = 0; i < EGGS.length; i++) {
        var egg = EGGS[i];
        if (egg.t !== "dblclick") continue;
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

  // Quick back-and-forth flicks on touch screens (not a normal page scroll).
  (function initSwipe() {
    var start = null;
    var lastDir = "";
    var lastAt = 0;
    document.addEventListener("touchstart", function (e) {
      if (e.touches && e.touches.length === 1) {
        start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
      } else {
        start = null;
      }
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

  // Hover hold.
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

  // Selecting a special word.
  (function initSelection() {
    var timer = null;
    document.addEventListener("selectionchange", function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var s = "";
        try { s = String(window.getSelection ? window.getSelection() : ""); } catch (err) {}
        if (!s || s.length > 200) return;
        var low = s.toLowerCase();
        for (var i = 0; i < EGGS.length; i++) {
          var egg = EGGS[i];
          if (egg.t !== "select") continue;
          if (low.indexOf(egg.word) === -1) continue;
          if (fired[egg.id] && Date.now() - fired[egg.id] < 5000) continue;
          fire(egg);
        }
      }, 380);
    });
  })();

  // Copy (the normal copy still works).
  document.addEventListener("copy", function () {
    var s = "";
    try { s = String(window.getSelection ? window.getSelection() : ""); } catch (err) {}
    if (!s) return;
    for (var i = 0; i < EGGS.length; i++) {
      if (EGGS[i].t === "copy") fire(EGGS[i]);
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
    // Two quick width changes in a row (for example turning the phone twice).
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

    var blurAt = 0;
    window.addEventListener("blur", function () { blurAt = Date.now(); });
    window.addEventListener("focus", function () {
      if (blurAt && Date.now() - blurAt < 6000) {
        for (var i = 0; i < EGGS.length; i++) if (EGGS[i].t === "blurFocus") fire(EGGS[i]);
      }
      blurAt = 0;
    });

    var hiddenAt = 0;
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt) {
        var away = Date.now() - hiddenAt;
        hiddenAt = 0;
        if (away >= 15000) {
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

  // URL parameters: ?fynx=1 and ?party=1.
  (function initQuery() {
    var params;
    try { params = new URLSearchParams(window.location.search || ""); } catch (err) { return; }
    for (var i = 0; i < EGGS.length; i++) {
      var egg = EGGS[i];
      if (egg.t !== "query") continue;
      if (params.get(egg.key) === egg.val) fire(egg);
    }
  })();

  // Console names: fynx() and klyro(). Hidden from normal page use.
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
