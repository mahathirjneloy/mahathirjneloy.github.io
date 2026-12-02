/*
 * 3D Periodic Table - Periodic table grid, tile sizing, legend, search, heat maps, 3D tilt, and mobile mini-map.
 */
(function (root) {
  "use strict";
  var PT3D = (root.PT3D = root.PT3D || {});

  var HEATMAP_META = {
    atomicMass: { label: "Atomic mass", unit: " u", scale: "linear" },
    electronegativity: { label: "Electronegativity", unit: "", scale: "linear" },
    meltingC: { label: "Melting point", unit: " °C", scale: "linear" },
    boilingC: { label: "Boiling point", unit: " °C", scale: "linear" },
    densityGcm3: { label: "Density", unit: " g/cm³", scale: "log" }
  };

  var RAMP_STOPS = [
    [37, 99, 235],   // blue
    [6, 182, 212],   // cyan
    [16, 185, 129],  // emerald
    [245, 158, 11],  // amber
    [220, 38, 38]    // red
  ];

  function lerpColor(t) {
    var clamped = Math.max(0, Math.min(1, t));
    var scaled = clamped * (RAMP_STOPS.length - 1);
    var idx = Math.min(RAMP_STOPS.length - 2, Math.floor(scaled));
    var frac = scaled - idx;
    var a = RAMP_STOPS[idx];
    var b = RAMP_STOPS[idx + 1];
    var r = Math.round(a[0] + (b[0] - a[0]) * frac);
    var g = Math.round(a[1] + (b[1] - a[1]) * frac);
    var bl = Math.round(a[2] + (b[2] - a[2]) * frac);
    return { r: r, g: g, b: bl };
  }

  function relLuminance(r, g, b) {
    var arr = [r, g, b].map(function (c) {
      var s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * arr[0] + 0.7152 * arr[1] + 0.0722 * arr[2];
  }

  function createTableController(options) {
    var elements = root.ELEMENTS || [];
    var categories = root.ELEMENT_CATEGORIES || [];
    var gridEl = document.getElementById("pt3d-grid");
    var legendEl = document.getElementById("pt3d-legend");
    var tooltipEl = document.getElementById("pt3d-tile-tooltip");
    var tableScrollEl = document.getElementById("pt3d-table-scroll");
    var tableInnerEl = document.getElementById("pt3d-table-inner");
    var stageEl = document.querySelector(".pt3d-stage");
    var minimapEl = document.getElementById("pt3d-minimap");
    var minimapCanvasEl = document.getElementById("pt3d-minimap-canvas");
    var minimapViewportEl = document.getElementById("pt3d-minimap-viewport");
    var heatmapBarEl = document.getElementById("pt3d-heatmap-bar");
    var heatmapTitleEl = document.getElementById("pt3d-heatmap-title");
    var heatmapMinEl = document.getElementById("pt3d-heatmap-min");
    var heatmapMaxEl = document.getElementById("pt3d-heatmap-max");

    var state = {
      selectedNumber: null,
      hoverCategory: null,
      lockedCategory: null,
      searchQuery: "",
      colorMode: "category",
      tiltEnabled: true,
      tempMode: false,
      tempK: 293,
      tempUnit: "C"
    };

    var tileMap = {};
    var elementMap = {};
    var coordMap = {};
    var chipMap = {};
    var minimapDots = {};

    var i;
    for (i = 0; i < elements.length; i++) {
      var item = elements[i];
      elementMap[item.number] = item;
      coordMap[item.gridRow + "," + item.gridCol] = item;
    }

    function buildGrid() {
      var frag = document.createDocumentFragment();
      var reduced = PT3D.prefersReducedMotion();

      for (var j = 0; j < elements.length; j++) {
        var el = elements[j];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pt3d-tile" + (reduced ? "" : " is-entering");
        btn.dataset.category = el.category;
        btn.dataset.number = String(el.number);
        btn.setAttribute("role", "gridcell");
        btn.setAttribute(
          "aria-label",
          el.name + ", symbol " + el.symbol + ", atomic number " + el.number + ", " + PT3D.getCategoryLabel(el.category).toLowerCase()
        );

        var cssCol = el.gridCol >= 4 ? el.gridCol + 1 : el.gridCol;
        btn.style.gridRow = String(el.gridRow);
        btn.style.gridColumn = String(cssCol);
        btn.style.setProperty("--stagger", String(el.gridRow + el.gridCol));

        var numSpan = document.createElement("span");
        numSpan.className = "pt3d-tile-num";
        numSpan.textContent = String(el.number);

        var symSpan = document.createElement("span");
        symSpan.className = "pt3d-tile-sym";
        symSpan.textContent = el.symbol;

        var nameSpan = document.createElement("span");
        nameSpan.className = "pt3d-tile-name";
        nameSpan.textContent = el.name;

        var badgeSpan = document.createElement("span");
        badgeSpan.className = "pt3d-state-badge";
        badgeSpan.setAttribute("aria-hidden", "true");

        btn.appendChild(numSpan);
        btn.appendChild(symSpan);
        btn.appendChild(nameSpan);
        btn.appendChild(badgeSpan);

        if (!reduced) {
          btn.addEventListener("animationend", function (ev) {
            ev.currentTarget.classList.remove("is-entering");
          }, { once: true });
        }

        tileMap[el.number] = btn;
        frag.appendChild(btn);
      }

      gridEl.innerHTML = "";
      gridEl.appendChild(frag);
    }

    function fitTileNames() {
      var names = gridEl.querySelectorAll(".pt3d-tile-name");
      for (var n = 0; n < names.length; n++) {
        var el = names[n];
        el.style.fontSize = "";
        var cw = el.clientWidth;
        var sw = el.scrollWidth;
        if (cw > 0 && sw > cw + 0.5) {
          var basePx = parseFloat(root.getComputedStyle(el).fontSize) || 8;
          var fitted = Math.max(4.5, basePx * (cw / sw) * 0.94);
          el.style.fontSize = fitted.toFixed(2) + "px";
          if (el.scrollWidth > el.clientWidth + 0.5) {
            el.style.fontSize = Math.max(4.2, fitted - 0.5).toFixed(2) + "px";
          }
        }
      }
    }

    function fitLegend() {
      if (!legendEl) return;
      legendEl.style.fontSize = "";
      var chips = legendEl.querySelectorAll(".pt3d-legend-chip");
      for (var c = 0; c < chips.length; c++) {
        chips[c].style.fontSize = "";
        chips[c].style.padding = "";
      }
      if (root.innerWidth < 1024) return;
      var cw = legendEl.clientWidth;
      var sw = legendEl.scrollWidth;
      if (cw > 0 && sw > cw + 1) {
        var scale = Math.max(0.76, (cw / sw) * 0.97);
        var basePx = chips[0] ? parseFloat(root.getComputedStyle(chips[0]).fontSize) || 11 : 11;
        var nextPx = Math.max(8.2, basePx * scale).toFixed(2) + "px";
        var padX = Math.max(3, Math.floor(6 * scale)) + "px";
        for (var k = 0; k < chips.length; k++) {
          chips[k].style.fontSize = nextPx;
          chips[k].style.padding = "4px " + padX;
        }
      }
    }

    function buildLegend() {
      var frag = document.createDocumentFragment();
      for (var c = 0; c < categories.length; c++) {
        var cat = categories[c];
        var chip = document.createElement("button");
        chip.type = "button";
        chip.className = "pt3d-legend-chip";
        chip.dataset.category = cat.id;
        chip.setAttribute("aria-pressed", "false");

        var dot = document.createElement("span");
        dot.className = "pt3d-legend-dot";
        dot.setAttribute("aria-hidden", "true");

        var text = document.createElement("span");
        text.textContent = cat.label;

        chip.appendChild(dot);
        chip.appendChild(text);
        chipMap[cat.id] = chip;
        frag.appendChild(chip);
      }
      legendEl.innerHTML = "";
      legendEl.appendChild(frag);
    }

    function buildMiniMap() {
      if (!minimapCanvasEl) return;
      var frag = document.createDocumentFragment();
      for (var j = 0; j < elements.length; j++) {
        var el = elements[j];
        var dot = document.createElement("span");
        dot.className = "pt3d-minimap-dot";
        var col = el.gridCol >= 4 ? el.gridCol + 0.48 : el.gridCol;
        var leftPct = ((col - 1) / 18.6) * 100;
        var topPct = ((el.gridRow - 1) / 10) * 100;
        dot.style.left = leftPct.toFixed(2) + "%";
        dot.style.top = topPct.toFixed(2) + "%";
        dot.style.width = "4.5%";
        dot.style.height = "8.5%";
        dot.style.background = "var(--cat-" + el.category + "-accent)";
        minimapDots[el.number] = dot;
        frag.appendChild(dot);
      }
      minimapCanvasEl.insertBefore(frag, minimapViewportEl);
      syncMiniMapViewport();
    }

    function syncMiniMapViewport() {
      if (!tableScrollEl || !minimapViewportEl) return;
      var sw = tableScrollEl.scrollWidth;
      var cw = tableScrollEl.clientWidth;
      if (sw <= cw || sw === 0) {
        minimapViewportEl.style.left = "0%";
        minimapViewportEl.style.width = "100%";
        return;
      }
      var leftPct = (tableScrollEl.scrollLeft / sw) * 100;
      var widthPct = (cw / sw) * 100;
      minimapViewportEl.style.left = leftPct.toFixed(2) + "%";
      minimapViewportEl.style.width = Math.max(12, widthPct).toFixed(2) + "%";
    }

    function getMatchingElements(query) {
      var q = (query || "").trim().toLowerCase();
      if (!q) return elements.slice();
      var matches = [];
      for (var j = 0; j < elements.length; j++) {
        var el = elements[j];
        var catLabel = PT3D.getCategoryLabel(el.category).toLowerCase();
        if (
          el.name.toLowerCase().indexOf(q) !== -1 ||
          el.symbol.toLowerCase().indexOf(q) !== -1 ||
          String(el.number) === q ||
          String(el.number).indexOf(q) === 0 ||
          catLabel.indexOf(q) !== -1
        ) {
          matches.push(el);
        }
      }
      return matches;
    }

    function applyVisualStates() {
      var activeCat = state.hoverCategory || state.lockedCategory;
      var q = (state.searchQuery || "").trim().toLowerCase();
      var searchMatchedIds = null;

      if (q) {
        searchMatchedIds = {};
        var matched = getMatchingElements(q);
        for (var m = 0; m < matched.length; m++) {
          searchMatchedIds[matched[m].number] = true;
        }
      }

      var selectedEl = state.selectedNumber ? elementMap[state.selectedNumber] : null;
      var cId;
      for (cId in chipMap) {
        if (!Object.prototype.hasOwnProperty.call(chipMap, cId)) continue;
        var chip = chipMap[cId];
        var isLocked = state.lockedCategory === cId;
        var isActiveElem = !!(selectedEl && selectedEl.category === cId);
        chip.classList.toggle("is-locked", isLocked);
        chip.classList.toggle("is-active-element", isActiveElem && !isLocked);
        chip.setAttribute("aria-pressed", isLocked ? "true" : "false");
      }

      for (var j = 0; j < elements.length; j++) {
        var el = elements[j];
        var tile = tileMap[el.number];
        var isSelected = el.number === state.selectedNumber;
        var catPass = !activeCat || el.category === activeCat;
        var searchPass = !searchMatchedIds || !!searchMatchedIds[el.number];
        var isMatch = catPass && searchPass;
        var anyFilter = !!(activeCat || searchMatchedIds);

        tile.classList.toggle("is-selected", isSelected);
        tile.classList.toggle("is-dimmed", anyFilter && !isMatch);
        tile.classList.toggle("is-highlighted", anyFilter && isMatch && !isSelected);
        tile.setAttribute("aria-selected", isSelected ? "true" : "false");
      }
    }

    function applyHeatMap() {
      var mode = state.colorMode;
      if (mode === "category") {
        heatmapBarEl.classList.add("pt3d-hidden");
        for (var j = 0; j < elements.length; j++) {
          var t = tileMap[elements[j].number];
          t.classList.remove("is-heatmap");
          t.style.removeProperty("--hm-bg");
          t.style.removeProperty("--hm-fg");
        }
        return;
      }

      var meta = HEATMAP_META[mode];
      var vals = [];
      for (var k = 0; k < elements.length; k++) {
        var v = elements[k][mode];
        if (v !== null && v !== undefined && !isNaN(v)) {
          vals.push(v);
        }
      }

      var min = Math.min.apply(null, vals);
      var max = Math.max.apply(null, vals);
      var isDark = document.documentElement.getAttribute("data-theme") === "dark";

      heatmapTitleEl.textContent = meta.label;
      heatmapMinEl.textContent = PT3D.formatNumberClean(min, 2) + meta.unit;
      heatmapMaxEl.textContent = PT3D.formatNumberClean(max, 1) + meta.unit;
      heatmapBarEl.classList.remove("pt3d-hidden");

      var minScaled = meta.scale === "log" ? Math.log10(min + 0.0002) : min;
      var maxScaled = meta.scale === "log" ? Math.log10(max + 0.0002) : max;
      var span = maxScaled - minScaled || 1;

      for (var m = 0; m < elements.length; m++) {
        var el = elements[m];
        var tile = tileMap[el.number];
        var val = el[mode];
        tile.classList.add("is-heatmap");

        if (val === null || val === undefined || isNaN(val)) {
          tile.style.setProperty("--hm-bg", "var(--cat-unknown-bg)");
          tile.style.setProperty("--hm-fg", "var(--cat-unknown-accent)");
          continue;
        }

        var vScaled = meta.scale === "log" ? Math.log10(val + 0.0002) : val;
        var tNorm = (vScaled - minScaled) / span;
        var rgb = lerpColor(tNorm);

        var bgRgb = isDark
          ? { r: Math.round(rgb.r * 0.45 + 14), g: Math.round(rgb.g * 0.45 + 18), b: Math.round(rgb.b * 0.45 + 26) }
          : { r: Math.round(rgb.r * 0.58 + 255 * 0.42), g: Math.round(rgb.g * 0.58 + 255 * 0.42), b: Math.round(rgb.b * 0.58 + 255 * 0.42) };

        var lum = relLuminance(bgRgb.r, bgRgb.g, bgRgb.b);
        var fg = lum > 0.36 ? "#111827" : "#f8fafc";

        tile.style.setProperty("--hm-bg", "rgb(" + bgRgb.r + "," + bgRgb.g + "," + bgRgb.b + ")");
        tile.style.setProperty("--hm-fg", fg);
      }
    }

    function updateTemperatureBadges() {
      for (var j = 0; j < elements.length; j++) {
        var el = elements[j];
        var tile = tileMap[el.number];
        var badge = tile.querySelector(".pt3d-state-badge");
        if (!badge) continue;
        if (!state.tempMode) {
          badge.removeAttribute("data-state");
          badge.textContent = "";
          continue;
        }
        var phase = PT3D.getPhaseAtTempK(el, state.tempK);
        badge.setAttribute("data-state", phase);
        badge.textContent = phase === "solid" ? "S" : phase === "liquid" ? "L" : phase === "gas" ? "G" : "?";
      }
    }

    function showTooltip(el, clientX, clientY) {
      var mass = PT3D.formatAtomicMassPanel(el).text;
      var extra = "";
      if (state.colorMode !== "category") {
        var meta = HEATMAP_META[state.colorMode];
        var raw = el[state.colorMode];
        var valStr = raw === null || raw === undefined ? "-" : raw + meta.unit;
        extra = " · " + meta.label + ": " + valStr;
      } else if (state.tempMode) {
        var st = PT3D.getPhaseAtTempK(el, state.tempK);
        extra = " · " + st.charAt(0).toUpperCase() + st.slice(1);
      }

      tooltipEl.innerHTML =
        '<div class="pt3d-tile-tooltip-title">' + PT3D.escapeHtml(el.name) + " (" + PT3D.escapeHtml(el.symbol) + ")</div>" +
        '<div class="pt3d-tile-tooltip-sub">#' + el.number + " · " + PT3D.escapeHtml(mass) + PT3D.escapeHtml(extra) + "</div>";

      tooltipEl.classList.add("is-visible");
      positionTooltip(clientX, clientY);
    }

    function positionTooltip(clientX, clientY) {
      var pad = 12;
      var rect = tooltipEl.getBoundingClientRect();
      var left = clientX + 14;
      var top = clientY - rect.height - 12;
      if (left + rect.width + pad > root.innerWidth) {
        left = clientX - rect.width - 14;
      }
      if (top < pad) {
        top = clientY + 18;
      }
      tooltipEl.style.left = Math.max(pad, left) + "px";
      tooltipEl.style.top = Math.max(pad, top) + "px";
    }

    function hideTooltip() {
      tooltipEl.classList.remove("is-visible");
    }

    function moveSelectionBy(dCol, dRow) {
      var current = state.selectedNumber ? elementMap[state.selectedNumber] : elementMap[1];
      if (!current) return null;

      var rowOrder = [1, 2, 3, 4, 5, 6, 7, 9, 10];
      var rIdx = rowOrder.indexOf(current.gridRow);

      if (dRow !== 0) {
        var nextRIdx = rIdx + dRow;
        while (nextRIdx >= 0 && nextRIdx < rowOrder.length) {
          var targetRow = rowOrder[nextRIdx];
          var direct = coordMap[targetRow + "," + current.gridCol];
          if (direct) return direct;
          // Find nearest column in target row
          var best = null;
          var bestDist = 999;
          for (var c = 1; c <= 18; c++) {
            var cand = coordMap[targetRow + "," + c];
            if (cand && Math.abs(c - current.gridCol) < bestDist) {
              best = cand;
              bestDist = Math.abs(c - current.gridCol);
            }
          }
          if (best) return best;
          nextRIdx += dRow;
        }
        return null;
      }

      if (dCol !== 0) {
        var col = current.gridCol + dCol;
        while (col >= 1 && col <= 18) {
          var hit = coordMap[current.gridRow + "," + col];
          if (hit) return hit;
          col += dCol;
        }
        // Wrap to next/previous row along periodic table sequence
        var nextNum = current.number + dCol;
        if (nextNum >= 1 && nextNum <= 118) return elementMap[nextNum];
      }

      return null;
    }

    function bindEvents() {
      gridEl.addEventListener("click", function (ev) {
        var tile = ev.target.closest(".pt3d-tile");
        if (!tile) return;
        var num = parseInt(tile.dataset.number, 10);
        if (options.onSelect) options.onSelect(num, { source: "tile" });
      });

      gridEl.addEventListener("mousemove", function (ev) {
        var tile = ev.target.closest(".pt3d-tile");
        if (!tile) {
          hideTooltip();
          return;
        }
        var num = parseInt(tile.dataset.number, 10);
        var el = elementMap[num];
        if (el) showTooltip(el, ev.clientX, ev.clientY);
      });

      gridEl.addEventListener("mouseleave", hideTooltip);

      gridEl.addEventListener("keydown", function (ev) {
        var tile = ev.target.closest(".pt3d-tile");
        if (!tile) return;
        var target = null;
        if (ev.key === "ArrowRight") target = moveSelectionBy(1, 0);
        else if (ev.key === "ArrowLeft") target = moveSelectionBy(-1, 0);
        else if (ev.key === "ArrowDown") target = moveSelectionBy(0, 1);
        else if (ev.key === "ArrowUp") target = moveSelectionBy(0, -1);

        if (target) {
          ev.preventDefault();
          if (options.onSelect) options.onSelect(target.number, { source: "keyboard" });
          if (tileMap[target.number]) tileMap[target.number].focus();
        }
      });

      // Legend hover and click-lock
      legendEl.addEventListener("mouseover", function (ev) {
        var chip = ev.target.closest(".pt3d-legend-chip");
        if (!chip) return;
        state.hoverCategory = chip.dataset.category;
        applyVisualStates();
      });

      legendEl.addEventListener("mouseout", function (ev) {
        var chip = ev.target.closest(".pt3d-legend-chip");
        if (!chip) return;
        state.hoverCategory = null;
        applyVisualStates();
      });

      legendEl.addEventListener("click", function (ev) {
        var chip = ev.target.closest(".pt3d-legend-chip");
        if (!chip) return;
        var cat = chip.dataset.category;
        state.lockedCategory = state.lockedCategory === cat ? null : cat;
        applyVisualStates();
      });

      // Subtle 3D parallax tilt on the stage
      if (stageEl && tableInnerEl) {
        stageEl.addEventListener("mousemove", function (ev) {
          if (!state.tiltEnabled || PT3D.prefersReducedMotion() || root.innerWidth < 768) {
            tableInnerEl.style.transform = "";
            return;
          }
          var rect = stageEl.getBoundingClientRect();
          var nx = ((ev.clientX - rect.left) / rect.width - 0.5) * 2;
          var ny = ((ev.clientY - rect.top) / rect.height - 0.5) * 2;
          var rx = (-ny * 4.5).toFixed(2);
          var ry = (nx * 5.5).toFixed(2);
          tableInnerEl.style.transform = "rotateX(" + rx + "deg) rotateY(" + ry + "deg)";
        });

        stageEl.addEventListener("mouseleave", function () {
          tableInnerEl.style.transform = "";
        });
      }

      if (tableScrollEl) {
        tableScrollEl.addEventListener("scroll", syncMiniMapViewport, { passive: true });
      }

      if (minimapEl && tableScrollEl) {
        var scrubMiniMap = function (clientX) {
          var rect = minimapEl.getBoundingClientRect();
          var frac = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
          var maxScroll = Math.max(0, tableScrollEl.scrollWidth - tableScrollEl.clientWidth);
          tableScrollEl.scrollLeft = frac * maxScroll;
        };
        var draggingMini = false;
        minimapEl.addEventListener("pointerdown", function (ev) {
          draggingMini = true;
          scrubMiniMap(ev.clientX);
        });
        root.addEventListener("pointermove", function (ev) {
          if (draggingMini) scrubMiniMap(ev.clientX);
        });
        root.addEventListener("pointerup", function () {
          draggingMini = false;
        });
      }

      if (typeof ResizeObserver !== "undefined") {
        var ro = new ResizeObserver(function () {
          fitTileNames();
          fitLegend();
          syncMiniMapViewport();
        });
        ro.observe(gridEl);
      } else {
        root.addEventListener("resize", function () {
          fitTileNames();
          fitLegend();
          syncMiniMapViewport();
        });
      }

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(function () {
          fitTileNames();
          fitLegend();
        });
      }
    }

    buildGrid();
    buildLegend();
    buildMiniMap();
    bindEvents();
    fitTileNames();
    fitLegend();

    return {
      setSelected: function (num) {
        state.selectedNumber = num;
        applyVisualStates();
      },
      setSearch: function (query) {
        state.searchQuery = query;
        applyVisualStates();
        return getMatchingElements(query);
      },
      clearCategoryLock: function () {
        state.lockedCategory = null;
        state.hoverCategory = null;
        applyVisualStates();
      },
      hasLockedCategory: function () {
        return !!state.lockedCategory;
      },
      setColorMode: function (mode) {
        state.colorMode = mode;
        applyHeatMap();
      },
      refreshTheme: function () {
        if (state.colorMode !== "category") applyHeatMap();
      },
      setTiltEnabled: function (enabled) {
        state.tiltEnabled = !!enabled;
        if (!state.tiltEnabled && tableInnerEl) {
          tableInnerEl.style.transform = "";
        }
      },
      setTemperatureState: function (enabled, tempK, unit) {
        state.tempMode = !!enabled;
        if (typeof tempK === "number") state.tempK = tempK;
        if (unit) state.tempUnit = unit;
        updateTemperatureBadges();
      },
      focusTile: function (num) {
        if (tileMap[num]) tileMap[num].focus();
      },
      refitNames: fitTileNames
    };
  }

  PT3D.createTableController = createTableController;
})(window);
