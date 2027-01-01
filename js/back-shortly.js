// FYNX Esports - scheduled "Back shortly" countdown page.
// Starts on 1 January 2027 at 15:00 UTC+1 (14:00 UTC).
// The countdown ends at 18:30 UTC+1 (17:30 UTC).
// At that time the page plays an unlock animation and shows the site.
// After 18:30 UTC+1 the lock never shows again, also not for VelJustPlay.
// Before then, VelJustPlay (and the site Owner account) can use the
// "Preview unlock" button to see the animation, and "Show lock" to return.
// A private link also turns the buttons on for that browser: ?owner=veljustplay
// No network calls. Only two small flags are saved in the browser storage.
(function () {
  "use strict";

  var START_AT = Date.UTC(2027, 0, 1, 14, 0, 0); // 15:00 in UTC+1
  var UNLOCK_AT = Date.UTC(2027, 0, 1, 17, 30, 0); // 18:30 in UTC+1
  var ROOT_ID = "fxBackShortly";
  var STYLE_ID = "fxbsStyle";
  var OWNER_NAME = "veljustplay";
  var OWNER_KEY = "fynxLockOwner";
  var HIDDEN_KEY = "fynxLockHidden";

  if (window.__fynxBackShortlyLoaded) return;
  window.__fynxBackShortlyLoaded = true;

  var timer = null;
  var shown = false;
  var clockTimer = null;
  var unlocking = false;
  var unlockDone = false;
  var unlockTimer = null;
  var ownerVerified = false;
  var baseTitle = null;
  var focusGuardAdded = false;

  /* ---------- Styles ---------- */
  var CSS = `
html[data-fx-bs="on"] {
  height: 100% !important;
  overflow: hidden !important;
  background: #06060d !important;
  scroll-behavior: auto !important;
}
html[data-fx-bs="on"] > body { display: none !important; }
html[data-fx-bs="unlocking"] { height: auto !important; overflow: auto !important; background: #06060d !important; }
html[data-fx-bs="unlocking"] > body { display: block !important; }
#fxBackShortly, #fxBackShortly *, #fxBackShortly *::before, #fxBackShortly *::after { box-sizing: border-box; }
#fxBackShortly i { font-style: normal; }

#fxBackShortly {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  display: block;
  width: 100%;
  height: 100%;
  height: 100dvh;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  touch-action: pan-y;
  background: #06060d;
  color: #f5f3ff;
  font-family: "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 16px;
  font-weight: 400;
  line-height: 1.5;
  text-align: left;
  color-scheme: dark;
  outline: none;
  isolation: isolate;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
#fxBackShortly ::selection { background: rgba(124, 92, 255, .45); color: #fff; }

/* ---------- Backdrop ---------- */
.fxbs-bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background:
    radial-gradient(1100px 760px at 14% 10%, rgba(94, 64, 255, .30), transparent 62%),
    radial-gradient(900px 680px at 88% 16%, rgba(34, 211, 238, .16), transparent 62%),
    radial-gradient(900px 720px at 55% 108%, rgba(244, 114, 182, .16), transparent 64%),
    linear-gradient(180deg, #070713 0%, #0a0918 48%, #06060e 100%);
}
.fxbs-blob {
  position: absolute;
  border-radius: 50%;
  opacity: .58;
  will-change: transform;
}
.fxbs-blob--1 {
  width: 52vw; height: 52vw; max-width: 680px; min-width: 320px;
  left: -14%; top: -20%;
  background: radial-gradient(circle at 50% 50%, rgba(124, 92, 255, .66), rgba(124, 92, 255, 0) 68%);
  animation: fxbsDrift1 19s ease-in-out infinite alternate;
}
.fxbs-blob--2 {
  width: 46vw; height: 46vw; max-width: 600px; min-width: 280px;
  right: -12%; top: -10%;
  background: radial-gradient(circle at 50% 50%, rgba(34, 211, 238, .42), rgba(34, 211, 238, 0) 68%);
  animation: fxbsDrift2 23s ease-in-out infinite alternate;
}
.fxbs-blob--3 {
  width: 50vw; height: 50vw; max-width: 640px; min-width: 300px;
  left: 25%; bottom: -34%;
  background: radial-gradient(circle at 50% 50%, rgba(244, 114, 182, .36), rgba(244, 114, 182, 0) 68%);
  animation: fxbsDrift3 25s ease-in-out infinite alternate;
}
.fxbs-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, .045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, .045) 1px, transparent 1px);
  background-size: 56px 56px;
  -webkit-mask-image: radial-gradient(ellipse 72% 64% at 50% 44%, #000 8%, transparent 78%);
  mask-image: radial-gradient(ellipse 72% 64% at 50% 44%, #000 8%, transparent 78%);
  opacity: .55;
}
.fxbs-star {
  position: absolute;
  display: block;
  border-radius: 50%;
  background: var(--c, #fff);
  box-shadow: 0 0 6px var(--c, #fff);
  opacity: .5;
  animation: fxbsTwinkle var(--dur, 4s) ease-in-out var(--del, 0s) infinite;
}
.fxbs-star--shape {
  border-radius: 0;
  box-shadow: none;
  clip-path: polygon(50% 0%, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0% 50%, 40% 40%);
  filter: drop-shadow(0 0 6px var(--c, #fff));
}
.fxbs-fw {
  position: absolute;
  pointer-events: none;
  overflow: visible;
  opacity: 0;
  animation: fxbsFw var(--dur, 6.8s) ease-out var(--del, 0s) infinite;
}
.fxbs-fw--1 { top: 5%; left: 2%; width: clamp(150px, 21vw, 310px); color: #ffd166; --del: -1.2s; --dur: 7.2s; }
.fxbs-fw--2 { top: 8%; right: 2%; width: clamp(140px, 19vw, 280px); color: #22d3ee; --del: -4.1s; --dur: 7.8s; }
.fxbs-fw--3 { bottom: 4%; left: 7%; width: clamp(120px, 16vw, 230px); color: #f472b6; --del: -5.6s; --dur: 8.4s; }
.fxbs-fw--4 { bottom: 7%; right: 6%; width: clamp(120px, 15vw, 220px); color: #a78bfa; --del: -2.7s; --dur: 7.5s; }
.fxbs-confetti {
  position: absolute;
  top: -6%;
  display: block;
  border-radius: 2px;
  background: var(--c, #ffd166);
  box-shadow: 0 0 10px var(--c, #ffd166);
  opacity: 0;
  animation: fxbsConfetti var(--dur, 10s) linear var(--del, 0s) infinite;
}
.fxbs-vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse 95% 90% at 50% 48%, transparent 48%, rgba(3, 3, 8, .62) 100%);
}

/* ---------- Stage and window ---------- */
.fxbs-stage {
  position: relative;
  z-index: 1;
  min-height: 100%;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 18px;
  padding: clamp(18px, 3.2vw, 40px) 18px 22px;
}
.fxbs-window {
  position: relative;
  width: min(1080px, 100%);
  margin: auto 0 0;
  border-radius: 30px;
  overflow: hidden;
  background: linear-gradient(180deg, rgba(22, 21, 43, .93), rgba(11, 11, 24, .96));
  border: 1px solid rgba(255, 255, 255, .115);
  box-shadow:
    0 46px 110px -28px rgba(0, 0, 0, .85),
    0 0 90px -34px rgba(124, 92, 255, .55),
    inset 0 1px 0 rgba(255, 255, 255, .09);
  animation: fxbsWindowIn .85s cubic-bezier(.16, .82, .28, 1) both;
}
.fxbs-window::before {
  content: "";
  position: absolute;
  top: 0; left: 8%; right: 8%;
  height: 1px;
  z-index: 4;
  pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(255, 209, 102, .85) 22%, rgba(244, 114, 182, .85) 48%, rgba(124, 92, 255, .9) 72%, transparent);
  opacity: .9;
}
.fxbs-bar {
  position: relative;
  z-index: 3;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
  padding: 13px 20px;
  border-bottom: 1px solid rgba(255, 255, 255, .075);
  background: rgba(255, 255, 255, .026);
}
.fxbs-dots { display: flex; align-items: center; gap: 7px; }
.fxbs-dots i {
  width: 10px; height: 10px;
  border-radius: 50%;
  background: #ff6b7d;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, .15);
  opacity: .9;
}
.fxbs-dots i:nth-child(2) { background: #ffd166; }
.fxbs-dots i:nth-child(3) { background: #34d399; }
.fxbs-url {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 15px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, .07);
  background: rgba(255, 255, 255, .04);
  color: #b8b4d8;
  font-size: 11.5px;
  letter-spacing: .06em;
  line-height: 1.2;
  white-space: nowrap;
}
.fxbs-url svg { color: #8f8ab2; flex: 0 0 auto; }
.fxbs-update {
  justify-self: end;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #cfc9ff;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: .14em;
  line-height: 1.2;
  text-transform: uppercase;
  white-space: nowrap;
}
.fxbs-update i {
  position: relative;
  width: 7px; height: 7px;
  border-radius: 50%;
  background: #7c5cff;
  box-shadow: 0 0 12px rgba(124, 92, 255, .9);
}
.fxbs-update i::after {
  content: "";
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 1px solid rgba(124, 92, 255, .55);
  animation: fxbsPing 2.2s ease-out infinite;
}

.fxbs-body {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.06fr) minmax(0, .94fr);
  align-items: center;
  gap: clamp(10px, 2.4vw, 30px);
  padding: clamp(26px, 4vw, 50px) clamp(22px, 4.4vw, 54px) clamp(24px, 3.6vw, 44px);
}
.fxbs-copy { position: relative; z-index: 2; min-width: 0; }
.fxbs-copy > * { animation: fxbsRise .75s cubic-bezier(.16, .82, .28, 1) both; }
.fxbs-copy > *:nth-child(1) { animation-delay: .14s; }
.fxbs-copy > *:nth-child(2) { animation-delay: .22s; }
.fxbs-copy > *:nth-child(3) { animation-delay: .30s; }
.fxbs-copy > *:nth-child(4) { animation-delay: .38s; }
.fxbs-copy > *:nth-child(5) { animation-delay: .46s; }

.fxbs-ny {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 13px 7px 9px;
  border-radius: 999px;
  border: 1px solid rgba(255, 209, 102, .28);
  background: linear-gradient(90deg, rgba(255, 209, 102, .13), rgba(244, 114, 182, .11) 55%, rgba(124, 92, 255, .15));
  color: #ffe6ad;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .16em;
  line-height: 1;
  text-transform: uppercase;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08);
}
.fxbs-ny .fxbs-spark-ico {
  width: 17px; height: 17px;
  color: #ffd166;
  filter: drop-shadow(0 0 8px rgba(255, 209, 102, .55));
  animation: fxbsSparkle 2.8s ease-in-out infinite;
}
.fxbs-ny b {
  margin-left: 1px;
  padding-left: 8px;
  border-left: 1px solid rgba(255, 255, 255, .2);
  color: #fff;
  font-size: 12px;
  letter-spacing: .1em;
}
.fxbs-spark-ico { display: inline-block; flex: 0 0 auto; width: 15px; height: 15px; }

.fxbs-title {
  margin: 18px 0 16px;
  color: #f8f6ff;
  font-family: "Inter", system-ui, -apple-system, sans-serif;
  font-size: clamp(52px, 6.7vw, 86px);
  font-weight: 800;
  line-height: .92;
  letter-spacing: -.055em;
}
.fxbs-title span {
  display: block;
  width: max-content;
  max-width: 100%;
  padding-right: .06em;
  background: linear-gradient(100deg, #c9bcff 0%, #8f7bff 38%, #62d9ff 78%, #b6f3ff 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 8px 30px rgba(124, 92, 255, .32));
}
.fxbs-lead {
  margin: 0 0 24px;
  max-width: 455px;
  color: #b9b5d3;
  font-size: clamp(14.5px, 1.25vw, 16px);
  line-height: 1.68;
}

.fxbs-clock {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  max-width: 438px;
  padding: 14px 16px;
  border-radius: 20px;
  border: 1px solid rgba(255, 255, 255, .105);
  background: linear-gradient(135deg, rgba(255, 255, 255, .07), rgba(255, 255, 255, .022));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08), 0 18px 40px -26px rgba(0, 0, 0, .9);
  overflow: hidden;
}
.fxbs-clock::after {
  content: "";
  position: absolute;
  top: 0; bottom: 0; left: -60%;
  width: 45%;
  pointer-events: none;
  background: linear-gradient(100deg, transparent, rgba(255, 255, 255, .08), transparent);
  transform: skewX(-18deg);
  animation: fxbsSweep 7s ease-in-out 1.2s infinite;
}
.fxbs-clock-ico {
  flex: 0 0 auto;
  width: 46px; height: 46px;
  display: grid;
  place-items: center;
  border-radius: 15px;
  color: #fff;
  background: linear-gradient(145deg, #8b6dff, #4a37d6 58%, #2c6fe0);
  box-shadow: 0 10px 24px -10px rgba(92, 72, 255, .9), inset 0 1px 0 rgba(255, 255, 255, .32);
}
.fxbs-clock-main { flex: 1; min-width: 0; }
.fxbs-clock-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 12px;
  margin-bottom: 2px;
}
.fxbs-clock-label {
  color: #9793b5;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: .18em;
  text-transform: uppercase;
}
.fxbs-zone { color: #c5c1e3; font-size: 10px; font-weight: 600; letter-spacing: .05em; white-space: nowrap; }
.fxbs-time {
  display: block;
  color: #fff;
  font-family: "Rajdhani", "Inter", system-ui, sans-serif;
  font-size: clamp(34px, 3.6vw, 42px);
  font-weight: 700;
  line-height: 1;
  letter-spacing: .035em;
  font-variant-numeric: tabular-nums;
  font-feature-settings: "tnum" 1;
  text-shadow: 0 0 26px rgba(124, 92, 255, .35);
}
.fxbs-date { margin-top: 4px; color: #9d99bc; font-size: 11.5px; letter-spacing: .01em; }
.fxbs-progress {
  position: relative;
  height: 5px;
  margin-top: 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, .08);
  overflow: hidden;
}
.fxbs-progress i {
  display: block;
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: linear-gradient(90deg, #7c5cff, #b48cff 55%, #67e8f9);
  box-shadow: 0 0 12px rgba(124, 92, 255, .65);
  transition: width .9s linear;
}

.fxbs-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
.fxbs-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 11px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, .085);
  background: rgba(14, 14, 28, .62);
  color: #c7c3e0;
  font-size: 11.5px;
  font-weight: 500;
  line-height: 1.2;
  white-space: nowrap;
}
.fxbs-chip svg { flex: 0 0 auto; color: #ffd166; }
.fxbs-chip:nth-child(2) svg { color: #7de3ff; }

/* ---------- New Year artwork ---------- */
.fxbs-art {
  position: relative;
  z-index: 1;
  min-width: 0;
  height: 408px;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: fxbsArtIn 1s cubic-bezier(.16, .82, .28, 1) .18s both;
}
.fxbs-year {
  position: absolute;
  left: 50%; top: 50%;
  z-index: 0;
  padding-left: .05em;
  transform: translate(-50%, -50%);
  color: rgba(255, 255, 255, .045);
  font-family: "Inter", system-ui, sans-serif;
  font-size: clamp(96px, 11vw, 148px);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -.07em;
  white-space: nowrap;
  -webkit-text-stroke: 1.5px rgba(255, 255, 255, .13);
  user-select: none;
  pointer-events: none;
}
.fxbs-ring {
  position: absolute;
  left: 50%; top: 50%;
  z-index: 0;
  border-radius: 50%;
  pointer-events: none;
  transform: translate(-50%, -50%);
}
.fxbs-ring--1 {
  width: min(92%, 378px);
  aspect-ratio: 1;
  border: 1px dashed rgba(203, 194, 255, .17);
  animation: fxbsOrbit 44s linear infinite;
}
.fxbs-ring--2 {
  width: min(70%, 288px);
  aspect-ratio: 1;
  border: 1px solid rgba(255, 255, 255, .075);
  animation: fxbsOrbit 34s linear infinite reverse;
}
.fxbs-ring::before {
  content: "";
  position: absolute;
  top: -3px; left: 50%;
  width: 6px; height: 6px;
  margin-left: -3px;
  border-radius: 50%;
  background: #ffd166;
  box-shadow: 0 0 12px #ffd166;
}
.fxbs-ring--2::before {
  top: -2.5px;
  width: 5px; height: 5px;
  margin-left: -2.5px;
  background: #62d9ff;
  box-shadow: 0 0 12px #62d9ff;
}
.fxbs-sticker {
  position: absolute;
  z-index: 3;
  width: 64px; height: 64px;
  display: grid;
  place-items: center;
  border-radius: 19px;
  border: 1px solid rgba(255, 255, 255, .14);
  box-shadow: 0 16px 34px -14px rgba(0, 0, 0, .75), inset 0 1px 0 rgba(255, 255, 255, .16);
}
.fxbs-sticker svg { display: block; width: 44px; height: 44px; }
.fxbs-sticker--popper {
  top: 5%; left: 2%;
  background: linear-gradient(145deg, rgba(70, 34, 112, .94), rgba(28, 18, 54, .96));
  border-color: rgba(244, 114, 182, .32);
  animation: fxbsFloatA 6s ease-in-out infinite;
}
.fxbs-sticker--burst {
  top: 1%; right: 4%;
  background: linear-gradient(145deg, rgba(20, 52, 98, .94), rgba(13, 22, 52, .96));
  border-color: rgba(34, 211, 238, .3);
  animation: fxbsFloatB 6.6s ease-in-out -1.6s infinite;
}
.fxbs-sticker--star {
  bottom: 4%; left: 6%;
  background: linear-gradient(145deg, rgba(72, 52, 22, .94), rgba(29, 22, 48, .96));
  border-color: rgba(255, 209, 102, .34);
  animation: fxbsFloatB 5.8s ease-in-out -2.7s infinite;
}
.fxbs-art-spark {
  position: absolute;
  z-index: 3;
  color: #ffd166;
  filter: drop-shadow(0 0 10px currentColor);
  animation: fxbsSparkle 2.6s ease-in-out infinite;
}
.fxbs-art-spark .fxbs-spark-ico { display: block; width: 100%; height: 100%; }
.fxbs-art-spark--1 { top: 26%; left: 23%; width: 20px; height: 20px; animation-delay: -.4s; }
.fxbs-art-spark--2 { top: 38%; right: 17%; width: 15px; height: 15px; color: #7de3ff; animation-delay: -1.3s; }
.fxbs-art-spark--3 { bottom: 16%; right: 12%; width: 22px; height: 22px; color: #ff9bd2; animation-delay: -2s; }

.fxbs-flutes {
  position: relative;
  z-index: 2;
  display: block;
  width: 100%;
  max-width: 430px;
  height: auto;
  overflow: visible;
  filter: drop-shadow(0 24px 30px rgba(0, 0, 0, .45));
}
.fxbs-sway {
  transform-box: view-box;
  transform-origin: 138px 256px;
  animation: fxbsSway 4.8s cubic-bezier(.45, 0, .55, 1) -1.75s infinite;
}
.fxbs-clink {
  transform-box: view-box;
  transform-origin: 210px 102px;
  opacity: 0;
  animation: fxbsClinkPop 4.8s ease-out -1.75s infinite;
}
.fxbs-bubble {
  transform-box: fill-box;
  transform-origin: center;
  opacity: .75;
  animation: fxbsBubble 3.4s ease-in infinite;
}

/* ---------- Footer ---------- */
.fxbs-foot {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px 18px;
  padding: 14px clamp(18px, 3vw, 28px);
  border-top: 1px solid rgba(255, 255, 255, .075);
  background: rgba(5, 5, 14, .34);
  color: #918daf;
  font-size: 11.5px;
  letter-spacing: .015em;
  animation: fxbsRise .7s cubic-bezier(.16, .82, .28, 1) .45s both;
}
.fxbs-foot-left {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: #c8c4e4;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: .15em;
}
.fxbs-foot-mark {
  display: grid;
  place-items: center;
  width: 21px; height: 21px;
  border-radius: 7px;
  background: linear-gradient(135deg, #8b6dff, #4c3ad8);
  color: #fff;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: -.02em;
  box-shadow: 0 0 18px rgba(124, 92, 255, .45);
}
.fxbs-foot-note { display: inline-flex; align-items: center; gap: 7px; color: #a9a5c6; }
.fxbs-foot-note .fxbs-spark-ico { width: 14px; height: 14px; color: #ffd166; }

/* VelJustPlay owner preview: Preview unlock and Show lock buttons */
.fxbs-owner-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-left: 4px;
  padding: 7px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, .16);
  background: linear-gradient(180deg, rgba(255, 255, 255, .10), rgba(255, 255, 255, .04));
  color: #e9e4ff;
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: .01em;
  cursor: pointer;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, .12), 0 8px 18px -12px rgba(0, 0, 0, .8);
  transition: background .16s ease, border-color .16s ease, color .16s ease, transform .16s ease;
}
.fxbs-owner-btn:hover {
  color: #fff;
  border-color: rgba(176, 158, 255, .5);
  background: linear-gradient(180deg, rgba(124, 92, 255, .36), rgba(124, 92, 255, .14));
}
.fxbs-owner-btn:active { transform: translateY(1px); }
.fxbs-owner-btn svg { flex: 0 0 auto; color: #c9bcff; }
.fxbs-owner-btn:focus-visible,
.fxbs-owner-show:focus-visible { outline: 2px solid #b9abff; outline-offset: 2px; }

.fxbs-owner-show {
  position: fixed;
  right: 16px;
  bottom: calc(16px + env(safe-area-inset-bottom));
  z-index: 2147483000;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 14px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, .18);
  background: linear-gradient(180deg, rgba(29, 29, 50, .92), rgba(12, 12, 24, .94));
  color: #ece8ff;
  font-family: "Inter", system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.2;
  cursor: pointer;
  box-shadow: 0 16px 36px -16px rgba(0, 0, 0, .9), 0 0 26px -14px rgba(124, 92, 255, .6), inset 0 1px 0 rgba(255, 255, 255, .14);
  backdrop-filter: blur(18px) saturate(160%);
  -webkit-backdrop-filter: blur(18px) saturate(160%);
}
.fxbs-owner-show:hover { border-color: rgba(176, 158, 255, .55); color: #fff; }
.fxbs-owner-show svg { width: 14px; height: 14px; flex: 0 0 auto; color: #c9bcff; }
body.has-dock .fxbs-owner-show { bottom: calc(96px + env(safe-area-inset-bottom)); right: 14px; gap: 0; padding: 10px 11px; }
body.has-dock .fxbs-owner-show span { display: none; }
body.chat-room-open .fxbs-owner-show,
body.ticket-room-open .fxbs-owner-show { display: none; }
html[data-fx-owner="preview"] body { padding-bottom: calc(64px + env(safe-area-inset-bottom)); }
@media (min-width: 821px) {
  body.chat-page .fxbs-owner-show {
    right: 10px;
    bottom: calc(12px + env(safe-area-inset-bottom));
    gap: 0;
    padding: 10px 11px;
  }
  body.chat-page .fxbs-owner-show span { display: none; }
}

.fxbs-under {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  margin: 0 0 auto;
  color: #8e8aa9;
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: .015em;
  text-align: center;
  animation: fxbsRise .7s cubic-bezier(.16, .82, .28, 1) .55s both;
}
.fxbs-under-dot {
  flex: 0 0 auto;
  width: 6px; height: 6px;
  border-radius: 50%;
  background: #7c5cff;
  box-shadow: 0 0 10px rgba(124, 92, 255, .9);
  animation: fxbsPulse 2.4s ease-in-out infinite;
}

/* ---------- Unlock animation ---------- */
#fxBackShortly.fxbs-unlocking {
  pointer-events: none;
  animation: fxbsOverlayOut 2.75s cubic-bezier(.25, .7, .3, 1) both;
}
#fxBackShortly.fxbs-unlocking .fxbs-stage { animation: fxbsStageOut 1.9s cubic-bezier(.25, .7, .3, 1) both; }
#fxBackShortly.fxbs-unlocking .fxbs-window { animation: fxbsWindowOut 1.35s cubic-bezier(.2, .9, .3, 1) both; }
#fxBackShortly.fxbs-unlocking .fxbs-bg { animation: fxbsBgOut 1.65s ease both; }
#fxBackShortly.fxbs-unlocking .fxbs-under { animation: fxbsUnderOut .55s ease both; }
.fxbs-unlock {
  position: fixed;
  inset: 0;
  z-index: 6;
  display: grid;
  place-items: center;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;
}
#fxBackShortly.fxbs-unlocking .fxbs-unlock { opacity: 1; }
.fxbs-flash {
  position: absolute;
  inset: 0;
  opacity: 0;
  background: radial-gradient(circle at 50% 48%, rgba(255, 255, 255, .96), rgba(189, 172, 255, .62) 24%, rgba(124, 92, 255, .28) 48%, rgba(34, 211, 238, .12) 62%, transparent 76%);
}
#fxBackShortly.fxbs-unlocking .fxbs-flash { animation: fxbsFlash 1.5s ease-out .04s both; }
.fxbs-ring-burst {
  position: absolute;
  left: 50%; top: 50%;
  width: 220px; height: 220px;
  margin: -110px 0 0 -110px;
  border-radius: 50%;
  border: 2px solid rgba(226, 218, 255, .85);
  opacity: 0;
  box-shadow: 0 0 30px rgba(124, 92, 255, .45), inset 0 0 24px rgba(124, 92, 255, .3);
}
.fxbs-ring-burst--2 { border-color: rgba(103, 232, 249, .72); }
#fxBackShortly.fxbs-unlocking .fxbs-ring-burst--1 { animation: fxbsBurstRing 1.9s cubic-bezier(.2, .7, .2, 1) .08s both; }
#fxBackShortly.fxbs-unlocking .fxbs-ring-burst--2 { animation: fxbsBurstRing 1.9s cubic-bezier(.2, .7, .2, 1) .26s both; }
.fxbs-burst-bit {
  position: absolute;
  left: 50%; top: 50%;
  width: 8px; height: 14px;
  margin: -7px 0 0 -4px;
  border-radius: 2px;
  background: var(--c, #ffd166);
  box-shadow: 0 0 12px var(--c, #ffd166);
  opacity: 0;
}
#fxBackShortly.fxbs-unlocking .fxbs-burst-bit { animation: fxbsBurstBit var(--dur, 1.8s) cubic-bezier(.15, .65, .25, 1) var(--d, 0s) both; }
.fxbs-unlock-msg {
  position: relative;
  z-index: 2;
  padding: 0 18px;
  text-align: center;
  opacity: 0;
  transform: translateY(18px) scale(.92);
}
#fxBackShortly.fxbs-unlocking .fxbs-unlock-msg { animation: fxbsUnlockMsg 2.45s cubic-bezier(.2, .8, .3, 1) .12s both; }
.fxbs-unlock-msg span {
  display: block;
  color: #e9e2ff;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .34em;
  text-shadow: 0 2px 20px rgba(0, 0, 0, .6);
}
.fxbs-unlock-msg strong {
  display: block;
  margin-top: 9px;
  color: #fff;
  font-family: "Inter", system-ui, -apple-system, sans-serif;
  font-size: clamp(30px, 5.4vw, 62px);
  font-weight: 800;
  line-height: 1.04;
  letter-spacing: -.04em;
  text-shadow: 0 10px 44px rgba(124, 92, 255, .82), 0 2px 20px rgba(0, 0, 0, .7);
}

/* ---------- Keyframes ---------- */
@keyframes fxbsWindowIn {
  0% { opacity: 0; transform: translateY(28px) scale(.972); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes fxbsRise {
  0% { opacity: 0; transform: translateY(15px); }
  100% { opacity: 1; transform: translateY(0); }
}
@keyframes fxbsArtIn {
  0% { opacity: 0; transform: translateY(18px) scale(.94); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes fxbsTwinkle {
  0%, 100% { opacity: .22; transform: scale(.78); }
  50% { opacity: .95; transform: scale(1.12); }
}
@keyframes fxbsDrift1 {
  0% { transform: translate3d(-2%, -1%, 0) scale(1); }
  100% { transform: translate3d(8%, 6%, 0) scale(1.12); }
}
@keyframes fxbsDrift2 {
  0% { transform: translate3d(2%, -2%, 0) scale(1.05); }
  100% { transform: translate3d(-7%, 7%, 0) scale(.95); }
}
@keyframes fxbsDrift3 {
  0% { transform: translate3d(-3%, 2%, 0) scale(.98); }
  100% { transform: translate3d(6%, -6%, 0) scale(1.1); }
}
@keyframes fxbsFw {
  0% { opacity: 0; transform: scale(.28) rotate(-12deg); }
  7% { opacity: .9; }
  34% { opacity: .55; }
  54%, 100% { opacity: 0; transform: scale(1.14) rotate(10deg); }
}
@keyframes fxbsConfetti {
  0% { transform: translate3d(0, -10vh, 0) rotate(0deg); opacity: 0; }
  7% { opacity: .68; }
  82% { opacity: .5; }
  100% { transform: translate3d(var(--dx, 24px), 112vh, 0) rotate(var(--rot, 640deg)); opacity: 0; }
}
@keyframes fxbsPing {
  0% { transform: scale(.55); opacity: .85; }
  100% { transform: scale(2.7); opacity: 0; }
}
@keyframes fxbsPulse {
  0%, 100% { opacity: .4; }
  50% { opacity: 1; }
}
@keyframes fxbsSparkle {
  0%, 100% { opacity: .55; transform: scale(.84) rotate(0deg); }
  50% { opacity: 1; transform: scale(1.12) rotate(14deg); }
}
@keyframes fxbsOrbit {
  from { transform: translate(-50%, -50%) rotate(0deg); }
  to { transform: translate(-50%, -50%) rotate(360deg); }
}
@keyframes fxbsSweep {
  0% { left: -60%; }
  36% { left: 125%; }
  100% { left: 125%; }
}
@keyframes fxbsFloatA {
  0%, 100% { transform: translateY(0) rotate(-7deg); }
  50% { transform: translateY(-9px) rotate(-3deg); }
}
@keyframes fxbsFloatB {
  0%, 100% { transform: translateY(0) rotate(6deg); }
  50% { transform: translateY(-10px) rotate(2deg); }
}
@keyframes fxbsSway {
  0%, 54%, 74%, 100% { transform: rotate(0deg); }
  60% { transform: rotate(3.2deg); }
  65% { transform: rotate(.5deg); }
  70% { transform: rotate(1.2deg); }
}
@keyframes fxbsClinkPop {
  0%, 55% { opacity: 0; transform: scale(.25) rotate(-20deg); }
  60% { opacity: 1; transform: scale(1.06) rotate(0deg); }
  67% { opacity: .9; transform: scale(1.2) rotate(7deg); }
  79%, 100% { opacity: 0; transform: scale(1.55) rotate(14deg); }
}
@keyframes fxbsBubble {
  0% { transform: translate(0, 6px) scale(.55); opacity: 0; }
  18% { opacity: .85; }
  70% { opacity: .6; }
  100% { transform: translate(var(--bx, 3px), -30px) scale(1); opacity: 0; }
}
@keyframes fxbsOverlayOut {
  0% { opacity: 1; }
  58% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes fxbsBgOut {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes fxbsStageOut {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes fxbsUnderOut {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes fxbsWindowOut {
  0% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
  45% { opacity: .9; transform: translateY(-6px) scale(1.035); filter: blur(0); }
  100% { opacity: 0; transform: translateY(-46px) scale(1.1); filter: blur(9px); }
}
@keyframes fxbsFlash {
  0% { opacity: 0; }
  12% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes fxbsBurstRing {
  0% { opacity: 0; transform: scale(.2); }
  14% { opacity: .95; }
  100% { opacity: 0; transform: scale(7.5); }
}
@keyframes fxbsBurstBit {
  0% { opacity: 0; transform: translate(0, 0) scale(.4) rotate(0deg); }
  12% { opacity: 1; }
  100% { opacity: 0; transform: translate(var(--x, 0px), var(--y, 0px)) scale(1) rotate(var(--r, 360deg)); }
}
@keyframes fxbsUnlockMsg {
  0% { opacity: 0; transform: translateY(18px) scale(.92); }
  18% { opacity: 1; transform: translateY(0) scale(1); }
  72% { opacity: 1; transform: translateY(0) scale(1); }
  100% { opacity: 0; transform: translateY(-14px) scale(1.04); }
}

/* ---------- Tablet and phone ---------- */
@media (max-width: 900px) {
  .fxbs-body { grid-template-columns: 1fr; gap: 8px; padding: 26px 26px 24px; }
  .fxbs-copy { width: 100%; max-width: 560px; margin: 0 auto; }
  .fxbs-title { margin: 16px 0 14px; font-size: clamp(54px, 12.5vw, 80px); }
  .fxbs-lead { max-width: 500px; margin-bottom: 20px; }
  .fxbs-clock { max-width: 100%; }
  .fxbs-art { width: min(100%, 400px); height: 300px; margin: -4px auto 0; }
  .fxbs-ring--1 { width: 280px; height: 280px; aspect-ratio: auto; }
  .fxbs-ring--2 { width: 210px; height: 210px; aspect-ratio: auto; }
  .fxbs-year { font-size: clamp(84px, 21vw, 122px); }
  .fxbs-sticker { width: 54px; height: 54px; border-radius: 16px; }
  .fxbs-sticker svg { width: 37px; height: 37px; }
}
@media (max-width: 620px) {
  .fxbs-stage { padding: 10px 10px 14px; gap: 12px; }
  .fxbs-window { border-radius: 24px; }
  .fxbs-bar { grid-template-columns: auto 1fr; padding: 11px 14px; gap: 10px; }
  .fxbs-url { display: none; }
  .fxbs-dots i { width: 9px; height: 9px; }
  .fxbs-body { gap: 6px; padding: 22px 18px 18px; }
  .fxbs-ny { gap: 7px; padding: 6px 11px 6px 8px; font-size: 10px; letter-spacing: .13em; }
  .fxbs-ny .fxbs-spark-ico { width: 15px; height: 15px; }
  .fxbs-title { margin: 14px 0 12px; font-size: clamp(50px, 15.5vw, 68px); }
  .fxbs-lead { margin-bottom: 18px; font-size: 14px; line-height: 1.62; }
  .fxbs-clock { gap: 11px; padding: 12px 13px; border-radius: 17px; }
  .fxbs-clock-ico { width: 42px; height: 42px; border-radius: 13px; }
  .fxbs-clock-ico svg { width: 20px; height: 20px; }
  .fxbs-time { font-size: 36px; }
  .fxbs-date { font-size: 11px; }
  .fxbs-chips { gap: 6px; margin-top: 13px; }
  .fxbs-chip { gap: 5px; padding: 5px 9px; font-size: 10.5px; }
  .fxbs-art { width: 100%; height: 234px; margin: 2px auto 0; }
  .fxbs-ring--1 { width: 228px; height: 228px; }
  .fxbs-ring--2 { width: 172px; height: 172px; }
  .fxbs-flutes { max-width: 280px; }
  .fxbs-year { font-size: 82px; }
  .fxbs-sticker { width: 44px; height: 44px; border-radius: 13px; }
  .fxbs-sticker svg { width: 30px; height: 30px; }
  .fxbs-sticker--popper { top: 4%; left: 1%; }
  .fxbs-sticker--burst { top: 0%; right: 2%; }
  .fxbs-sticker--star { bottom: 4%; left: 3%; }
  .fxbs-art-spark--1 { top: 24%; left: 27%; width: 15px; height: 15px; }
  .fxbs-art-spark--2 { top: 36%; right: 24%; width: 12px; height: 12px; }
  .fxbs-art-spark--3 { bottom: 17%; right: 18%; width: 16px; height: 16px; }
  .fxbs-foot { justify-content: center; gap: 8px; padding: 12px 15px; font-size: 10.5px; text-align: center; }
  .fxbs-foot-note { justify-content: center; }
  .fxbs-under { padding: 0 8px; font-size: 11px; }
  .fxbs-fw--3 { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  #fxBackShortly *,
  #fxBackShortly *::before,
  #fxBackShortly *::after {
    animation: none !important;
    transition: none !important;
  }
  #fxBackShortly .fxbs-confetti { display: none; }
  #fxBackShortly .fxbs-fw { opacity: .28; transform: scale(1); }
  #fxBackShortly .fxbs-clink { opacity: .85; transform: scale(1); }
  #fxBackShortly .fxbs-star { opacity: .6; }
  #fxBackShortly .fxbs-clock::after { display: none; }
  #fxBackShortly .fxbs-update i::after { display: none; }
  #fxBackShortly .fxbs-bubble { opacity: .7; }
  #fxBackShortly.fxbs-unlocking { animation: none !important; }
  #fxBackShortly.fxbs-unlocking .fxbs-unlock { display: none; }
  .fxbs-owner-btn, .fxbs-owner-show { transition: none !important; }
}
`;

  /* ---------- Small helpers ---------- */
  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function seeded(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function sparkleIcon() {
    return '<svg class="fxbs-spark-ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2Q13.4 10.6 22 12Q13.4 13.4 12 22Q10.6 13.4 2 12Q10.6 10.6 12 2Z"/></svg>';
  }

  function clockIcon() {
    return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/></svg>';
  }

  function lockIcon() {
    return '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  }

  function eyeOffIcon() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.4 10.4 0 0 1 12 5c5 0 8.7 3.4 10 7a11.6 11.6 0 0 1-2.1 3.2"/><path d="M6.2 6.2A11.8 11.8 0 0 0 2 12c1.3 3.6 5 7 10 7a10 10 0 0 0 4-.8"/></svg>';
  }

  function chipPopperIcon() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 20.5 7.4 9.8 14.2 16.6 3.5 20.5Z"/><path d="M12.6 3.2v2.6M18.8 8.7l-2.3 1.5M19.2 3.6l-1.8 1.8M8.4 5.6 7.2 4"/></svg>';
  }

  function chipGlassIcon() {
    return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.4 3h6.2l-.7 5.2a2.4 2.4 0 0 1-4.8 0L6.4 3Z"/><path d="M9.5 11.1v6.6M6.4 20.6h6.2M6.4 5.1h6.2"/></svg>';
  }

  function fireworkSvg(n) {
    var rays = "";
    for (var i = 0; i < 14; i++) {
      var angle = i * (360 / 14);
      var len = i % 2 === 0 ? 64 : 48;
      var dot = 110 - len - 10;
      rays += '<g transform="rotate(' + angle + ' 110 110)"><path d="M110 110V' + (110 - len) + '"/><circle cx="110" cy="' + dot + '" r="' + (i % 2 === 0 ? 2.8 : 2) + '" fill="currentColor" stroke="none"/></g>';
    }
    return '<svg class="fxbs-fw fxbs-fw--' + n + '" viewBox="0 0 220 220" aria-hidden="true"><g stroke="currentColor" stroke-width="2.3" stroke-linecap="round">' + rays + '<circle cx="110" cy="110" r="4" fill="currentColor" stroke="none"/></g></svg>';
  }

  function popperSticker() {
    return '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="fxbsGPopper" x1="12" y1="52" x2="42" y2="24" gradientUnits="userSpaceOnUse"><stop stop-color="#ffd166"/><stop offset=".52" stop-color="#f472b6"/><stop offset="1" stop-color="#9b7bff"/></linearGradient></defs>'
      + '<path d="M12 52 22 24l20 20-30 8Z" fill="url(#fxbsGPopper)" stroke="#fff1c9" stroke-width="1.6" stroke-linejoin="round"/>'
      + '<path d="M17.4 38.8 27.4 48.8" stroke="#4c1d95" stroke-width="4.2" stroke-linecap="round" opacity=".55"/>'
      + '<path d="M20.2 30.8 33.4 43.8" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".6"/>'
      + '<path d="M41 25c3.6-6.8 9-9.8 14.4-8.6" stroke="#22d3ee" stroke-width="3" stroke-linecap="round"/>'
      + '<path d="M41 30.5c6.2-.6 10.4 1.2 13.6 5.4" stroke="#ffd166" stroke-width="3" stroke-linecap="round"/>'
      + '<path d="M37.5 18.8c.8-4.8 3.4-8.2 7.2-10.4" stroke="#f472b6" stroke-width="3" stroke-linecap="round"/>'
      + '<circle cx="55.6" cy="12.4" r="3" fill="#ffd166"/>'
      + '<rect x="29.5" y="8.5" width="5.6" height="5.6" rx="1.4" transform="rotate(24 29.5 8.5)" fill="#22d3ee"/>'
      + '<rect x="50.5" y="38" width="5.6" height="5.6" rx="1.4" transform="rotate(-20 50.5 38)" fill="#f472b6"/>'
      + '<path d="M46.2 6.6 47.6 10.4l3.8 1.4-3.8 1.4-1.4 3.8-1.4-3.8L41 11.8l3.8-1.4 1.4-3.8Z" fill="#fff"/>'
      + '</svg>';
  }

  function burstSticker() {
    return '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">'
      + '<g stroke="#ffd166" stroke-width="3" stroke-linecap="round">'
      + '<path d="M32 9v9M32 46v9M9 32h9M46 32h9M16 16l6.4 6.4M41.6 41.6 48 48M48 16l-6.4 6.4M22.4 41.6 16 48"/>'
      + '</g>'
      + '<path d="M32 17.5l3.4 8.3 8.3 3.4-8.3 3.4-3.4 8.3-3.4-8.3-8.3-3.4 8.3-3.4 3.4-8.3Z" fill="#fff"/>'
      + '<circle cx="13" cy="13" r="2.2" fill="#22d3ee"/><circle cx="51" cy="13" r="2.2" fill="#f472b6"/>'
      + '<circle cx="51" cy="51" r="2.2" fill="#22d3ee"/><circle cx="13" cy="51" r="2.2" fill="#f472b6"/>'
      + '</svg>';
  }

  function starSticker() {
    return '<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="fxbsGStar" x1="16" y1="10" x2="48" y2="52" gradientUnits="userSpaceOnUse"><stop stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffd166"/><stop offset="1" stop-color="#ff9d6c"/></linearGradient></defs>'
      + '<path d="M32 9.5 38.7 23l14.8 2.2-10.7 10.5 2.5 14.8L32 43.6 18.7 50.5l2.5-14.8L10.5 25.2 25.3 23 32 9.5Z" fill="url(#fxbsGStar)" stroke="#fff6d6" stroke-width="1.6" stroke-linejoin="round"/>'
      + '<path d="M32 20.5 35 27l6.6.9-4.8 4.7 1.1 6.5L32 35.9l-5.9 3.2 1.1-6.5-4.8-4.7L29 27l3-6.5Z" fill="#fff" opacity=".28"/>'
      + '<circle cx="51" cy="12" r="2" fill="#fff"/><circle cx="12" cy="14" r="1.6" fill="#fff" opacity=".7"/>'
      + '</svg>';
  }

  function fluteMarkup() {
    return ''
      + '<ellipse cx="138" cy="256" rx="35" ry="7.6" fill="rgba(124,92,255,.16)" stroke="url(#fxbsGGlass)" stroke-width="2.2"/>'
      + '<path d="M138 187V252" stroke="url(#fxbsGGlass)" stroke-width="4.6" stroke-linecap="round"/>'
      + '<path d="M137 190V250" stroke="#fff" stroke-opacity=".36" stroke-width="1.2" stroke-linecap="round"/>'
      + '<path d="M106 100c1 42 11 71 32 80 21-9 31-38 32-80-11 6-53 6-64 0Z" fill="url(#fxbsGDrink)" opacity=".93"/>'
      + '<path d="M103 98c0 48 12 80 35 89 23-9 35-41 35-89" stroke="url(#fxbsGGlass)" stroke-width="2.6" stroke-linecap="round"/>'
      + '<path d="M110 109c1 31 10 55 24 66" stroke="#fff" stroke-opacity=".55" stroke-width="2.1" stroke-linecap="round"/>'
      + '<ellipse cx="138" cy="98" rx="35" ry="9" fill="rgba(255,255,255,.09)" stroke="#ffe9b0" stroke-opacity=".82" stroke-width="2"/>'
      + '<path d="M105 97c14 5 52 5 66 0" stroke="rgba(255,255,255,.55)" stroke-width="1.4" stroke-linecap="round"/>'
      + '<circle class="fxbs-bubble" style="--bx:3px;animation-delay:-.4s" cx="127" cy="158" r="2.6" fill="#fff7d6"/>'
      + '<circle class="fxbs-bubble" style="--bx:-2px;animation-delay:-1.5s" cx="147" cy="151" r="1.9" fill="#fff7d6"/>'
      + '<circle class="fxbs-bubble" style="--bx:2px;animation-delay:-2.4s" cx="136" cy="137" r="2.2" fill="#fff7d6"/>'
      + '<circle class="fxbs-bubble" style="--bx:-3px;animation-delay:-2.9s" cx="151" cy="165" r="1.5" fill="#fff7d6"/>';
  }

  function flutesSvg() {
    return '<svg class="fxbs-flutes" viewBox="0 0 420 360" fill="none" aria-hidden="true">'
      + '<defs>'
      + '<linearGradient id="fxbsGDrink" x1="138" y1="100" x2="138" y2="181" gradientUnits="userSpaceOnUse"><stop stop-color="#fff6cf"/><stop offset=".42" stop-color="#ffd166"/><stop offset="1" stop-color="#ff8f6b"/></linearGradient>'
      + '<linearGradient id="fxbsGGlass" x1="103" y1="98" x2="173" y2="187" gradientUnits="userSpaceOnUse"><stop stop-color="#ffffff" stop-opacity=".92"/><stop offset=".5" stop-color="#d7d0ff" stop-opacity=".5"/><stop offset="1" stop-color="#8b7bff" stop-opacity=".38"/></linearGradient>'
      + '<radialGradient id="fxbsGClink" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6c7" stop-opacity=".95"/><stop offset=".45" stop-color="#ffd166" stop-opacity=".55"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>'
      + '<radialGradient id="fxbsGFloor" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#7c5cff" stop-opacity=".38"/><stop offset="1" stop-color="#7c5cff" stop-opacity="0"/></radialGradient>'
      + '</defs>'
      + '<ellipse cx="210" cy="292" rx="152" ry="24" fill="url(#fxbsGFloor)"/>'
      + '<g transform="rotate(12.5 138 256)"><g class="fxbs-sway">' + fluteMarkup() + '</g></g>'
      + '<g transform="translate(420 0) scale(-1 1) rotate(12.5 138 256)"><g class="fxbs-sway">' + fluteMarkup() + '</g></g>'
      + '<g class="fxbs-clink">'
      + '<circle cx="210" cy="100" r="34" fill="url(#fxbsGClink)"/>'
      + '<path d="M210 58c3.5 28 14 38.5 42 42-28 3.5-38.5 14-42 42-3.5-28-14-38.5-42-42 28-3.5 38.5-14 42-42Z" fill="#fff2c2"/>'
      + '<path d="M178 76l9 9M242 76l-9 9M178 124l10-9M242 124l-10-9" stroke="#ffd166" stroke-width="3" stroke-linecap="round"/>'
      + '<circle cx="210" cy="100" r="5" fill="#fff"/>'
      + '</g>'
      + '</svg>';
  }

  function buildDecor() {
    var rnd = seeded(20270101);
    var out = [];
    var starColors = ["#ffffff", "#ffffff", "#ffffff", "#cfc6ff", "#9fe8ff", "#ffe2a3", "#ffc0e2"];
    var i;
    for (i = 0; i < 58; i++) {
      var spark = rnd() < 0.2;
      var size = spark ? 6 + rnd() * 5 : 1 + rnd() * 1.7;
      var col = starColors[Math.floor(rnd() * starColors.length)];
      var dur = 3.2 + rnd() * 4.2;
      var del = -rnd() * dur;
      out.push('<i class="fxbs-star' + (spark ? ' fxbs-star--shape' : '')
        + '" style="left:' + (rnd() * 100).toFixed(2) + '%;top:' + (rnd() * 100).toFixed(2)
        + '%;width:' + size.toFixed(1) + 'px;height:' + size.toFixed(1) + 'px;--c:' + col
        + ';--dur:' + dur.toFixed(2) + 's;--del:' + del.toFixed(2) + 's"></i>');
    }
    var confColors = ["#ffd166", "#f472b6", "#22d3ee", "#a78bfa", "#ffffff", "#ff9d6c"];
    for (i = 0; i < 11; i++) {
      var cdur = 9 + rnd() * 7;
      var cdel = -rnd() * cdur;
      var cw = 5.5 + rnd() * 3;
      var ch = 10 + rnd() * 7;
      var dx = (rnd() * 80 - 40).toFixed(0);
      var rot = (420 + rnd() * 540).toFixed(0);
      out.push('<i class="fxbs-confetti" style="left:' + (3 + rnd() * 94).toFixed(2) + '%;--c:' + confColors[i % confColors.length]
        + ';--dur:' + cdur.toFixed(2) + 's;--del:' + cdel.toFixed(2) + 's;--dx:' + dx + 'px;--rot:' + rot
        + 'deg;width:' + cw.toFixed(1) + 'px;height:' + ch.toFixed(1) + 'px"></i>');
    }
    return out.join("");
  }

  function buildUnlockMarkup() {
    var rnd = seeded(20270103);
    var colors = ["#ffd166", "#f472b6", "#22d3ee", "#a78bfa", "#ffffff", "#ff9d6c"];
    var bits = "";
    for (var i = 0; i < 28; i++) {
      var angle = (Math.PI * 2 * i) / 28 + (rnd() - 0.5) * 0.35;
      var dist = 130 + rnd() * 230;
      var x = Math.cos(angle) * dist;
      var y = Math.sin(angle) * dist * 0.72 + 34 + rnd() * 70;
      var w = 5 + rnd() * 5;
      var h = 9 + rnd() * 9;
      var dur = 1.35 + rnd() * 0.85;
      var d = 0.08 + rnd() * 0.45;
      var r = (rnd() * 720 - 360).toFixed(0);
      bits += '<i class="fxbs-burst-bit" style="--c:' + colors[i % colors.length]
        + ';--x:' + x.toFixed(0) + 'px;--y:' + y.toFixed(0) + 'px;--r:' + r + 'deg;--d:' + d.toFixed(2)
        + 's;--dur:' + dur.toFixed(2) + 's;width:' + w.toFixed(1) + 'px;height:' + h.toFixed(1) + 'px"></i>';
    }
    return '<div class="fxbs-unlock" aria-hidden="true">'
      + '<span class="fxbs-flash"></span>'
      + '<span class="fxbs-ring-burst fxbs-ring-burst--1"></span>'
      + '<span class="fxbs-ring-burst fxbs-ring-burst--2"></span>'
      + bits
      + '<div class="fxbs-unlock-msg"><span>FYNX ESPORTS</span><strong>Welcome to the new look</strong></div>'
      + '</div>';
  }

  function buildHtml() {
    return ''
      + '<div class="fxbs-bg" aria-hidden="true">'
      +   '<div class="fxbs-blob fxbs-blob--1"></div>'
      +   '<div class="fxbs-blob fxbs-blob--2"></div>'
      +   '<div class="fxbs-blob fxbs-blob--3"></div>'
      +   '<div class="fxbs-grid"></div>'
      +   buildDecor()
      +   fireworkSvg(1) + fireworkSvg(2) + fireworkSvg(3) + fireworkSvg(4)
      +   '<div class="fxbs-vignette"></div>'
      + '</div>'
      + '<div class="fxbs-stage">'
      +   '<section class="fxbs-window" aria-labelledby="fxbsTitle">'
      +     '<div class="fxbs-bar">'
      +       '<span class="fxbs-dots" aria-hidden="true"><i></i><i></i><i></i></span>'
      +       '<span class="fxbs-url">' + lockIcon() + '<span>fynx-esports</span></span>'
      +       '<span class="fxbs-update"><i aria-hidden="true"></i>Site update</span>'
      +     '</div>'
      +     '<div class="fxbs-body">'
      +       '<div class="fxbs-copy">'
      +         '<div class="fxbs-ny">' + sparkleIcon() + '<span>Happy New Year</span><b>2027</b></div>'
      +         '<h1 class="fxbs-title" id="fxbsTitle">Back <span>shortly</span></h1>'
      +         '<p class="fxbs-lead">We are giving FYNX a fresh new look for the new year. The countdown is on. The site opens at 18:30 UTC+1.</p>'
      +         '<div class="fxbs-clock">'
      +           '<span class="fxbs-clock-ico" aria-hidden="true">' + clockIcon() + '</span>'
      +           '<div class="fxbs-clock-main">'
      +             '<div class="fxbs-clock-top"><span class="fxbs-clock-label">Unlocks in</span><span class="fxbs-zone">18:30 UTC+1</span></div>'
      +             '<time class="fxbs-time" id="fxbsCountdown">--:--:--</time>'
      +             '<div class="fxbs-date">1 January 2027 · 18:30 UTC+1</div>'
      +             '<div class="fxbs-progress" aria-hidden="true"><i id="fxbsProgress"></i></div>'
      +           '</div>'
      +         '</div>'
      +         '<div class="fxbs-chips" aria-hidden="true">'
      +           '<span class="fxbs-chip">' + chipPopperIcon() + 'New year, new look</span>'
      +           '<span class="fxbs-chip">' + chipGlassIcon() + 'Opens at 18:30 UTC+1</span>'
      +         '</div>'
      +       '</div>'
      +       '<div class="fxbs-art" aria-hidden="true">'
      +         '<div class="fxbs-year">2027</div>'
      +         '<div class="fxbs-ring fxbs-ring--1"></div>'
      +         '<div class="fxbs-ring fxbs-ring--2"></div>'
      +         '<span class="fxbs-sticker fxbs-sticker--popper">' + popperSticker() + '</span>'
      +         '<span class="fxbs-sticker fxbs-sticker--burst">' + burstSticker() + '</span>'
      +         '<span class="fxbs-sticker fxbs-sticker--star">' + starSticker() + '</span>'
      +         '<span class="fxbs-art-spark fxbs-art-spark--1">' + sparkleIcon() + '</span>'
      +         '<span class="fxbs-art-spark fxbs-art-spark--2">' + sparkleIcon() + '</span>'
      +         '<span class="fxbs-art-spark fxbs-art-spark--3">' + sparkleIcon() + '</span>'
      +         flutesSvg()
      +       '</div>'
      +     '</div>'
      +     '<div class="fxbs-foot">'
      +       '<span class="fxbs-foot-left"><span class="fxbs-foot-mark" aria-hidden="true">FX</span><span>FYNX ESPORTS</span></span>'
      +       '<span class="fxbs-foot-note">' + sparkleIcon() + '<span>Happy New Year from FYNX Esports</span></span>'
      +     '</div>'
      +   '</section>'
      +   '<p class="fxbs-under"><span class="fxbs-under-dot" aria-hidden="true"></span>The site opens automatically when the countdown ends.</p>'
      + '</div>'
      + buildUnlockMarkup();
  }

  /* ---------- Owner preview (VelJustPlay only) ---------- */
  function readStore(key) {
    try { return window.localStorage.getItem(key); } catch (err) { return null; }
  }

  function writeStore(key, value) {
    try {
      if (value === null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, value);
    } catch (err) {}
  }

  function normalizeText(value) {
    return String(value || "").trim().toLowerCase();
  }

  // True for the VelJustPlay name or email, and for the site Owner role.
  function isOwnerAccount(user) {
    if (!user) return false;
    var name = normalizeText(user.displayName);
    var email = normalizeText(user.email);
    var local = email.indexOf("@") >= 0 ? email.split("@")[0] : email;
    return name === OWNER_NAME || local === OWNER_NAME || email === OWNER_NAME || normalizeText(user.role) === "owner";
  }

  function hasOwnerAccess() {
    if (ownerVerified) return true;
    if (readStore(OWNER_KEY) === OWNER_NAME) {
      ownerVerified = true;
      return true;
    }
    return false;
  }

  function grantOwnerFromUrl() {
    try {
      var params = new URLSearchParams(location.search);
      if (normalizeText(params.get("owner")) !== OWNER_NAME) return;
      ownerVerified = true;
      writeStore(OWNER_KEY, OWNER_NAME);
      params.delete("owner");
      var q = params.toString();
      history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
    } catch (err) {}
  }

  // Called by the account scripts when a signed-in member is known.
  function setOwnerUser(user) {
    if (!isOwnerAccount(user)) return;
    ownerVerified = true;
    writeStore(OWNER_KEY, OWNER_NAME);
    if (Date.now() >= UNLOCK_AT) return;
    if (document.getElementById(ROOT_ID)) addOwnerButton();
    else if (lockHiddenForOwner() && !document.getElementById("fxbsShowLock")) addShowLockButton();
  }

  function lockHiddenForOwner() {
    return hasOwnerAccess() && Date.now() < UNLOCK_AT && readStore(HIDDEN_KEY) === OWNER_NAME;
  }

  function addOwnerButton() {
    if (!hasOwnerAccess() || Date.now() >= UNLOCK_AT) return;
    var root = document.getElementById(ROOT_ID);
    if (!root || root.querySelector(".fxbs-owner-btn")) return;
    var foot = root.querySelector(".fxbs-foot");
    if (!foot) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "fxbsPreviewUnlock";
    btn.className = "fxbs-owner-btn";
    btn.title = "Preview the unlock animation";
    btn.innerHTML = sparkleIcon() + '<span>Preview unlock</span>';
    btn.addEventListener("click", previewUnlockForOwner);
    foot.appendChild(btn);
  }

  function addShowLockButton() {
    if (!hasOwnerAccess() || Date.now() >= UNLOCK_AT) return;
    injectStyle();
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", function () { addShowLockButton(); }, { once: true });
      return;
    }
    var old = document.getElementById("fxbsShowLock");
    if (old) old.remove();
    document.documentElement.setAttribute("data-fx-owner", "preview");
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "fxbsShowLock";
    btn.className = "fxbs-owner-show";
    btn.title = "Show lock";
    btn.setAttribute("aria-label", "Show lock");
    btn.innerHTML = lockIcon() + '<span>Show lock</span>';
    btn.addEventListener("click", showForOwner);
    document.body.appendChild(btn);
  }

  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (err) { return false; }
  }

  function finishUnlockCleanup(final) {
    shown = false;
    unlocking = false;
    var root = document.getElementById(ROOT_ID);
    if (root) root.remove();
    var robots = document.getElementById("fxbsRobots");
    if (robots) robots.remove();
    var showBtn = document.getElementById("fxbsShowLock");
    if (showBtn) showBtn.remove();
    document.documentElement.removeAttribute("data-fx-bs");
    document.documentElement.removeAttribute("data-fx-owner");
    unsealBody();
    if (baseTitle !== null) document.title = baseTitle;
    if (timer) { window.clearTimeout(timer); timer = null; }
    if (clockTimer) { window.clearTimeout(clockTimer); clockTimer = null; }
    if (unlockTimer) { window.clearTimeout(unlockTimer); unlockTimer = null; }
    if (final) {
      unlockDone = true;
      if (hasOwnerAccess()) writeStore(HIDDEN_KEY, null);
    }
  }

  function startUnlock(byOwner) {
    if (unlocking || unlockDone) return;
    var root = document.getElementById(ROOT_ID);
    if (!root) { finishUnlockCleanup(true); return; }
    unlocking = true;
    if (timer) { window.clearTimeout(timer); timer = null; }
    if (clockTimer) { window.clearTimeout(clockTimer); clockTimer = null; }
    if (byOwner && Date.now() < UNLOCK_AT) writeStore(HIDDEN_KEY, OWNER_NAME);
    unsealBody();
    document.documentElement.setAttribute("data-fx-bs", "unlocking");
    root.classList.add("fxbs-unlocking");
    root.setAttribute("aria-label", "FYNX Esports is opening");
    try { root.focus({ preventScroll: true }); } catch (err) {}
    var delay = prefersReducedMotion() ? 320 : 2950;
    unlockTimer = window.setTimeout(function () {
      unlockTimer = null;
      if (byOwner && Date.now() < UNLOCK_AT) {
        finishUnlockCleanup(false);
        writeStore(HIDDEN_KEY, OWNER_NAME);
        addShowLockButton();
        arm();
      } else {
        finishUnlockCleanup(true);
      }
    }, delay);
  }

  function previewUnlockForOwner() {
    if (!hasOwnerAccess() || Date.now() >= UNLOCK_AT) return;
    writeStore(HIDDEN_KEY, OWNER_NAME);
    startUnlock(true);
  }

  function showForOwner() {
    if (!hasOwnerAccess() || Date.now() >= UNLOCK_AT) return;
    writeStore(HIDDEN_KEY, null);
    var btn = document.getElementById("fxbsShowLock");
    if (btn) btn.remove();
    show();
    arm();
  }

  /* ---------- Countdown ---------- */
  function renderCountdown() {
    var timeEl = document.getElementById("fxbsCountdown");
    if (!timeEl) return;
    var now = Date.now();
    var left = Math.max(0, UNLOCK_AT - now);
    var total = Math.ceil(left / 1000);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    timeEl.textContent = pad2(h) + ":" + pad2(m) + ":" + pad2(s);
    try { timeEl.setAttribute("datetime", "PT" + h + "H" + m + "M" + s + "S"); } catch (err) {}
    var bar = document.getElementById("fxbsProgress");
    if (bar) {
      var span = UNLOCK_AT - START_AT;
      var pct = span > 0 ? ((now - START_AT) / span) * 100 : 100;
      pct = Math.max(0, Math.min(100, pct));
      bar.style.width = pct.toFixed(2) + "%";
    }
  }

  function countdownTick() {
    if (unlockDone || unlocking) return;
    renderCountdown();
    if (Date.now() >= UNLOCK_AT) { tick(); return; }
    clockTimer = window.setTimeout(countdownTick, 1000 - (Date.now() % 1000) + 8);
  }

  function startCountdown() {
    renderCountdown();
    if (clockTimer) window.clearTimeout(clockTimer);
    clockTimer = window.setTimeout(countdownTick, 1000 - (Date.now() % 1000) + 8);
  }

  /* ---------- Show and seal the page ---------- */
  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function sealBody() {
    var body = document.body;
    if (!body) return;
    body.setAttribute("inert", "");
    body.setAttribute("aria-hidden", "true");
    var root = document.getElementById(ROOT_ID);
    if (root) root.removeAttribute("aria-hidden");
  }

  function unsealBody() {
    var body = document.body;
    if (!body) return;
    body.removeAttribute("inert");
    body.removeAttribute("aria-hidden");
  }

  function show() {
    if (shown || unlockDone || document.getElementById(ROOT_ID)) return;
    shown = true;
    if (timer) {
      window.clearTimeout(timer);
      timer = null;
    }
    var doc = document;
    var html = doc.documentElement;
    if (!html) return;

    var showBtn = doc.getElementById("fxbsShowLock");
    if (showBtn) showBtn.remove();
    html.removeAttribute("data-fx-owner");
    if (baseTitle === null) baseTitle = doc.title;

    html.setAttribute("data-fx-bs", "on");
    injectStyle();

    var root = doc.createElement("div");
    root.id = ROOT_ID;
    root.setAttribute("role", "main");
    root.setAttribute("aria-label", "FYNX Esports is back shortly");
    root.setAttribute("tabindex", "-1");
    try {
      root.innerHTML = buildHtml();
    } catch (err) {
      root.innerHTML = '<div style="padding:40px;color:#fff;font-family:sans-serif"><h1>Back shortly</h1><p>FYNX Esports is offline for a short update.</p></div>';
    }
    html.appendChild(root);

    doc.title = "Back shortly | FYNX Esports";
    if (!doc.getElementById("fxbsRobots")) {
      var robots = doc.createElement("meta");
      robots.id = "fxbsRobots";
      robots.name = "robots";
      robots.content = "noindex, nofollow";
      (doc.head || html).appendChild(robots);
    }

    if (doc.body) sealBody();
    else {
      doc.addEventListener("DOMContentLoaded", sealBody);
      doc.addEventListener("readystatechange", sealBody);
      if (window.MutationObserver) {
        var bodyWatch = new MutationObserver(function () {
          if (doc.body) {
            sealBody();
            bodyWatch.disconnect();
          }
        });
        bodyWatch.observe(html, { childList: true });
      }
      window.setTimeout(sealBody, 0);
    }

    // Keep keyboard and screen-reader focus out of the hidden page.
    if (!focusGuardAdded) {
      focusGuardAdded = true;
      doc.addEventListener("focusin", function (e) {
        var current = doc.getElementById(ROOT_ID);
        if (!current || e.target === current) return;
        if (current.contains && current.contains(e.target)) return;
        try { current.focus({ preventScroll: true }); } catch (err) {}
      }, true);
    }

    startCountdown();
    addOwnerButton();
    try { root.focus({ preventScroll: true }); } catch (err) { try { root.focus(); } catch (e) {} }
  }

  /* ---------- Start, countdown end and unlock ---------- */
  function tick() {
    if (unlockDone || unlocking) return;
    var now = Date.now();
    if (now >= UNLOCK_AT) {
      if (timer) { window.clearTimeout(timer); timer = null; }
      if (clockTimer) { window.clearTimeout(clockTimer); clockTimer = null; }
      if (document.getElementById(ROOT_ID)) startUnlock(false);
      else finishUnlockCleanup(true);
      return;
    }
    if (now < START_AT) {
      arm();
      return;
    }
    if (lockHiddenForOwner()) {
      addShowLockButton();
      arm();
      return;
    }
    if (!shown) show();
    renderCountdown();
    arm();
  }

  function arm() {
    if (timer) window.clearTimeout(timer);
    if (unlockDone || unlocking) { timer = null; return; }
    var now = Date.now();
    if (now >= UNLOCK_AT) { timer = null; return; }
    var next = now < START_AT ? START_AT : UNLOCK_AT;
    var left = next - now;
    var wait = left > 60000 ? 60000 : left + 5;
    timer = window.setTimeout(tick, wait);
  }

  window.fynxBackShortly = window.fynxBackShortly || {};
  window.fynxBackShortly.setUser = setOwnerUser;
  window.fynxBackShortly.isOwner = hasOwnerAccess;

  grantOwnerFromUrl();

  document.addEventListener("DOMContentLoaded", tick);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) tick();
  });
  window.addEventListener("focus", tick);
  window.addEventListener("pageshow", tick);
  window.addEventListener("online", tick);
  tick();
})();
