/*
 * 3D Periodic Table - Right detail panel, property rendering, numeric count-up, and mobile bottom sheet.
 */
(function (root) {
  "use strict";
  var PT3D = (root.PT3D = root.PT3D || {});

  function createPanelController(options) {
    var appEl = document.getElementById("pt3d-app");
    var panelEl = document.getElementById("pt3d-panel");
    var emptyEl = document.getElementById("pt3d-empty-state");
    var contentEl = document.getElementById("pt3d-panel-content");
    var titleTextEl = document.getElementById("pt3d-el-title-text");
    var zEl = document.getElementById("pt3d-el-z");
    var catNameEl = document.getElementById("pt3d-el-cat-name");
    var countsEl = document.getElementById("pt3d-bohr-counts");
    var funFactEl = document.getElementById("pt3d-funfact");
    var propsListEl = document.getElementById("pt3d-props-list");
    var prevBtn = document.getElementById("pt3d-prev-btn");
    var nextBtn = document.getElementById("pt3d-next-btn");
    var closeBtn = document.getElementById("pt3d-sheet-close");
    var sheetHandleEl = document.getElementById("pt3d-sheet-handle");
    var unitToggleEl = document.getElementById("pt3d-unit-toggle");
    var viewCardBtn = document.getElementById("pt3d-view-card-btn");
    var cardSectionEl = document.getElementById("pt3d-card-section");

    var currentElement = null;
    var tempUnit = "C";
    var animCancelFns = [];

    function cancelCountAnimations() {
      for (var i = 0; i < animCancelFns.length; i++) {
        animCancelFns[i]();
      }
      animCancelFns = [];
    }

    function animateNumber(targetEl, startVal, endVal, formatFn) {
      if (PT3D.prefersReducedMotion() || startVal === null || startVal === endVal || isNaN(startVal) || isNaN(endVal)) {
        targetEl.textContent = formatFn(endVal);
        return;
      }
      var duration = 340;
      var startTime = performance.now();
      var rafId = 0;
      var cancelled = false;

      function tick(now) {
        if (cancelled) return;
        var t = Math.min(1, (now - startTime) / duration);
        var eased = 1 - Math.pow(1 - t, 3);
        var val = startVal + (endVal - startVal) * eased;
        targetEl.textContent = formatFn(t < 1 ? val : endVal);
        if (t < 1) {
          rafId = requestAnimationFrame(tick);
        }
      }
      rafId = requestAnimationFrame(tick);
      animCancelFns.push(function () {
        cancelled = true;
        cancelAnimationFrame(rafId);
      });
    }

    function buildPropRow(label, valueHtml, id) {
      var row = document.createElement("div");
      row.className = "pt3d-prop-row";

      var dt = document.createElement("dt");
      dt.className = "pt3d-prop-label";
      dt.textContent = label + ":";

      var dd = document.createElement("dd");
      dd.className = "pt3d-prop-val";
      dd.style.margin = "0";
      if (id) dd.id = id;
      dd.innerHTML = valueHtml;

      row.appendChild(dt);
      row.appendChild(dd);
      return row;
    }

    function renderProperties(el, prevEl) {
      cancelCountAnimations();
      propsListEl.innerHTML = "";

      // Symbol
      propsListEl.appendChild(buildPropRow("Symbol", PT3D.escapeHtml(el.symbol)));

      // Atomic mass
      var massInfo = PT3D.formatAtomicMassPanel(el);
      var massRow = buildPropRow("Atomic mass", '<span class="pt3d-mass-num"></span>', "pt3d-prop-mass");
      var massNumSpan = massRow.querySelector(".pt3d-mass-num");
      var prevMass = prevEl ? prevEl.atomicMass : el.atomicMass;
      var decimals = el.massIsMassNumber ? 0 : (String(el.atomicMass).split(".")[1] || "").length;

      animateNumber(massNumSpan, prevMass, el.atomicMass, function (val) {
        if (val === el.atomicMass) return massInfo.text;
        var rounded = decimals === 0 ? Math.round(val) : val.toFixed(Math.min(4, decimals));
        return (el.massIsMassNumber ? "[" + rounded + "]" : rounded) + " u";
      });

      if (massInfo.tooltip) {
        var tipBadge = document.createElement("span");
        tipBadge.className = "pt3d-info-tip";
        tipBadge.textContent = "?";
        tipBadge.title = massInfo.tooltip;
        tipBadge.setAttribute("aria-label", massInfo.tooltip);
        massRow.querySelector("dd").appendChild(tipBadge);
      }
      propsListEl.appendChild(massRow);

      // Electron Config (aligned properly!)
      var cfgHtml =
        PT3D.formatElectronConfigHtml(el.electronConfig, false) +
        ' <span style="opacity:0.86">(or ' +
        PT3D.formatElectronConfigHtml(el.electronConfigFull, false) +
        ")</span>";
      propsListEl.appendChild(buildPropRow("Electron Config", cfgHtml));

      // Electronegativity
      var enStr = el.electronegativity !== null && el.electronegativity !== undefined ? String(el.electronegativity) : "—";
      propsListEl.appendChild(buildPropRow("Electronegativity", PT3D.escapeHtml(enStr)));

      // Melting point
      var meltRow;
      if (el.tempNote === "does-not-melt-at-1-atm") {
        meltRow = buildPropRow("Melting", "Does not solidify at normal pressure");
      } else if (el.meltingC === null) {
        meltRow = buildPropRow("Melting", "Unknown");
      } else {
        var mFmt = PT3D.formatTempValue(el.meltingC, tempUnit, el.tempNote);
        var mExtra = el.tempNote === "sublimes" ? '<span class="pt3d-prop-note">Measured under pressure</span>' : "";
        meltRow = buildPropRow("Melting", '<span class="pt3d-melt-val"></span>' + mExtra);
        var mSpan = meltRow.querySelector(".pt3d-melt-val");
        var prevMeltConv = prevEl && prevEl.meltingC !== null ? PT3D.convertTemp(prevEl.meltingC, tempUnit) : mFmt.numeric;
        animateNumber(mSpan, prevMeltConv, mFmt.numeric, function (v) {
          if (v === mFmt.numeric) return mFmt.full;
          return (Math.round(v * 10) / 10) + " " + mFmt.suffix + mFmt.noteText;
        });
      }
      propsListEl.appendChild(meltRow);

      // Boiling point
      var boilRow;
      if (el.boilingC === null) {
        boilRow = buildPropRow("Boiling", "Unknown");
      } else {
        var bFmt = PT3D.formatTempValue(el.boilingC, tempUnit, el.tempNote);
        var bPrefix = el.tempNote === "sublimes" ? "Sublimes at " : "";
        var bExtra = el.tempNote === "sublimes" ? '<span class="pt3d-prop-note">Sublimation point at normal pressure</span>' : "";
        boilRow = buildPropRow("Boiling", '<span class="pt3d-boil-val"></span>' + bExtra);
        var bSpan = boilRow.querySelector(".pt3d-boil-val");
        var prevBoilConv = prevEl && prevEl.boilingC !== null ? PT3D.convertTemp(prevEl.boilingC, tempUnit) : bFmt.numeric;
        animateNumber(bSpan, prevBoilConv, bFmt.numeric, function (v) {
          if (v === bFmt.numeric) return bPrefix + bFmt.full;
          return bPrefix + (Math.round(v * 10) / 10) + " " + bFmt.suffix + bFmt.noteText;
        });
      }
      propsListEl.appendChild(boilRow);

      // Discovered by
      propsListEl.appendChild(buildPropRow("Discovered by", PT3D.escapeHtml(el.discoveredBy || "Unknown")));

      // Extra rows beyond Image 1
      propsListEl.appendChild(buildPropRow("Group", el.group !== null ? String(el.group) : "— (f-block)"));
      propsListEl.appendChild(buildPropRow("Period", String(el.period)));
      propsListEl.appendChild(buildPropRow("Block", PT3D.escapeHtml(el.block + "-block")));
      var phaseLabel = (PT3D.PHASE_INFO[el.phaseAt20C] && PT3D.PHASE_INFO[el.phaseAt20C].label) || "Unknown";
      propsListEl.appendChild(buildPropRow("Phase at 20 °C", PT3D.escapeHtml(phaseLabel)));
      propsListEl.appendChild(buildPropRow("Density", PT3D.escapeHtml(PT3D.formatDensity(el))));
      var yearLabel = el.discoveryYear === "Ancient" ? "Known since antiquity" : String(el.discoveryYear || "Unknown");
      propsListEl.appendChild(buildPropRow("Year of discovery", PT3D.escapeHtml(yearLabel)));
      propsListEl.appendChild(buildPropRow("Appearance", PT3D.escapeHtml(el.appearance || "Unknown")));
    }

    function showElement(el, meta) {
      if (!el) {
        currentElement = null;
        emptyEl.classList.remove("pt3d-hidden");
        contentEl.classList.add("pt3d-hidden");
        return;
      }

      var prevEl = currentElement;
      currentElement = el;

      emptyEl.classList.add("pt3d-hidden");
      contentEl.classList.remove("pt3d-hidden");

      appEl.style.setProperty("--pt3d-active-accent", "var(--cat-" + el.category + "-accent)");

      if (prevEl && prevEl.number !== el.number && !PT3D.prefersReducedMotion()) {
        contentEl.classList.add("is-transitioning");
        setTimeout(function () {
          contentEl.classList.remove("is-transitioning");
        }, 160);
      }

      titleTextEl.textContent = el.name + " (" + el.symbol + ")";
      zEl.textContent = String(el.number);
      catNameEl.textContent = PT3D.getCategoryLabel(el.category);

      var neutrons = PT3D.computeNeutrons(el);
      countsEl.textContent = "Protons " + el.number + " · Neutrons " + neutrons + " · Electrons " + el.number;
      funFactEl.textContent = el.funFact;

      prevBtn.disabled = el.number <= 1;
      nextBtn.disabled = el.number >= 118;

      renderProperties(el, prevEl);

      // Mobile bottom sheet behavior when element is clicked
      if (root.innerWidth < 768 && meta && (meta.source === "tile" || meta.source === "search" || meta.source === "nav")) {
        var curSheet = panelEl.getAttribute("data-sheet");
        if (curSheet === "closed" || curSheet === "peek") {
          setSheetState("half");
        }
      }
    }

    function setUnit(unit) {
      tempUnit = unit;
      var btns = unitToggleEl.querySelectorAll(".pt3d-unit-btn");
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle("is-active", btns[i].dataset.unit === unit);
      }
      if (currentElement) {
        renderProperties(currentElement, currentElement);
      }
      if (options.onUnitChange) options.onUnitChange(unit);
    }

    function setSheetState(sheetState) {
      panelEl.setAttribute("data-sheet", sheetState);
    }

    function bindEvents() {
      prevBtn.addEventListener("click", function () {
        if (currentElement && currentElement.number > 1 && options.onNavigate) {
          options.onNavigate(currentElement.number - 1, { source: "nav" });
        }
      });

      nextBtn.addEventListener("click", function () {
        if (currentElement && currentElement.number < 118 && options.onNavigate) {
          options.onNavigate(currentElement.number + 1, { source: "nav" });
        }
      });

      panelEl.addEventListener("keydown", function (ev) {
        if (ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA")) return;
        if (ev.key === "ArrowLeft" && currentElement && currentElement.number > 1) {
          ev.preventDefault();
          if (options.onNavigate) options.onNavigate(currentElement.number - 1, { source: "nav" });
        } else if (ev.key === "ArrowRight" && currentElement && currentElement.number < 118) {
          ev.preventDefault();
          if (options.onNavigate) options.onNavigate(currentElement.number + 1, { source: "nav" });
        }
      });

      unitToggleEl.addEventListener("click", function (ev) {
        var btn = ev.target.closest(".pt3d-unit-btn");
        if (!btn) return;
        setUnit(btn.dataset.unit);
      });

      viewCardBtn.addEventListener("click", function () {
        if (root.innerWidth < 768) {
          setSheetState("full");
        }
        cardSectionEl.scrollIntoView({ behavior: PT3D.prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      });

      if (closeBtn) {
        closeBtn.addEventListener("click", function () {
          setSheetState("closed");
        });
      }

      // Mobile bottom sheet drag + tap resize
      if (sheetHandleEl) {
        var startY = 0;
        var baseOffset = 0;
        var dragging = false;
        var moved = false;

        var getSheetOffsetPx = function () {
          var st = panelEl.getAttribute("data-sheet");
          var h = panelEl.getBoundingClientRect().height || root.innerHeight * 0.88;
          if (st === "full") return 0;
          if (st === "half") return h * 0.34;
          if (st === "peek") return Math.max(0, h - 76);
          return h;
        };

        sheetHandleEl.addEventListener("pointerdown", function (ev) {
          if (root.innerWidth >= 768) return;
          dragging = true;
          moved = false;
          startY = ev.clientY;
          baseOffset = getSheetOffsetPx();
          panelEl.classList.add("is-dragging");
          sheetHandleEl.setPointerCapture(ev.pointerId);
        });

        sheetHandleEl.addEventListener("pointermove", function (ev) {
          if (!dragging) return;
          var dy = ev.clientY - startY;
          if (Math.abs(dy) > 5) moved = true;
          var h = panelEl.getBoundingClientRect().height || root.innerHeight * 0.88;
          var next = Math.max(0, Math.min(h, baseOffset + dy));
          panelEl.style.transform = "translateY(" + next + "px)";
        });

        var endDrag = function (ev) {
          if (!dragging) return;
          dragging = false;
          panelEl.classList.remove("is-dragging");
          panelEl.style.transform = "";
          if (!moved) {
            var cur = panelEl.getAttribute("data-sheet");
            setSheetState(cur === "peek" ? "half" : cur === "half" ? "full" : "peek");
            return;
          }
          var dy = ev.clientY - startY;
          var h = panelEl.getBoundingClientRect().height || root.innerHeight * 0.88;
          var pos = Math.max(0, Math.min(h, baseOffset + dy));
          var ratio = pos / h;
          if (ratio < 0.18) setSheetState("full");
          else if (ratio < 0.58) setSheetState("half");
          else if (ratio < 0.90) setSheetState("peek");
          else setSheetState("closed");
        };

        sheetHandleEl.addEventListener("pointerup", endDrag);
        sheetHandleEl.addEventListener("pointercancel", endDrag);

        sheetHandleEl.addEventListener("keydown", function (ev) {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            var cur = panelEl.getAttribute("data-sheet");
            setSheetState(cur === "peek" ? "half" : cur === "half" ? "full" : "peek");
          }
        });
      }
    }

    bindEvents();

    return {
      showElement: showElement,
      setUnit: setUnit,
      getUnit: function () { return tempUnit; },
      setSheetState: setSheetState
    };
  }

  PT3D.createPanelController = createPanelController;
})(window);
