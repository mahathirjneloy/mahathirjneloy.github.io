# ARCHITECTURE_NOTES.md — Audit of Original `runner.html`

> Audited file: `runner.html` (4,314 lines, single-file HTML5 Canvas 2D endless runner, ~248 KB).

## 1. Document Head, CSP, Includes & Storage
- **CSP (`<meta http-equiv="Content-Security-Policy">`, line 2):**
  - `default-src 'self'`
  - `script-src 'self' 'unsafe-inline' https://www.gstatic.com https://www.google.com https://*.firebasedatabase.app`
  - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`
  - `font-src https://fonts.gstatic.com` *(Note: lacks `'self'`; adding `'self'` is required if self-hosting `.woff2` fonts under `assets/fonts/`.)*
  - `img-src 'self' data: blob:`
  - `connect-src`: `'self'`, Formspree, Abacus, GitHub API, Firebase RTDB (`https`/`wss`), IdentityToolkit, SecureToken, Firebase App Check, Google.
- **External Includes (must be preserved):**
  - `theme.css` (line 163): applies square corners (`border-radius: 0 !important`), cut-corner `clip-path` on `.card`, `.panel`, `.game`, and fixed PCB SVG background on `html::before`.
  - `cursor.css?v=150623` (line 368) & `cursor.js?v=150623` (line 4296): shared custom PCB cursor on fine pointers.
  - `<style id="vt-fade">` (line 369) & `<script type="speculationrules">` + `<script id="fast-nav">` (lines 4297–4314).
- **Cookie Mirror & Persistence (`#mj-coins-v1`, lines 333–357):**
  - `KEYS`: `moja-runner-coins`, `moja-runner-skins`, `moja-runner-skin`, `moja-runner-tyre`, `moja-runner-eyes`, `moja-runner-name`, `moja-runner`, `moja-runner-trails`, `moja-runner-trail`, `moja-runner-up`, `moja-runner-gfx`, `moja-runner-tut`, `moja-runner-tut2`.
  - Season guard checks `localStorage.getItem('moja-runner-season') !== '2'` (must NOT be bumped).
  - Wraps `Storage.prototype.setItem` to mirror `KEYS` into cookie `mjsave` (180 ms debounce + `pagehide` / `beforeunload` / `visibilitychange` flush).

## 2. Game Loop & Fixed Timestep (`loop`, `update`, `runUpdate`)
- **Timestep Constants:** `STEP = 0.5` (nominal 120 ticks/sec since `dt = Math.min(ms / 16.667, 3)` where 1.0 = 16.667 ms).
- **Accumulator (`loop`, lines 4215–4232):**
  - Runs up to `n < 8` fixed steps per RAF; resets `acc = 0` on overflow or pause.
  - During `st === 'run'`, calls `update(STEP * pace)`.
  - `pace = Math.max(0.72, Math.min(1, (W - PX) / 708))` — slows time to 72% on narrow/portrait viewports so reaction window remains playable.
  - Active run time `rt += dt / pace / 60`.
  - **Time dilation in `update(dt)` (lines 1691–1695):** `hitStopUntil` freezes `update`, `deathSlowT` scales `dt *= 0.30`, `apexSlowT` scales `dt *= 0.55`.
  - **Render interpolation (`snap`, `renderI`, lines 4188–4208):** stores `px/py` prior to `update()`, interpolates by `a = acc / STEP`, renders, and restores.

## 3. Speed Curve & Visibility Cap (`SPEED_CFG`, `spVisCap`, `applyView`)
- **Speed curve (`SPEED_CFG`, lines 441–478):**
  - `base = 5` px/frame-unit, `maxMult = 4.0`.
  - Fritsch-Carlson monotone cubic interpolation across `[0s: 1.0x, 90s: 2.5x, 180s: 3.0x, 300s: 3.5x]`, hyperbolic asymptote toward `4.0x` past 300 s.
  - `spVisCap(W, pace)` caps `sp` so any obstacle (including `rover` at `maxVx = 2.4`) stays visible for at least `minVisSec + visPadSec = 0.53s` before reaching `PX + 9`.
- **Camera Zoom (`applyView`, `calcReqW`, lines 1728–1775):**
  - Base logical width `baseW = viewW < 600 ? 420 : 800`, zooms out up to `1.35x` (`1080` desktop / `567` mobile) as speed rises, plus `camKick` on boost.
  - Guarantees `oy >= 32` px headroom above `y = 0` via `scale = Math.min(viewW / camW, viewH / (H + 46))`.

## 4. Physics & Player Controller (`runUpdate`, `hy`, `slope`, `hitAt`)
- **Coordinates:** `H = 260`, `G = 208`, `PX = 92`.
- **Jump Physics (lines 1545–1601):**
  - Gravity `0.6` px/frame-unit² (`1.7` if `held.duck && p.vy > 0`).
  - Single jump `p.vy = -12` -> discrete `JUMP_LUT` with `STEP = 0.5` reaches `JUMP_PEAK = 117.0 px` over `T_FULL = 39.5` frame-units (~658 ms at `pace = 1`).
  - Variable jump cut: `if (!p.boosted && !held.jump && p.vy < -6 && p.jt > 6) p.vy = -6;` — abruptly clamps at `vy = -6`, waits 6 units before cutting, and does NOT apply to boosted jumps.
  - Jump buffer `p.buf = 8` frame-units (~133 ms); coyote time `FEAT.coyote = 5` frame-units (~83 ms) when over a pit.
  - Lip assist catches far pit edges within `10 px` below `G` if `!p.walkFall`.
- **Terrain & Slopes (`rawHy`, `hy`, `slope`, lines 587–602):**
  - `rawHy(u)` returns `0` for `u <= 520`, then blends sinusoidal hills `(-13 + 23*(0.7*sin(u/170) + 0.3*sin(u/67+1.3)))`.
  - `hy(x)` smoothly eases height to `0` within `pitFlatPad = 90` px of every pit lip using smoothstep.
  - `mv = sp * (1 + slope(PX) * 0.7)` (`slopeMin = 0.86`, `slopeMax = 1.142`) — instant ground speed change, no momentum.
- **Collision (`hitAt`, lines 1445–1449, 1635–1655):**
  - Player AABB: `[PX - 9, PX + 9]` x `[py - ph + 7, py - 3]` (`ph = 46` standing, `26` ducking).
  - Obstacle AABB: `[ox + ix, ox + o.w - ix]` x `[o.y + 3, o.y + o.h - 3]`.
  - Swept substepping (`slices = ceil(max(dx, dy) / 4)`) prevents tunneling at high speed.

## 5. Double-Tap / 2x Super Jump (`press`, `triggerSuperJump`, `calibrateSuperVy`)
- **State machine (`superSt`):** `'ready'`, `'active'`, `'recharge'` (`superCd` counts down `rechargeSec()` = 0.55s base to 0.20s at Upgrade Lv5 after landing).
- **Diagnosed Defects:**
  1. **Mixed clocks:** `p.launchT` and `dtWindowNow()` (280 ms desktop / 320 ms touch) use `performance.now()` (wall-clock), while physics runs on `STEP * pace`, `apexSlowT`, and pause.
  2. **Apex cutoff & short window:** `press()` requires `p.vy <= 1` AND `(now - p.launchT) <= dtWindowNow()`. Since single jump reaches apex at ~330 ms, any tap near or after apex fails silently, and `now - p.launchT` often expires before peak.
  3. **Absolute apex calibration (`calibrateSuperVy`):** targets `superApex = 162 px`, causing huge impulse spikes late in the rise and weak pulses early. Also `dtStep = STEP * pace` differs from `SUPER_LUT` (`STEP`).
  4. **Pointer lock (`lastJumpPointer`):** ignores other pointers until `pointerup`; missed `pointercancel`/`pointerleave` permanently locks out touch jumps.
  5. **No variable cut on boost** and no buffered pre-takeoff double-tap support.

## 6. Obstacle Roster (`HAZ`, `DEF`, `DRAW`) & Spawner Fairness
- **15 Active Hazards + 1 Unused (`orb`):**
  - Ground single-jump: `res` (20x46), `cap` (28x40), `led` (22x42), `ind` (34x34), `ic` (64x24), `pins` (52x18), `gear` (32x32, `vx=1.4`), `tr` (30x64), `rover` (36x26, `vx=2.4`), `laser` (80x40).
  - Duck-required / aerial: `drone` (42x22, `fy=52` -> bottom at `G-30`, **requires duck**), `dronehi` (42x22, `fy=100` -> bottom at `G-78`).
  - Tall (2x jump): `tesla` (30x142, `ix=9`), `server` (42x146, `ix=9`), `stack` (38x140, `ix=9`), `pylon` (36x144, `ix=9`).
  - Gaps: `pit` (LV2+, double pits LV8+).
- **Tall Hazard Fairness Flaw:**
  - `SUPER_LUT` gives `SUPER_VY0 = -14.0935`, `T_FULL_SUPER = 46.5`, peak `162 px`.
  - Tall obstacles are `140–146 px` tall (`o.y + 3 = G - 143` for `server`), leaving only `16–22 px` vertical margin (`tClear(146) = 16.5` frame-units = 275 ms total above top, minus horizontal crossing width `24 + 18 = 42 px`). Coupled with the 280 ms wall-clock gate and `vy <= 1`, normal players fail frequently even when double-tapping.
- **Spawner (`planPattern`, `planPit`, `planTall`, `readyToSpawn`, lines 1204–1437):**
  - Uses `Math.random()` (unseeded).
  - `readyToSpawn()` computes worst-case clearance `aClearMax + afterClear + reactTicks + preNext` plus `airLandTicks` across active obstacles and gaps, and checks `superReadyInSec()` before spawning tall hazards.
  - Note: `drone` uses `kind: 'duck'`, `dronehi` uses `kind: 'high'`.

## 7. World Cache, Particle Pool, Quality Tiers & Performance Smells
- **Worlds (`WORLDS`, lines 2213–2981):** 10 worlds × 3 variants (`Day`, `Night shift`, `Ion storm`), 4 parallax layers (`l1..l4`) + sky/vignette/laneHaze/groundTile/pitTex built incrementally over 6 frames (`stepWarmWorld`). Cross-faded using `compCv`.
- **Particle Pool (`PT_POOL`, line 605):** 500 pre-allocated objects; caps `[260, 160, 90, 40]` across `qlv = 0..3`.
- **Bloom (`renderBloom`, lines 3971–3998):** 64-slot `BQ` queue drawn to quarter-res `bloomCv`, downsampled to `bloomTmp`, upsampled additively.
- **Hot-Path Performance Issues:**
  - `robot()` creates 2–3 `CanvasGradient` objects per frame; `DRAW.stack()` creates 1 per frame.
  - Every obstacle re-executes full multi-stroke vector paths (`rimFill`) each frame instead of drawing from DPR-aware offscreen sprites.
  - `.filter()` allocations every frame on `ob`, `pk`, `en`, `gaps`, `pops`, `rings`, `ghosts`, `pitDecals`.
  - `qlv === 0` tiles `128x128` grain over the full canvas pixel grid + `soft-light` + `chromCv` redraws every frame.
  - `screenPill()` and `drawScreenUI()` reassign `c.font` and call `measureText()` every frame.
  - `hy(x)` scans `gaps` on every ground texture tick inside `drawWorldGround()`.

## 8. Shop, Leaderboard & Debug Tools
- **Shop (`#shop`, lines 821–899):** 5 tabs (`Skins` 11, `Tyres` 6, `Eyes` 7, `Trails` 6, `Upgrades` 5 × 5 levels). Renders previews via `preview()` calling `robot()` with a stub `p` object.
- **Leaderboard (`#lb`, lines 901–1055, 4236–4252):** Firebase RTDB + Anonymous Auth + ReCaptchaEnterprise App Check. `window.LB = { start, submit, watch }`. Docked panel on wide screens (`>=1100x521`), below card on medium, modal on short landscape; top-3 `#podium` on idle; `#mj-endcard-*` end card with SVG mascot & stats.
- **Debug (`?debug=1`):** Keys `0-9` (worlds), `V` (variant), `T` (tall), `O` (pit), `H` (hitboxes), `B` (bot), `F` (FPS).
