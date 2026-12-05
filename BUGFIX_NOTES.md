# MOJA: Spark Runner — Bugfix Diagnostic & Verification Notes

Measured and verified on Chromium / Microsoft Edge (`msedge.exe` via `playwright-core`) against local static host `http://127.0.0.1:8765/runner.html?debug=1&seed=1337`.

---

## BUG 1: Bottom Keyboard-Hints Bar (`.keys`)
### Reproduced Root Cause
- Desktop `1280x720`: `<div class="keys">` existed in `runner.html` (`901.22 x 19.78 px` + `.65rem` top margin beneath `.stage`), and `.stage` height formulas in `runner.css` reserved vertical room for it.
- `#ovp` controls hint on `.ov.idle` was suppressed by `.ov.idle .ovi > :not(...)` in `runner.css`.
- Zero JS references to `.keys` existed in `/js/*.js`.

### Fix Applied
- Removed `<div class="keys">` completely from [runner.html](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/runner.html).
- Removed all `.keys` and `.keys kbd` / `kbd` rules from [runner.css](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/runner.css), updated desktop `.stage` height to `clamp(16rem, calc(100dvh - 13.6rem), 36rem)` (growing desktop canvas height from `467 px` to `502 px` at `1280x720`), updated mobile portrait `.stage` height to `clamp(15.5rem, calc(100dvh - 18.0rem), 29rem)`, and exposed `#ovp` on `.ov.idle` (desktop, portrait, and landscape).
- Updated idle hint text in [js/ui.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/ui.js#L439) to `"Tap / Space: jump · tap again in air: 2x boost"`.
- Preserved all keyboard shortcuts (`Space` / `ArrowUp` / `W`, `ArrowDown` / `S`, `P` / `Esc`, `M`, `G`, `L`).

### Verification Evidence (Post-Final-Edit, [tools/qa-full.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/tools/qa-full.js))
- `keysHintRemoved: true`, `idleControlsLine: true`.
- Verified `0` `.keys` elements, `overflowX: false`, unclipped primary actions (`goClipped: false`, `shopClipped: false`) across `360x640`, `375x667`, `390x844`, `412x915`, `768x1024`, `844x390-land`, `915x412-land`, `1280x720`, and `1920x1080` (`tools/qa-report.json`).

---

## BUG 2: Level Progress Bar Vibrating / Jittering
### Reproduced Root Cause ([tools/repro-bugs.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/tools/repro-bugs.js), `220` frames)
- **Desktop `1280x720`**: `.hud` used `auto` columns + proportional `Orbitron` digits (`#sc` shifted `71.72..102.55 px`, `delta: 30.83 px`, `111/220` changes), shifting `.bar` left edge by `30.83 px` and shrinking/expanding `.bar` width `111/220` frames (`690.53..721.36 px`) with `19` backward jumps on `#pg` right edge.
- **Mobile Portrait `360x640`**: `#sc` width jumped `67.86..84.88 px` (`delta: 17.02 px`), shrinking/expanding `.bar` `80/220` frames with `26` backward jumps.
- **Mobile Landscape `844x390`**: `#sc` width jumped `58.94..74.22 px` (`delta: 15.28 px`), shifting `.bar` `112/220` frames with `23` backward jumps.
- `js/ui.js` assigned `style.width = pct` every physics tick (`runUpdate`) with `::after` thumb anchored to width and `box-shadow` glow; `#rnSpdFill` fought a `width` CSS transition; shield/boost cells rebuilt `innerHTML`.

### Fix Applied
- Locked `.hud` grid columns with explicit `minmax(...)` widths and `contain: layout style` on `.hb` in [runner.css](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/runner.css), applied `Share Tech Mono` + `font-variant-numeric: tabular-nums` + reserved `ch` widths on `#sc` (`6ch`), `#bs` (`5ch`), `#spd` (`4.5ch`), `#rnVolt` (`4.2ch`), `#lv` (`5.8ch`).
- Replaced `#pg` width animation & `::after` marker with `contain: layout paint; overflow: hidden` on `#pgBar`, GPU-composited `transform: scaleX(...)` on `#pg`, and a separate `#pgThumb` element in [runner.html](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/runner.html#L72) animated with `transform: translateX(...)` using pixel width measured via `ResizeObserver` in [js/ui.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/ui.js).
- Converted `#rnSpdFill` to `transform: scaleX(...)` (removed `transition: width`) and switched shield/boost cells to diffed class updates on cached DOM nodes.
- Moved `syncHud()` from physics substeps in [js/game.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/game.js) to once per `requestAnimationFrame` using interpolated run time `prt + (rt - prt) * alpha`, with smooth level-wrap snap at level change and thresholded DOM writes (`>= 0.0005`).

### Verification Evidence (Post-Final-Edit, [tools/qa-bug2.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/tools/qa-bug2.js))
| Scenario | Frames | Resets | `.bar` W/H/X Variance | `#sc`/`#spd` Width Delta | Backward Thumb Jumps |
|---|---|---|---|---|---|
| `desktop-1x-100%-30s` (`1280x720`) | `1800` | `1` | **`0 / 0 / 0 px`** | **`0 / 0 px`** | **`0`** (`PASS`) |
| `desktop-125%zoom` | `272` | `0` | **`0 / 0 / 0 px`** | **`0 / 0 px`** | **`0`** (`PASS`) |
| `mobile-port-dpr2` (`360x640`) | `271` | `0` | **`0 / 0 / 0 px`** | **`0 / 0 px`** | **`0`** (`PASS`) |
| `mobile-port-dpr3` (`360x640`) | `271` | `0` | **`0 / 0 / 0 px`** | **`0 / 0 px`** | **`0`** (`PASS`) |
| `mobile-land-dpr2` (`844x390`) | `271` | `0` | **`0 / 0 / 0 px`** | **`0 / 0 px`** | **`0`** (`PASS`) |

Bonus perf impact observed in [tools/qa-report.json](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/tools/qa-report.json): eliminating per-tick HUD layout/DOM churn raised `4x` CPU throttled FPS across `Auto`/`Med`/`Low` from `48.4–50.8 avgFps` (`29.9 p95Fps`) to **`59.1–60.6 avgFps` (`59.5 p95Fps`)**.

---

## BUG 3: "FULL" Fullscreen Button Does Not Work Properly
### Reproduced Root Cause ([tools/repro-bugs.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/tools/repro-bugs.js))
- `@media (max-width: 600px)` hid `#fs` (`#gfx, #fs { display: none; }`).
- `js/ui.js` hid `#fs` whenever `!document.fullscreenEnabled`, blocking fallback on iOS Safari / restricted environments.
- Clicking `#fs` targeted `document.documentElement` with no `:fullscreen` / `:-webkit-full-screen` layout rules in `runner.css`, so `.card` stayed capped (`932x696`, canvas `901x467` on `1280x720`; overflowed vertically `844x436` in `844x390` landscape).
- Moving `#shop`, `#lb`, `#cfg` to `document.body` would exclude modals from an inner fullscreen element's top layer.

### Fix Applied
- Added `id="gameRoot"` to `.wrap` and `#rnFsTip` toast in [runner.html](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/runner.html), keeping `#shop`, `#lb`, and `#cfg` appended to `#gameRoot` (inside fullscreen top-layer, outside `.card`'s `clip-path`).
- Removed `#fs` from mobile `display: none`, added full `#gameRoot:fullscreen`, `#gameRoot:-webkit-full-screen`, and `html.rn-pseudo-fs` CSS rules in [runner.css](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/runner.css) (zero margins/padding, `clip-path: none`, `100vw x 100dvh/100svh`, safe-area padding, docked touch button, landscape grid `.stage` stretch, modal `#lb` handling).
- Implemented synchronous user-gesture `toggleFullscreen()` / `exitFullscreen()` / `enterPseudoFs()` in [js/ui.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/ui.js) with vendor prefixes, `fullscreenchange`/`webkitfullscreenchange`/`msfullscreenchange` state sync (`Full` <-> `Exit`), one-time iOS standalone Home Screen tip, and Android/Chrome `screen.orientation.lock('landscape')` (`try/catch`, native only).
- Added desktop `F` shortcut + `Esc` handling, fullscreen blur/visibility/orientation auto-pause guard (`fsTransitionUntil`), pointer reset, and immediate/delayed `resize()` + `applyView(true)` in [js/game.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/game.js). Frame-breakout protection (`if (top !== self)`) remains intact; embedded fullscreen failures gracefully fall back to `rn-pseudo-fs`.

### Verification Evidence (Post-Final-Edit, [tools/qa-bug3.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/tools/qa-bug3.js))
- **Desktop Native (`1280x720`)**: `fsId: "gameRoot"`, `root: 1280x720`, `canvas: 1266x547`, `btn: "Exit"`, `shopVis: true` in fullscreen, `Esc` exited cleanly (`fsEl: null`, `btn: "Full"`, `canvas: 901x502`), `F` toggled fullscreen ON (`gameRoot`) and OFF (`null`), `0` errors.
- **Forced Pseudo-Fullscreen (`requestFullscreen = undefined`, `fullscreenEnabled = false`)**:
  - `390x844` portrait: `hasClass: true`, `root: 390x844`, `canvas: 376x551`, `tjVisible: true`, `20s` bot run (`score: 568`, `st: "run"`), clean Exit (`hasClass: false`, `btn: "Full"`).
  - `844x390` landscape: `hasClass: true`, `root: 844x390`, `canvas: 830x266`, `tjVisible: true`, `20s` bot run (`score: 771`, `st: "run"`), clean Exit.

---

## BUG 4: Synchronized WebAudio BGM Engine
### Reproduced Root Cause
- Original [js/audio.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/audio.js) polled via `setInterval(..., 90)` with `0.16s` lookahead and cumulative `nextStepTime += sixteenth` float addition.
- `scheduleMusicNotes()` changed BPM & root key immediately mid-bar on speed/world changes, did not reset/quantize across pause/resume/reboot/mute transitions (`if (nextStepTime < now) nextStepTime = now + 0.04`), created per-note noise filters without `onended` disconnect or polyphony caps, and lacked `latencyHint: 'interactive'`, `onstatechange` recovery, and master limiter.

### Fix Applied
- Rebuilt [js/audio.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/audio.js) as a singleton sample-accurate lookahead scheduler (`POLL_MS = 20`, `LOOKAHEAD_SEC = 0.135`, backed synchronously by `requestAnimationFrame` `AUDIO.tick()`):
  - `AudioContext({ latencyHint: 'interactive' })`, `onstatechange` recovery + global gesture unlock in [js/game.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/game.js).
  - `masterGain -> masterLimiter (DynamicsCompressorNode) -> destination`, separated `sfxGain`, `musicFadeGain -> musicGain -> musicDuck`, `ambGain`, pre-baked `noiseBuf`, `hatBuf`, `snareBuf`, `ambBuf`, `MAX_VOICES = 16` polyphony guard, `onended` node cleanup.
  - Integer-step epoch timing (`epochStartTime + epochStep * stepDur`), bar-quantized world/BPM transitions (`barStep & 15 === 0`) with smooth gain crossfade, backlog catch-up skip preserving exact bar/step phase (`skippedSteps`), single shared `stepAtTime()` scheduling kick/bass/arp/snare/hat on one step clock, clean `music.start()` downbeat on Reboot, `music.pause()`/`resume()` aligned to beat, and `music.fadeOutGameOver()` (~1-bar fade preserved in `syncBuses()`).
  - Added beat-synced via pulse hook (`getBeatPulse()`, off in reduced motion) and live `?debug=1` audio telemetry pill (`AUD ... bpm ... sch: v: lat: skp:`) in [js/renderer.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/js/renderer.js).

### Verification Evidence (Post-Final-Edit, [tools/qa-bug4.js](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/tools/qa-bug4.js))
- **`OfflineAudioContext` Bar Render (`renderOfflineBars(4, 2)`)**: `64/64` events scheduled (`bpm: 114`), `audioPeak: 0.0923`, **`maxErrMs: 0`** across kick, bass, arp, snare, and hat layers.
- **Stress Sequence** (50x pause/resume, 12x debug world/variant switches, 20x mutes, 10x fullscreen switches, 10x `visibilitychange` hide/show, 20x reboot starts, 3x viewport resizes): ended `ctxState: "running"`, `activeSchedulers: 1`, `duplicateSteps: 0`, `pastNotes: 0`, `maxGridErrMs: 0`.
- **3-Minute (180s) `4x` CPU Throttle Soak (`108` bars / `1,690+` steps)**:
  - `MAX_SCHEDULERS_SEEN: 1`
  - `p95LatenessMs: 1.33 ms` (under `< 15 ms` limit)
  - `duplicateSteps: 0`, `pastNotes: 0`, `maxGridErrMs: 0` (`< 2 ms` limit), `skippedSteps: 6` handled phase-safely on a transient `236 ms` hitch, `liveVoices: 3..7`, `ERRORS: []`, **`BUG4_PASS: true`**.

---

## Remaining Notes
- **Git Commits**: `git` CLI is not installed on this Windows host (`.git` absent), so changes remain in the working workspace alongside untouched [runner.original.html](file:///c:/Users/johnc/Desktop/Nooblab/Antigravity%20Port%20mainm/runner.original.html) instead of four separate git commits.
- **Audio Listening**: Objective timing/PCM amplitude/grid checks ran in headless Chromium and `OfflineAudioContext`; perceptual human listening is not performed directly by automated tools.
