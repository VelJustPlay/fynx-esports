// FYNX hidden New Year surprise.
// Loaded by js/ui.js on every page. The first find gives 2000 bonus coins to a signed-in member, once.
// Later finds show only the animation. The bonus coins are not in the leaderboard.
(function () {
  "use strict";
  if (window.__fynxNewYear) return;
  window.__fynxNewYear = true;

  var TRIGGER = "fireworks" + "2027";
  // The surprise ends at 12:00 (noon) UTC+1 on 2 January 2027. After that, it is gone.
  var END_AT = Date.UTC(2027, 0, 2, 11, 0, 0);
  function isOver() {
    return Date.now() >= END_AT;
  }
  var active = false;
  var reduce = false;
  try {
    reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  } catch (err) {}

  var css = [
    "#fxnyLayer { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden; }",
    ".fxny-glow { position: absolute; inset: -10%; opacity: 0; background: radial-gradient(58% 52% at 50% 42%, rgba(124, 92, 255, .3), transparent 66%), radial-gradient(46% 42% at 18% 78%, rgba(34, 211, 238, .14), transparent 70%), radial-gradient(46% 42% at 84% 70%, rgba(251, 191, 36, .14), transparent 70%); animation: fxnyGlow 8.2s ease both; }",
    "@keyframes fxnyGlow { 0%, 100% { opacity: 0; } 16%, 76% { opacity: 1; } }",
    ".fxny-canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100%; }",
    ".fxny-vignette { position: absolute; inset: 0; opacity: 0; background: radial-gradient(96% 86% at 50% 44%, transparent 48%, rgba(4, 3, 14, .68) 100%); animation: fxnyVig 8.2s ease both; }",
    "@keyframes fxnyVig { 0%, 100% { opacity: 0; } 18%, 78% { opacity: 1; } }",
    ".fxny-confetti { position: absolute; top: -4vh; width: 7px; height: 12px; border-radius: 2px; pointer-events: none; opacity: 0; will-change: transform, opacity; animation: fxnyConfetti var(--dur, 3s) cubic-bezier(.25, .6, .4, 1) var(--del, 0s) both; box-shadow: 0 0 8px currentColor; }",
    "@keyframes fxnyConfetti { 0% { transform: translate3d(0, -6vh, 0) rotate3d(1, 1, .4, 0deg) scale(.8); opacity: 0; } 8% { opacity: 1; } 100% { transform: translate3d(var(--drift, 0px), 112vh, 0) rotate3d(1, .5, 1, calc(var(--spin, 720deg) + 360deg)) scale(.92); opacity: 0; } }",
    ".fxny-title { position: absolute; left: 50%; top: 43%; z-index: 3; width: min(92vw, 920px); padding: 0 12px; text-align: center; opacity: 0; transform: translate(-50%, -50%); animation: fxnyTitle 7s cubic-bezier(.2, .8, .2, 1) .85s both; }",
    ".fxny-title::before { content: ''; position: absolute; inset: -36% -20%; z-index: -1; background: radial-gradient(50% 50% at 50% 50%, rgba(8, 6, 20, .86), rgba(8, 6, 20, .48) 56%, transparent 80%); filter: blur(16px); }",
    ".fxny-main { font-family: Rajdhani, Inter, system-ui, sans-serif; font-weight: 700; font-size: clamp(2.4rem, 7.6vw, 5.4rem); line-height: .95; letter-spacing: -.01em; background: linear-gradient(100deg, #fff 0%, #fde68a 26%, #c4b5fd 58%, #fff 100%); background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 26px rgba(167, 139, 250, .55)) drop-shadow(0 4px 18px rgba(0, 0, 0, .6)); animation: fxnyShine 5.4s ease both; }",
    ".fxny-year { display: block; margin-top: 4px; font-family: Rajdhani, Inter, system-ui, sans-serif; font-weight: 700; font-size: clamp(3.2rem, 12.5vw, 8.8rem); line-height: .86; letter-spacing: .06em; background: linear-gradient(180deg, #fffbe8 0%, #fcd34d 42%, #f59e0b 70%, #fde68a 100%); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 32px rgba(251, 191, 36, .5)) drop-shadow(0 6px 20px rgba(0, 0, 0, .65)); }",
    ".fxny-sub { margin-top: 16px; font-family: Inter, system-ui, sans-serif; font-size: clamp(.82rem, 1.6vw, 1rem); font-weight: 600; letter-spacing: .08em; color: rgba(245, 243, 255, .9); text-shadow: 0 2px 12px rgba(0, 0, 0, .75); }",
    ".fxny-reward { display: inline-block; margin-top: 12px; padding: 6px 14px; border-radius: 999px; border: 1px solid rgba(253, 230, 138, .55); background: rgba(20, 16, 36, .82); color: #fde68a; font-family: Inter, system-ui, sans-serif; font-size: clamp(.82rem, 1.6vw, .98rem); font-weight: 700; letter-spacing: .06em; box-shadow: 0 0 22px rgba(251, 191, 36, .35); opacity: 0; transform: translateY(8px) scale(.94); transition: opacity .35s ease, transform .35s cubic-bezier(.2, .8, .2, 1); }",
    ".fxny-reward.show { opacity: 1; transform: none; }",
    ".fxny-hint-wrap { flex: 1 1 100%; order: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0; }",
    ".fxny-hint { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; padding: 0; border-radius: 50%; border: 1px solid rgba(253, 230, 138, .3); background: linear-gradient(180deg, rgba(253, 230, 138, .12), rgba(124, 92, 255, .12)); color: #fde68a; font: inherit; cursor: pointer; box-shadow: inset 0 1px 0 rgba(255, 255, 255, .14), 0 6px 16px -10px rgba(124, 92, 255, .8); transition: color .16s ease, border-color .16s ease, background .16s ease, box-shadow .16s ease, transform .16s ease; }",
    ".fxny-hint:hover, .fxny-hint:focus-visible { color: #fff; border-color: rgba(253, 230, 138, .65); background: linear-gradient(180deg, rgba(253, 230, 138, .22), rgba(124, 92, 255, .22)); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .2), 0 0 18px rgba(251, 191, 36, .35); transform: translateY(-1px); }",
    ".fxny-hint:focus-visible { outline: 2px solid #a78bfa; outline-offset: 3px; }",
    ".fxny-hint svg { display: block; width: 17px; height: 17px; }",
    ".fxny-hint-form { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }",
    ".fxny-hint-form[hidden] { display: none; }",
    ".fxny-hint-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }",
    ".fxny-hint-input { width: 150px; max-width: 48vw; padding: 5px 9px; border-radius: 9px; border: 1px solid rgba(167, 139, 250, .38); background: rgba(18, 16, 32, .85); color: #f5f3ff; font: inherit; font-size: .82rem; }",
    ".fxny-hint-input:focus { outline: 2px solid rgba(167, 139, 250, .7); outline-offset: 1px; }",
    ".fxny-hint-go { padding: 5px 12px; border-radius: 9px; border: 1px solid rgba(167, 139, 250, .42); background: rgba(124, 92, 255, .28); color: #fff; font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }",
    ".fxny-hint-go:hover { background: rgba(124, 92, 255, .44); }",
    ".fxny-hint-msg { color: #f9a8d4; font-size: .78rem; }",
    ".fxny-title::after { content: ''; display: block; width: 130px; height: 1px; margin: 18px auto 0; background: linear-gradient(90deg, transparent, rgba(253, 230, 138, .9), transparent); box-shadow: 0 0 16px rgba(253, 230, 138, .75); }",
    "@keyframes fxnyTitle { 0% { opacity: 0; transform: translate(-50%, -44%) scale(.92); filter: blur(8px); } 10%, 79% { opacity: 1; transform: translate(-50%, -50%) scale(1); filter: blur(0); } 100% { opacity: 0; transform: translate(-50%, -54%) scale(1.03); filter: blur(4px); } }",
    "@keyframes fxnyShine { 0% { background-position: 0% 50%; } 100% { background-position: 100% 50%; } }",
    "@media (prefers-reduced-motion: reduce) { .fxny-glow, .fxny-vignette { animation: none; opacity: .85; } .fxny-title { animation: none; opacity: 1; filter: none; } .fxny-main { animation: none; } .fxny-reward { transition: none; } .fxny-confetti { display: none; } }"
  ].join("\n");

  function addStyles() {
    if (document.getElementById("fxnyStyles")) return;
    var st = document.createElement("style");
    st.id = "fxnyStyles";
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  // The burst plan: when to launch, where, and which colours to use.
  var SHOW = [
    { at: 0.10, x: 0.50, y: 0.30, pal: ["#fcd34d", "#fff7d6", "#a78bfa"], ring: true, speed: 245, count: 86 },
    { at: 0.60, x: 0.26, y: 0.34, pal: ["#a78bfa", "#c4b5fd", "#67e8f9"], speed: 225, count: 72 },
    { at: 1.14, x: 0.74, y: 0.27, pal: ["#f9a8d4", "#fcd34d", "#fff"], speed: 230, count: 76 },
    { at: 1.82, x: 0.40, y: 0.21, pal: ["#67e8f9", "#bae6fd", "#fff"], ring: true, speed: 250, count: 80 },
    { at: 2.50, x: 0.63, y: 0.36, pal: ["#fcd34d", "#fff7d6", "#f9a8d4"], speed: 235, count: 82 },
    { at: 3.20, x: 0.22, y: 0.26, pal: ["#a78bfa", "#f0abfc", "#fff"], ring: true, speed: 240, count: 74 },
    { at: 3.88, x: 0.80, y: 0.31, pal: ["#fcd34d", "#67e8f9", "#fff"], speed: 240, count: 82 },
    { at: 4.56, x: 0.50, y: 0.23, pal: ["#fcd34d", "#fffbe8", "#a78bfa"], ring: true, speed: 280, count: 104, big: true },
    { at: 4.78, x: 0.33, y: 0.36, pal: ["#f9a8d4", "#fcd34d", "#fff"], speed: 240, count: 82 },
    { at: 5.00, x: 0.67, y: 0.34, pal: ["#67e8f9", "#bae6fd", "#fff"], ring: true, speed: 260, count: 90 },
    { at: 5.84, x: 0.42, y: 0.28, pal: ["#fcd34d", "#a78bfa", "#fffbe8"], speed: 250, count: 86 },
    { at: 6.22, x: 0.60, y: 0.23, pal: ["#fffbe8", "#fcd34d", "#f9a8d4"], ring: true, speed: 290, count: 100, big: true }
  ];
  var CONFETTI = ["#fcd34d", "#a78bfa", "#f9a8d4", "#67e8f9", "#6ee7b7", "#ffffff"];

  // Hidden trigger: type fireworks2027 outside a form field.
  // Spaces and capitals do not matter. A small hint in the footer also opens a form for phones.
  var typed = "";
  function matchesTrigger(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9]/g, "") === TRIGGER;
  }
  (function initTrigger() {
    document.addEventListener("keydown", function (e) {
      if (active || isOver() || e.isComposing) return;
      var t = e.target;
      if (t) {
        var tag = (t.tagName || "").toUpperCase();
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable) return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = String(e.key || "").toLowerCase();
      if (k.length !== 1) {
        if (k === "enter" || k === "escape" || k === "backspace" || k === "tab") typed = "";
        return;
      }
      if (!/^[a-z0-9]$/.test(k)) return;
      typed = (typed + k).slice(-24);
      if (typed.slice(-TRIGGER.length) === TRIGGER) {
        typed = "";
        launch();
      }
    }, true);
  })();

  // Footer hint. The small note tells the secret and opens a one-line form, so phones can find it too.
  (function initHint() {
    function addHint() {
      // After the end time, the surprise is gone: no hint, no trigger, no show.
      if (isOver()) return;
      // Only member pages show the surprise. Login and public pages stay clean.
      if (!document.getElementById("dashMain") && !document.getElementById("chatMain")) return;
      var footer = document.querySelector(".site-footer .footer-inner");
      if (!footer || document.getElementById("fxnyHint")) return;
      addStyles();
      var wrap = document.createElement("div");
      wrap.className = "fxny-hint-wrap";
      wrap.innerHTML =
        '<button type="button" class="fxny-hint" id="fxnyHint" aria-expanded="false" aria-controls="fxnyHintForm" aria-label="New Year surprise" title="New Year surprise">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.8 2.8M16.2 16.2L19 19M19 5l-2.8 2.8M7.8 16.2L5 19"/><circle cx="12" cy="12" r="2.2"/></svg>' +
        '</button>' +
        '<form class="fxny-hint-form" id="fxnyHintForm" hidden novalidate>' +
          '<label class="fxny-hint-label" for="fxnyHintInput">New Year secret: type fireworks and the year</label>' +
          '<input class="fxny-hint-input" id="fxnyHintInput" type="text" maxlength="40" autocomplete="off" placeholder="fireworks + the year">' +
          '<button class="fxny-hint-go" type="submit">Go</button>' +
          '<span class="fxny-hint-msg" id="fxnyHintMsg" role="status"></span>' +
        '</form>';
      footer.appendChild(wrap);
      var btn = wrap.querySelector("#fxnyHint");
      var form = wrap.querySelector("#fxnyHintForm");
      var input = wrap.querySelector("#fxnyHintInput");
      var msg = wrap.querySelector("#fxnyHintMsg");
      btn.addEventListener("click", function () {
        var open = form.hidden;
        form.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
        msg.textContent = "";
        if (open) {
          try { input.focus({ preventScroll: true }); } catch (err) { input.focus(); }
        }
      });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (matchesTrigger(input.value)) {
          form.hidden = true;
          btn.setAttribute("aria-expanded", "false");
          input.value = "";
          msg.textContent = "";
          launch();
        } else {
          msg.textContent = "Not quite. Type: fireworks + the year.";
        }
      });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addHint);
    else addHint();
  })();

  function launch() {
    if (active || isOver()) return;
    active = true;
    addStyles();

    var layer = document.createElement("div");
    layer.id = "fxnyLayer";
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML =
      '<div class="fxny-glow"></div>' +
      (reduce ? "" : '<canvas class="fxny-canvas"></canvas>') +
      '<div class="fxny-vignette"></div>' +
      '<div class="fxny-title">' +
        '<div class="fxny-main">Happy New Year</div>' +
        '<span class="fxny-year">2027</span>' +
        '<div class="fxny-sub">from FYNX Esports</div>' +
      '</div>';
    (document.body || document.documentElement).appendChild(layer);
    claimReward(layer);

    var timers = [];
    var raf = 0;
    var cleanup = function () {
      for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      active = false;
    };

    if (reduce) {
      timers.push(setTimeout(cleanup, 5200));
      return;
    }

    // Confetti slips glide down over the whole show.
    for (var c = 0; c < 48; c++) {
      var slip = document.createElement("i");
      slip.className = "fxny-confetti";
      var col = pick(CONFETTI);
      var dur = 2.9 + Math.random() * 1.5;
      var del = 0.7 + Math.random() * 4.4;
      slip.style.cssText = "left:" + (Math.random() * 100).toFixed(2) + "vw;background:" + col + ";color:" + col +
        ";--drift:" + ((Math.random() * 190) - 95).toFixed(0) + "px;--spin:" + ((Math.random() * 540) | 0) +
        "deg;--dur:" + dur.toFixed(2) + "s;--del:" + del.toFixed(2) + "s;" +
        (Math.random() < 0.32 ? "width:5px;height:5px;border-radius:50%;" : "");
      layer.appendChild(slip);
    }

    var canvas = layer.querySelector(".fxny-canvas");
    var ctx = canvas.getContext("2d");
    var w = 0, h = 0, dpr = 1;
    function sizeCanvas() {
      w = window.innerWidth || document.documentElement.clientWidth || 1;
      h = window.innerHeight || document.documentElement.clientHeight || 1;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function onResize() { sizeCanvas(); }
    sizeCanvas();
    window.addEventListener("resize", onResize);

    var particles = [];
    var rockets = [];
    var flashes = [];
    var elapsed = 0;
    var last = 0;
    var nextShow = 0;
    var TAU = Math.PI * 2;

    function burst(x, y, pal, opts) {
      opts = opts || {};
      var count = opts.count || 78;
      var base = opts.speed || 240;
      for (var i = 0; i < count; i++) {
        var a = (TAU * i) / count + Math.random() * 0.35;
        var sp = opts.ring
          ? base * (0.93 + Math.random() * 0.14)
          : base * (0.2 + Math.pow(Math.random(), 0.55) * 0.92);
        particles.push({
          x: x, y: y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0,
          max: 1.25 + Math.random() * 1.15,
          size: 1.1 + Math.random() * 2.0,
          color: pick(pal),
          grav: 58 + Math.random() * 22,
          glitter: Math.random() < 0.2,
          phase: Math.random() * TAU
        });
      }
      flashes.push({ x: x, y: y, life: 0, max: 0.5, r: opts.big ? 135 : 92, color: pal[0] });
    }

    function launchRocket(plan) {
      var sx = w * plan.x + (Math.random() * 90 - 45);
      var sy = h + 16;
      rockets.push({
        sx: sx, sy: sy,
        tx: w * plan.x, ty: h * plan.y,
        x: sx, y: sy,
        t: 0,
        dur: 0.62 + Math.random() * 0.22,
        pal: plan.pal,
        ring: plan.ring,
        speed: plan.speed,
        count: plan.count,
        big: plan.big,
        color: plan.pal[0],
        px: sx, py: sy,
        spark: 0
      });
    }

    function hexA(hex, alpha) {
      var s = String(hex || "#ffffff").replace("#", "");
      if (s.length === 3) s = s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2);
      var n = parseInt(s, 16);
      return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
    }

    function frame(now) {
      if (!layer.isConnected) return;
      if (!last) last = now;
      var dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000));
      last = now;
      elapsed += dt;

      while (nextShow < SHOW.length && elapsed >= SHOW[nextShow].at) {
        launchRocket(SHOW[nextShow]);
        nextShow++;
      }

      // Fade old pixels to transparent, so particles leave soft trails over the page.
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1;
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";

      // Burst flashes.
      for (var f = flashes.length - 1; f >= 0; f--) {
        var fl = flashes[f];
        fl.life += dt;
        var fa = Math.max(0, 1 - fl.life / fl.max);
        if (fa <= 0) { flashes.splice(f, 1); continue; }
        var fr = fl.r * (0.65 + (1 - fa) * 1.4);
        var rg = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fr);
        rg.addColorStop(0, "rgba(255,255,255," + (0.55 * fa).toFixed(3) + ")");
        rg.addColorStop(0.22, hexA(fl.color, 0.32 * fa));
        rg.addColorStop(0.55, hexA(fl.color, 0.1 * fa));
        rg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 1;
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, fr, 0, TAU);
        ctx.fill();
      }

      // Rockets and their spark trail.
      for (var r = rockets.length - 1; r >= 0; r--) {
        var ro = rockets[r];
        ro.t += dt;
        var u = Math.min(1, ro.t / ro.dur);
        var e = 1 - Math.pow(1 - u, 2.1);
        ro.px = ro.x;
        ro.py = ro.y;
        ro.x = ro.sx + (ro.tx - ro.sx) * e;
        ro.y = ro.sy + (ro.ty - ro.sy) * e;

        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = "rgba(255, 246, 214, 0.75)";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(ro.px, ro.py);
        ctx.lineTo(ro.x, ro.y);
        ctx.stroke();
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = "#fffbe8";
        ctx.beginPath();
        ctx.arc(ro.x, ro.y, 2.2, 0, TAU);
        ctx.fill();

        ro.spark += dt;
        if (ro.spark > 0.018) {
          ro.spark = 0;
          particles.push({
            x: ro.x + (Math.random() * 6 - 3),
            y: ro.y + Math.random() * 6,
            vx: Math.random() * 36 - 18,
            vy: 30 + Math.random() * 55,
            life: 0,
            max: 0.32 + Math.random() * 0.22,
            size: 0.9 + Math.random() * 1.1,
            color: ro.color,
            grav: 30,
            glitter: false,
            phase: 0
          });
        }

        if (u >= 1) {
          burst(ro.tx, ro.ty, ro.pal, { count: ro.count, speed: ro.speed, ring: ro.ring, big: ro.big });
          rockets.splice(r, 1);
        }
      }

      // Firework particles.
      var drag = Math.exp(-1.15 * dt);
      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.life += dt;
        if (p.life >= p.max) { particles.splice(i, 1); continue; }
        p.vx *= drag;
        p.vy = p.vy * drag + p.grav * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < -30 || p.x > w + 30 || p.y > h + 40) { particles.splice(i, 1); continue; }

        var lifeRatio = p.life / p.max;
        var alpha = (1 - lifeRatio) * (1 - lifeRatio);
        if (p.glitter && Math.sin(p.life * 34 + p.phase) < -0.15) alpha *= 0.35;
        if (alpha <= 0.01) continue;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.65 + alpha * 0.45), 0, TAU);
        ctx.fill();

        ctx.globalAlpha = alpha * 0.22;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 3.1, 0, TAU);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }

    raf = requestAnimationFrame(frame);
    timers.push(setTimeout(cleanup, 9700));
  }

  // First find: give 2000 bonus coins, one time. The rules allow only one write of bonusCoins on the own profile.
  // A guest or a member who already got the coins sees only the animation.
  function claimReward(layer) {
    var s = document.currentScript || document.querySelector('script[src*="fx.js"]');
    if (!s || !s.src) return;
    var fbUrl = s.src.replace(/fx\.js(\?.*)?$/, "firebase.js$1");
    if (fbUrl === s.src) return;
    import(fbUrl).then(function (fb) {
      if (!fb || !fb.isConfigured || !fb.auth || !fb.db) return;
      return Promise.all([
        import("https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js"),
        import("https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js")
      ]).then(function (mods) {
        var authMod = mods[0];
        var fs = mods[1];
        var stop = authMod.onAuthStateChanged(fb.auth, function (user) {
          stop();
          if (!user || !user.emailVerified) return;
          var ref = fs.doc(fb.db, "users", user.uid);
          fs.runTransaction(fb.db, function (tx) {
            return tx.get(ref).then(function (snap) {
              if (!snap.exists()) return "none";
              var d = snap.data() || {};
              if (d.bonusCoins !== undefined) return "already";
              tx.update(ref, { bonusCoins: 2000 });
              return "granted";
            });
          }).then(function (result) {
            if (result === "granted") showReward(layer);
          }).catch(function (err) {
            // Older rules do not allow bonusCoins yet. The show still plays.
            console.warn("FYNX bonus coins not saved:", err && err.code ? err.code : err);
          });
        });
      });
    }).catch(function () {});
  }

  function showReward(layer) {
    if (!layer || !layer.isConnected) return;
    var title = layer.querySelector(".fxny-title");
    if (!title) return;
    var box = title.querySelector(".fxny-reward");
    if (!box) {
      box = document.createElement("div");
      box.className = "fxny-reward";
      title.appendChild(box);
    }
    box.textContent = "+2,000 coins added";
    box.classList.add("show");
    try { window.dispatchEvent(new CustomEvent("fynx:bonus-coins")); } catch (err) {}
  }
})();
