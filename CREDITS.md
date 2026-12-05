# CREDITS & Open-Source Attributions

MOJA: Spark Runner uses the following free, open-source libraries and fonts, all vendored/self-hosted locally with no third-party CDN tracking:

## Vendored JavaScript Libraries (`/vendor/`)

| Name | Version | License | Size (Raw / Gzipped) | Rationale |
|---|---|---|---|---|
| **matter-js** | 0.20.0 | MIT | 83.5 KB / 26.0 KB | Used strictly for secondary rigid-body physics: Bhombola's jointed death ragdoll breakup and shield-shatter obstacle debris bouncing on terrain. The main player controller remains custom and deterministic. |
| **simplex-noise** | 4.0.3 | MIT | 19.1 KB / 4.9 KB | Provides fast 2D Simplex noise and divergence-free curl turbulence for realistic swirling smoke and exhaust plumes. |
| **seedrandom** (`alea.min.js`) | 3.0.5 | MIT | 1.0 KB / 0.5 KB | Deterministic seeded PRNG (`alea`) powering reproducible procedural obstacle runs, `?seed=` debug replays, and the headless fairness simulator. |

Total vendored JS footprint: **~31.4 KB gzipped** (well under the ~250 KB budget). Upstream license files are preserved inside each `/vendor/<name>/` directory.

## Self-Hosted Fonts (`/assets/fonts/`)

| Family | Weights | License | Total Size | Usage |
|---|---|---|---|---|
| **Orbitron** | 600, 700, 800 | SIL OFL 1.1 | ~19.7 KB (`woff2`) | Telemetry headings, score counters, level cards, primary call-to-action controls. |
| **Rajdhani** | 500, 600, 700 | SIL OFL 1.1 | ~46.5 KB (`woff2`) | Crisp technical UI body copy and shop/modal text legible down to 360px width. |
| **Share Tech Mono** | 400 | SIL OFL 1.1 | ~13.5 KB (`woff2`) | Terminal boot log, voltage/clock readouts, PCB silkscreen labels, and component part numbers. |

License texts (`OFL-*.txt`) are stored alongside the `.woff2` files in `/assets/fonts/`.

## Built Deliberately by Hand
- **Custom Kinematic Player Controller (`js/physics.js`)**: Hand-tuned fixed-step (`STEP = 0.5`) arc with apex hang, heavier fall, variable cut on both jumps, tick-based buffer/coyote timers, hybrid air-boost solver, spring-damper wheel suspension, and slope momentum.
- **Verlet Antenna Chain (`js/physics.js`)**: ~55-line Verlet cable solver reacting to gravity, jump impulse, and wind speed.
- **Procedural Electronics Registry & Offscreen Sprite Baker (`js/obstacles.js`)**: Crisp DPR-aware procedural Canvas 2D electronics (E12 color-coded resistors, capacitors, ICs, servos, pistons, lasers, hover/dive drones, slim tall towers) baked to offscreen sprites at runtime.
- **Multi-Bus WebAudio Synth & Generative Music (`js/audio.js`)**: Zero-dependency procedural SFX synthesizer (`master`, `sfx`, `music`, `ambient` buses) with stereo proximity panning and a lightweight per-world generative synthwave sequencer.
