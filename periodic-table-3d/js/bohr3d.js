/*
 * 3D Periodic Table - Interactive Three.js 3D Bohr model with smooth transitions, raycast tooltips,
 * visibility/offscreen pause, GPU disposal, and 2D SVG fallback.
 */
(function (root) {
  "use strict";
  var PT3D = (root.PT3D = root.PT3D || {});

  // Curated balanced 3D tilts per shell so rings intersect gracefully like Image 1
  var SHELL_TILTS = [
    [0.52, 0.25, 0.18],
    [-0.58, 0.42, -0.35],
    [0.24, -0.68, 0.78],
    [1.08, 0.35, -0.45],
    [-0.95, -0.42, 0.55],
    [0.78, -0.82, -0.25],
    [-0.36, 0.92, 0.62]
  ];

  function createSeededRandom(seed) {
    var s = (seed * 9301 + 49297) % 233280;
    return function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  function makeGlowTexture() {
    var canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    var ctx = canvas.getContext("2d");
    var grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 32);
    grad.addColorStop(0, "rgba(74, 222, 128, 0.92)");
    grad.addColorStop(0.32, "rgba(34, 197, 94, 0.55)");
    grad.addColorStop(0.7, "rgba(22, 163, 74, 0.14)");
    grad.addColorStop(1, "rgba(22, 163, 74, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    var tex = new root.THREE.CanvasTexture(canvas);
    return tex;
  }

  function makeNucleusGlowTexture() {
    var canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    var ctx = canvas.getContext("2d");
    var grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 255, 255, 0.45)");
    grad.addColorStop(0.5, "rgba(255, 255, 255, 0.14)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    return new root.THREE.CanvasTexture(canvas);
  }

  function resolveAccentHex(category) {
    var cs = root.getComputedStyle(document.documentElement);
    var val = cs.getPropertyValue("--cat-" + category + "-accent").trim();
    return val || "#1565e0";
  }

  function createBohrController() {
    var wrapEl = document.getElementById("pt3d-bohr-wrap");
    var hostEl = document.getElementById("pt3d-bohr-host");
    var tooltipEl = document.getElementById("pt3d-bohr-tooltip");
    var playBtn = document.getElementById("pt3d-bohr-play-btn");
    var playIcon = document.getElementById("pt3d-bohr-play-icon");
    var resetBtn = document.getElementById("pt3d-bohr-reset-btn");
    var fsBtn = document.getElementById("pt3d-bohr-fs-btn");

    var isPaused = false;
    var currentElement = null;
    var isVisibleInViewport = true;
    var isTabVisible = !document.hidden;
    var reducedMotion = PT3D.prefersReducedMotion();

    function updatePlayIcon() {
      if (!playIcon) return;
      if (isPaused) {
        playIcon.innerHTML = '<polygon points="7,5 19,12 7,19"></polygon>';
        playBtn.setAttribute("aria-label", "Play 3D animation");
      } else {
        playIcon.innerHTML = '<rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect>';
        playBtn.setAttribute("aria-label", "Pause 3D animation");
      }
    }

    // 2D SVG Fallback if WebGL unavailable
    function createFallback2D() {
      var svgNS = "http://www.w3.org/2000/svg";
      var svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", "0 0 320 320");
      svg.setAttribute("aria-hidden", "true");
      hostEl.innerHTML = "";
      hostEl.appendChild(svg);

      var electronNodes = [];
      var rafId = 0;
      var lastT = performance.now();

      function build2D(el) {
        svg.innerHTML = "";
        electronNodes = [];
        if (!el) return;

        var cx = 160;
        var cy = 160;
        var shells = el.shells || [1];
        var maxR = 132;
        var minR = 46;
        var count = shells.length;

        for (var i = 0; i < count; i++) {
          var r = count === 1 ? 85 : minR + ((maxR - minR) * i) / (count - 1);
          var ring = document.createElementNS(svgNS, "ellipse");
          ring.setAttribute("cx", cx);
          ring.setAttribute("cy", cy);
          ring.setAttribute("rx", r);
          ring.setAttribute("ry", r * 0.44);
          ring.setAttribute("fill", "none");
          ring.setAttribute("stroke", "#9aa0a6");
          ring.setAttribute("stroke-opacity", "0.65");
          ring.setAttribute("stroke-width", "1.4");
          var angleDeg = (i * 42 - 28);
          ring.setAttribute("transform", "rotate(" + angleDeg + " " + cx + " " + cy + ")");
          svg.appendChild(ring);

          var eCount = shells[i];
          var speed = (reducedMotion ? 0.25 : 1.1) / (1 + i * 0.35);
          for (var e = 0; e < eCount; e++) {
            var dot = document.createElementNS(svgNS, "circle");
            dot.setAttribute("r", "4.2");
            dot.setAttribute("fill", "#22c55e");
            svg.appendChild(dot);
            electronNodes.push({
              el: dot,
              rx: r,
              ry: r * 0.44,
              tiltRad: (angleDeg * Math.PI) / 180,
              theta: (e / eCount) * Math.PI * 2,
              speed: speed
            });
          }
        }

        // Nucleus cluster
        var rng = createSeededRandom(el.number);
        var total = Math.min(28, el.number + PT3D.computeNeutrons(el));
        var protonTarget = Math.max(1, Math.round((el.number / (el.number + PT3D.computeNeutrons(el) || 1)) * total));
        for (var k = 0; k < total; k++) {
          var rad = Math.sqrt((k + 0.5) / total) * 18;
          var ang = k * 2.39996 + rng() * 0.3;
          var nuc = document.createElementNS(svgNS, "circle");
          nuc.setAttribute("cx", cx + Math.cos(ang) * rad);
          nuc.setAttribute("cy", cy + Math.sin(ang) * rad);
          nuc.setAttribute("r", "4.8");
          nuc.setAttribute("fill", k < protonTarget ? "#ef4444" : "#2563eb");
          svg.appendChild(nuc);
        }
      }

      function animate2D(now) {
        rafId = requestAnimationFrame(animate2D);
        if (isPaused || !isVisibleInViewport || !isTabVisible) {
          lastT = now;
          return;
        }
        var dt = Math.min(0.05, (now - lastT) / 1000);
        lastT = now;
        for (var i = 0; i < electronNodes.length; i++) {
          var item = electronNodes[i];
          item.theta += item.speed * dt;
          var lx = Math.cos(item.theta) * item.rx;
          var ly = Math.sin(item.theta) * item.ry;
          var cosT = Math.cos(item.tiltRad);
          var sinT = Math.sin(item.tiltRad);
          item.el.setAttribute("cx", (160 + lx * cosT - ly * sinT).toFixed(1));
          item.el.setAttribute("cy", (160 + lx * sinT + ly * cosT).toFixed(1));
        }
      }
      rafId = requestAnimationFrame(animate2D);

      playBtn.addEventListener("click", function () {
        isPaused = !isPaused;
        updatePlayIcon();
      });

      return {
        setElement: function (el) {
          currentElement = el;
          build2D(el);
        },
        resetView: function () {},
        refreshTheme: function () {},
        destroy: function () { cancelAnimationFrame(rafId); }
      };
    }

    if (typeof root.THREE === "undefined") {
      return createFallback2D();
    }

    var THREE = root.THREE;
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch (e) {
      return createFallback2D();
    }

    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setClearColor(0x000000, 0);
    hostEl.innerHTML = "";
    hostEl.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    var defaultCamPos = new THREE.Vector3(0, 1.8, 14.5);
    camera.position.copy(defaultCamPos);

    var controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 6.5;
    controls.maxDistance = 24;
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = 0.85;

    var idleTimer = null;
    controls.addEventListener("start", function () {
      controls.autoRotate = false;
      if (idleTimer) clearTimeout(idleTimer);
    });
    controls.addEventListener("end", function () {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(function () {
        if (!isPaused && !reducedMotion) controls.autoRotate = true;
      }, 3000);
    });

    // Studio Lighting for glossy nucleons & glowing electrons
    var ambLight = new THREE.AmbientLight(0xffffff, 0.44);
    scene.add(ambLight);

    var hemiLight = new THREE.HemisphereLight(0xffffff, 0x64748b, 0.34);
    scene.add(hemiLight);

    var keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(6, 9, 8);
    scene.add(keyLight);

    var rimLight = new THREE.DirectionalLight(0xcbd5e1, 0.45);
    rimLight.position.set(-7, -5, -6);
    scene.add(rimLight);

    // Shared reusable geometries & materials
    var nucleonGeo = new THREE.SphereGeometry(0.185, 22, 22);
    var electronGeo = new THREE.SphereGeometry(0.118, 18, 18);
    var trailGeo = new THREE.SphereGeometry(0.055, 10, 10);

    var protonMat = new THREE.MeshPhysicalMaterial({
      color: 0xd91e2a,
      emissive: 0x260307,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12
    });

    var neutronMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d4ed8,
      emissive: 0x051138,
      roughness: 0.2,
      metalness: 0.08,
      clearcoat: 0.8,
      clearcoatRoughness: 0.12
    });

    var electronMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x15803d,
      emissiveIntensity: 0.65,
      roughness: 0.18,
      metalness: 0.08
    });

    var glowTexture = makeGlowTexture();
    var nucleusGlowTexture = makeNucleusGlowTexture();

    var rootGroup = new THREE.Group();
    scene.add(rootGroup);

    var nucleusGroup = new THREE.Group();
    rootGroup.add(nucleusGroup);

    var nucleusGlowSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: nucleusGlowTexture,
        color: 0x955600,
        transparent: true,
        opacity: 0.42,
        depthWrite: false
      })
    );
    nucleusGlowSprite.scale.set(3.2, 3.2, 1);
    rootGroup.add(nucleusGlowSprite);

    var activeShellsGroup = null;
    var outgoingTransitions = [];
    var incomingProgress = 1;
    var nucleusScaleAnim = 1;
    var nucleonData = [];
    var shellEntries = [];
    var hoveredShellIndex = -1;
    var hoveredNucleus = false;

    function disposeGroup(group) {
      if (!group) return;
      group.traverse(function (obj) {
        if (obj.geometry && obj.geometry !== nucleonGeo && obj.geometry !== electronGeo && obj.geometry !== trailGeo) {
          obj.geometry.dispose();
        }
        if (obj.material && obj.material !== protonMat && obj.material !== neutronMat && obj.material !== electronMat) {
          if (Array.isArray(obj.material)) {
            for (var i = 0; i < obj.material.length; i++) obj.material[i].dispose();
          } else {
            obj.material.dispose();
          }
        }
      });
    }

    function getBaseRingColor() {
      return document.documentElement.getAttribute("data-theme") === "dark" ? 0x94a3b8 : 0x9aa0a6;
    }

    function buildNucleus(el) {
      while (nucleusGroup.children.length > 0) {
        nucleusGroup.remove(nucleusGroup.children[0]);
      }
      nucleonData = [];

      var protons = el.number;
      var neutrons = PT3D.computeNeutrons(el);
      var totalReal = protons + neutrons;
      var maxSpheres = 78;
      var renderTotal = Math.min(totalReal, maxSpheres);
      var renderProtons = Math.max(1, Math.round((protons / Math.max(1, totalReal)) * renderTotal));

      var rng = createSeededRandom(el.number * 37 + 11);
      var clusterRadius = 0.24 + Math.pow(totalReal, 1 / 3) * 0.165;
      var nucleonScale = Math.max(0.76, 1.12 - Math.pow(renderTotal, 0.25) * 0.11);

      // Build mixed sequence of protons/neutrons so colors intermingle evenly
      var types = [];
      for (var i = 0; i < renderTotal; i++) {
        types.push(i < renderProtons ? "p" : "n");
      }
      for (var k = types.length - 1; k > 0; k--) {
        var j = Math.floor(rng() * (k + 1));
        var tmp = types[k];
        types[k] = types[j];
        types[j] = tmp;
      }

      var goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (var n = 0; n < renderTotal; n++) {
        var frac = renderTotal === 1 ? 0 : (n + 0.5) / renderTotal;
        var y = 1 - 2 * frac;
        var rSlice = Math.sqrt(Math.max(0, 1 - y * y));
        var theta = goldenAngle * n + rng() * 0.35;
        var radialLayer = renderTotal === 1 ? 0 : Math.pow(rng(), 0.35) * clusterRadius;

        var px = Math.cos(theta) * rSlice * radialLayer;
        var py = y * radialLayer;
        var pz = Math.sin(theta) * rSlice * radialLayer;

        var mesh = new THREE.Mesh(nucleonGeo, types[n] === "p" ? protonMat : neutronMat);
        mesh.position.set(px, py, pz);
        mesh.scale.setScalar(nucleonScale);
        mesh.userData = { kind: "nucleus", protons: protons, neutrons: neutrons };
        nucleusGroup.add(mesh);

        nucleonData.push({
          mesh: mesh,
          base: new THREE.Vector3(px, py, pz),
          phase: rng() * Math.PI * 2,
          speed: 1.8 + rng() * 1.6
        });
      }

      nucleusScaleAnim = 0.72;
      var accentHex = resolveAccentHex(el.category);
      nucleusGlowSprite.material.color.set(accentHex);
      nucleusGlowSprite.scale.setScalar(2.4 + clusterRadius * 2.1);
    }

    function buildShells(el) {
      if (activeShellsGroup) {
        outgoingTransitions.push({ group: activeShellsGroup, t: 0 });
      }

      var group = new THREE.Group();
      group.scale.setScalar(reducedMotion ? 1 : 0.08);
      rootGroup.add(group);
      activeShellsGroup = group;
      incomingProgress = reducedMotion ? 1 : 0;
      shellEntries = [];

      var shells = el.shells || [1];
      var numShells = shells.length;
      var minR = 2.05;
      var maxR = Math.min(5.25, 2.3 + numShells * 0.45);
      var ringBaseHex = getBaseRingColor();
      var accentHex = resolveAccentHex(el.category);

      for (var s = 0; s < numShells; s++) {
        var radius = numShells === 1 ? 3.2 : minR + ((maxR - minR) * s) / (numShells - 1);
        var shellHolder = new THREE.Group();
        var tilt = SHELL_TILTS[s % SHELL_TILTS.length];
        shellHolder.rotation.set(tilt[0], tilt[1], tilt[2]);
        group.add(shellHolder);

        var ringGeo = new THREE.TorusGeometry(radius, 0.021, 10, 96);
        var ringMat = new THREE.MeshBasicMaterial({
          color: ringBaseHex,
          transparent: true,
          opacity: 0.5
        });
        var ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.userData = {
          kind: "shell",
          shellIndex: s,
          shellName: PT3D.getShellName(s),
          electronCount: shells[s]
        };
        shellHolder.add(ringMesh);

        // Invisible thicker hit torus for effortless mouse hover detection
        var hitGeo = new THREE.TorusGeometry(radius, 0.19, 6, 40);
        var hitMat = new THREE.MeshBasicMaterial({ visible: false });
        var hitMesh = new THREE.Mesh(hitGeo, hitMat);
        hitMesh.userData = ringMesh.userData;
        shellHolder.add(hitMesh);

        var electrons = [];
        var eCount = shells[s];
        var orbitSpeed = (reducedMotion ? 0.16 : 0.95) / (1 + s * 0.36);

        for (var e = 0; e < eCount; e++) {
          var angle = (e / eCount) * Math.PI * 2;
          var ePivot = new THREE.Group();
          shellHolder.add(ePivot);

          var eMesh = new THREE.Mesh(electronGeo, electronMat);
          eMesh.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
          eMesh.userData = ringMesh.userData;
          ePivot.add(eMesh);

          var spriteMat = new THREE.SpriteMaterial({
            map: glowTexture,
            transparent: true,
            opacity: 0.78,
            depthWrite: false
          });
          var sprite = new THREE.Sprite(spriteMat);
          sprite.scale.set(0.54, 0.54, 1);
          eMesh.add(sprite);

          // Short motion trail dots behind electron
          var trailMeshes = [];
          for (var tr = 1; tr <= 3; tr++) {
            var tMat = new THREE.MeshBasicMaterial({
              color: 0x4ade80,
              transparent: true,
              opacity: 0.34 - tr * 0.09
            });
            var tDot = new THREE.Mesh(trailGeo, tMat);
            tDot.scale.setScalar(1 - tr * 0.22);
            shellHolder.add(tDot);
            trailMeshes.push(tDot);
          }

          electrons.push({
            mesh: eMesh,
            angle: angle,
            trails: trailMeshes
          });
        }

        shellEntries.push({
          shellIndex: s,
          radius: radius,
          ringMesh: ringMesh,
          ringMat: ringMat,
          hitMesh: hitMesh,
          baseColor: new THREE.Color(ringBaseHex),
          accentColor: new THREE.Color(accentHex),
          orbitSpeed: orbitSpeed,
          electrons: electrons
        });
      }
    }

    function setElement(el) {
      currentElement = el;
      if (!el) return;
      buildNucleus(el);
      buildShells(el);
    }

    // Raycast Hover Tooltips
    var raycaster = new THREE.Raycaster();
    var pointer = new THREE.Vector2(-99, -99);
    var pointerPx = { x: 0, y: 0 };
    var isPointerInside = false;

    function updateTooltip() {
      if (!isPointerInside) {
        hoveredShellIndex = -1;
        hoveredNucleus = false;
        tooltipEl.classList.remove("is-visible");
        return;
      }

      var targets = [];
      for (var n = 0; n < nucleusGroup.children.length; n++) targets.push(nucleusGroup.children[n]);
      for (var s = 0; s < shellEntries.length; s++) {
        targets.push(shellEntries[s].hitMesh);
        for (var e = 0; e < shellEntries[s].electrons.length; e++) {
          targets.push(shellEntries[s].electrons[e].mesh);
        }
      }

      raycaster.setFromCamera(pointer, camera);
      var hits = raycaster.intersectObjects(targets, false);

      if (hits.length > 0) {
        var data = hits[0].object.userData;
        if (data.kind === "nucleus") {
          hoveredShellIndex = -1;
          hoveredNucleus = true;
          tooltipEl.textContent = "Nucleus · " + data.protons + " protons, " + data.neutrons + " neutrons";
        } else if (data.kind === "shell") {
          hoveredNucleus = false;
          hoveredShellIndex = data.shellIndex;
          tooltipEl.textContent = "Shell " + data.shellName + " · " + data.electronCount + (data.electronCount === 1 ? " electron" : " electrons");
        }
        tooltipEl.style.left = Math.min(wrapEl.clientWidth - 180, Math.max(8, pointerPx.x + 12)) + "px";
        tooltipEl.style.top = Math.max(8, pointerPx.y - 30) + "px";
        tooltipEl.classList.add("is-visible");
      } else {
        hoveredShellIndex = -1;
        hoveredNucleus = false;
        tooltipEl.classList.remove("is-visible");
      }
    }

    renderer.domElement.addEventListener("pointermove", function (ev) {
      var rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      isPointerInside = true;
      pointerPx.x = ev.clientX - rect.left;
      pointerPx.y = ev.clientY - rect.top;
      pointer.x = (pointerPx.x / rect.width) * 2 - 1;
      pointer.y = -(pointerPx.y / rect.height) * 2 + 1;
    });

    renderer.domElement.addEventListener("pointerleave", function () {
      isPointerInside = false;
      hoveredShellIndex = -1;
      hoveredNucleus = false;
      tooltipEl.classList.remove("is-visible");
    });

    // ResizeObserver for clean container fitting
    function resize() {
      var w = hostEl.clientWidth;
      var h = hostEl.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }

    if (typeof ResizeObserver !== "undefined") {
      var ro = new ResizeObserver(resize);
      ro.observe(wrapEl);
    } else {
      root.addEventListener("resize", resize);
    }
    resize();

    // Pause when off-screen or tab hidden
    if (typeof IntersectionObserver !== "undefined") {
      var io = new IntersectionObserver(function (entries) {
        isVisibleInViewport = entries[0] ? entries[0].isIntersecting : true;
      }, { threshold: 0.05 });
      io.observe(wrapEl);
    }

    document.addEventListener("visibilitychange", function () {
      isTabVisible = !document.hidden;
    });

    // Controls buttons
    playBtn.addEventListener("click", function () {
      isPaused = !isPaused;
      controls.autoRotate = !isPaused && !reducedMotion;
      updatePlayIcon();
    });

    resetBtn.addEventListener("click", function () {
      camera.position.copy(defaultCamPos);
      controls.target.set(0, 0, 0);
      controls.update();
    });

    fsBtn.addEventListener("click", function () {
      try {
        if (!document.fullscreenElement) {
          var p = wrapEl.requestFullscreen();
          if (p && p.catch) p.catch(function () {});
        } else {
          var ex = document.exitFullscreen();
          if (ex && ex.catch) ex.catch(function () {});
        }
      } catch (e) {}
    });

    // Main render loop
    var lastTime = performance.now();
    var elapsed = 0;

    function animate(now) {
      requestAnimationFrame(animate);
      var dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!isVisibleInViewport || !isTabVisible) return;

      if (!isPaused) {
        elapsed += dt;
      }

      // Outgoing old shell transitions
      for (var o = outgoingTransitions.length - 1; o >= 0; o--) {
        var out = outgoingTransitions[o];
        out.t += dt / 0.28;
        var sOut = Math.max(0.01, 1 - out.t);
        out.group.scale.setScalar(sOut);
        if (out.t >= 1) {
          rootGroup.remove(out.group);
          disposeGroup(out.group);
          outgoingTransitions.splice(o, 1);
        }
      }

      // Incoming new shell morph-in
      if (activeShellsGroup && incomingProgress < 1) {
        incomingProgress = Math.min(1, incomingProgress + dt / 0.55);
        var eased = 1 - Math.pow(1 - incomingProgress, 3);
        activeShellsGroup.scale.setScalar(Math.max(0.08, eased));
      }

      // Nucleus ease & gentle idle jiggle
      if (nucleusScaleAnim < 1) {
        nucleusScaleAnim = Math.min(1, nucleusScaleAnim + dt * 2.6);
      }
      nucleusGroup.scale.setScalar(hoveredNucleus ? nucleusScaleAnim * 1.08 : nucleusScaleAnim);

      if (!isPaused && !reducedMotion) {
        for (var n = 0; n < nucleonData.length; n++) {
          var nd = nucleonData[n];
          var jiggle = Math.sin(elapsed * nd.speed + nd.phase) * 0.014;
          nd.mesh.position.set(nd.base.x + jiggle, nd.base.y - jiggle * 0.7, nd.base.z + jiggle * 0.5);
        }
      }

      // Orbit electrons & update trails + hover ring highlighting
      for (var s = 0; s < shellEntries.length; s++) {
        var sh = shellEntries[s];
        var isHot = hoveredShellIndex === sh.shellIndex;
        sh.ringMat.color.copy(isHot ? sh.accentColor : sh.baseColor);
        sh.ringMat.opacity = isHot ? 0.95 : 0.52;

        for (var e = 0; e < sh.electrons.length; e++) {
          var elItem = sh.electrons[e];
          if (!isPaused) {
            elItem.angle += sh.orbitSpeed * dt;
          }
          var ex = Math.cos(elItem.angle) * sh.radius;
          var ey = Math.sin(elItem.angle) * sh.radius;
          elItem.mesh.position.set(ex, ey, 0);

          for (var tr = 0; tr < elItem.trails.length; tr++) {
            var ta = elItem.angle - (tr + 1) * 0.085;
            elItem.trails[tr].position.set(Math.cos(ta) * sh.radius, Math.sin(ta) * sh.radius, 0);
          }
        }
      }

      updateTooltip();
      controls.update();
      renderer.render(scene, camera);
    }

    updatePlayIcon();
    requestAnimationFrame(animate);

    return {
      setElement: setElement,
      resetView: function () {
        camera.position.copy(defaultCamPos);
        controls.target.set(0, 0, 0);
        controls.update();
      },
      refreshTheme: function () {
        var newHex = getBaseRingColor();
        var accentHex = currentElement ? resolveAccentHex(currentElement.category) : "#1565e0";
        for (var s = 0; s < shellEntries.length; s++) {
          shellEntries[s].baseColor.setHex(newHex);
          shellEntries[s].accentColor.set(accentHex);
        }
        if (currentElement) {
          nucleusGlowSprite.material.color.set(accentHex);
        }
      }
    };
  }

  PT3D.createBohrController = createBohrController;
})(window);
