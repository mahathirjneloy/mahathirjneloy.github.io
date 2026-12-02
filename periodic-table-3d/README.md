# 3D Periodic Table

An interactive, framework-free 3D Periodic Table web application built with HTML, CSS, vanilla JavaScript, and a locally vendored Three.js r147 3D Bohr-model atom viewer.

## Features

- **Full 118-element periodic table** with vivid, WCAG AA contrast-checked category colors, automatic non-truncating element name sizing, diagonal load wave animation, and subtle 3D parallax tilt.
- **Interactive 3D Bohr-model atom** (Three.js + OrbitControls) with a glossy red/blue nucleon cluster, tilted translucent orbital rings, glowing green orbiting electrons with trails, hover shell/nucleus raycasting tooltips, smooth element morph transitions, visibility/off-screen pause, and a 2D SVG fallback if WebGL is unavailable.
- **Detail panel** with superscript atomic number, fun fact for all 118 elements, aligned property list, IUPAC mass interval tooltips, °C / °F / K temperature toggle, and keyboard prev/next navigation.
- **Annotated Element Card** with interactive callout leader lines, oxide acid–base character icons, crystal structure line-art SVGs, physical-state icons, a 2×2 legend box + full icon legend toggle, an expanded modal view, and SVG/PNG download.
- **Explorer controls** via the top-middle search & temperature state slider (`0 K – 6000 K`) and the top-right `⋮` menu (Light/Dark themes, heat-map color modes, 3D tilt toggle, compact tile mode, fullscreen, keyboard shortcuts, and reset view).
- **Responsive design** supporting desktop (`≥ 1280px`), tablet (`768–1279px`), and mobile (`< 768px`) with a horizontally scrollable/pinch-zoomable table, live mini-map, and swipeable bottom sheet.

## How to Run

### 1. Directly from disk (`file://`)
No build step or server is required. Double-click `index.html` inside `periodic-table-3d/` to open it in any modern browser.

### 2. Local static web server (optional)
If you prefer serving over HTTP:

```bash
cd periodic-table-3d
python -m http.server 8080
```

Then open `http://localhost:8080` (append `?debug` to log dataset validation results to the browser console).

## How to Embed on Your Website

1. Upload the entire `periodic-table-3d/` folder to your web host.
2. Link directly to `periodic-table-3d/index.html`, or embed it in any page with an `<iframe>`:

```html
<iframe src="/periodic-table-3d/index.html" style="width:100%;height:90vh;border:0" loading="lazy" title="3D Periodic Table"></iframe>
```

All asset paths are relative, all CSS classes are prefixed with `pt3d-`, and all application JavaScript lives under the `window.PT3D` namespace.

## How to Edit Data or Colors

- **Element dataset:** stored in `data/elements.js` (`window.ELEMENTS` and `window.ELEMENT_CATEGORIES`). Avoid renaming field keys consumed by `js/utils.js`, `js/panel.js`, and `js/card.js`.
- **Category colors & theme tokens:** defined as CSS custom properties (`--cat-*-bg`, `--cat-*-accent`, surface tokens) at the top of `css/base.css` under `:root` and `[data-theme="dark"]`.
- **Default element on load:** controlled by `DEFAULT_ELEMENT` in `js/main.js` (default `32` for Germanium; set to `null` to show the empty prompt state).

## Credits & Bundled Libraries

- **Three.js r147** (`libs/three.min.js` & `libs/OrbitControls.js`) — MIT License.
- **Roboto font** (`assets/fonts/*.woff2`) — Apache License 2.0.
- Element reference data compiled from IUPAC standard atomic weights and standard physical chemistry references.
