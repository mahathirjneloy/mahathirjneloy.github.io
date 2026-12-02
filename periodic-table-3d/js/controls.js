/*
 * 3D Periodic Table - 3-dot menu, theme toggle, heat-map mode, search, temperature slider, modals & shortcuts.
 */
(function (root) {
  "use strict";
  var PT3D = (root.PT3D = root.PT3D || {});
  var THEME_STORAGE_KEY = "pt3d_theme";

  function createControlsController(options) {
    var appEl = document.getElementById("pt3d-app");
    var moreBtn = document.getElementById("pt3d-more-btn");
    var menuEl = document.getElementById("pt3d-menu");
    var themeBtns = menuEl.querySelectorAll("[data-theme-choice]");
    var colorbyBtns = menuEl.querySelectorAll("[data-colorby]");
    var tiltOptBtn = document.getElementById("pt3d-opt-tilt");
    var namesOptBtn = document.getElementById("pt3d-opt-names");
    var tempOptBtn = document.getElementById("pt3d-opt-temp");
    var fsOptBtn = document.getElementById("pt3d-opt-fullscreen");
    var helpOptBtn = document.getElementById("pt3d-opt-help");
    var resetOptBtn = document.getElementById("pt3d-opt-reset");

    var searchInput = document.getElementById("pt3d-search-input");
    var searchClearBtn = document.getElementById("pt3d-search-clear");
    var searchCountEl = document.getElementById("pt3d-search-count");

    var tempToggleBtn = document.getElementById("pt3d-temp-toggle-btn");
    var tempBarEl = document.getElementById("pt3d-temp-bar");
    var tempSlider = document.getElementById("pt3d-temp-slider");
    var tempReadout = document.getElementById("pt3d-temp-readout");
    var roomTempBtn = document.getElementById("pt3d-room-btn");
    var heatmapResetBtn = document.getElementById("pt3d-heatmap-reset");

    var helpModalBackdrop = document.getElementById("pt3d-help-modal-backdrop");
    var helpModalClose = document.getElementById("pt3d-help-modal-close");

    var state = {
      menuOpen: false,
      theme: "light",
      colorMode: "category",
      tiltEnabled: !PT3D.prefersReducedMotion(),
      showNames: true,
      tempMode: false,
      tempK: 293,
      tempUnit: "C"
    };

    function applyTheme(theme, persist) {
      state.theme = theme === "dark" ? "dark" : "light";
      if (state.theme === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
      } else {
        document.documentElement.removeAttribute("data-theme");
      }
      for (var i = 0; i < themeBtns.length; i++) {
        themeBtns[i].classList.toggle("is-active", themeBtns[i].dataset.themeChoice === state.theme);
      }
      if (persist) PT3D.safeStorageSet(THEME_STORAGE_KEY, state.theme);
      if (options.onThemeChange) options.onThemeChange(state.theme);
    }

    function initTheme() {
      var saved = PT3D.safeStorageGet(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") {
        applyTheme(saved, false);
      } else {
        applyTheme(PT3D.prefersDarkColorScheme() ? "dark" : "light", false);
      }
    }

    function setMenuOpen(open) {
      state.menuOpen = !!open;
      menuEl.classList.toggle("is-open", state.menuOpen);
      moreBtn.setAttribute("aria-expanded", state.menuOpen ? "true" : "false");
    }

    function setColorMode(mode) {
      state.colorMode = mode;
      for (var i = 0; i < colorbyBtns.length; i++) {
        colorbyBtns[i].classList.toggle("is-active", colorbyBtns[i].dataset.colorby === mode);
      }
      if (options.onColorModeChange) options.onColorModeChange(mode);
    }

    function setTiltEnabled(enabled) {
      state.tiltEnabled = !!enabled;
      tiltOptBtn.setAttribute("aria-checked", state.tiltEnabled ? "true" : "false");
      if (options.onTiltChange) options.onTiltChange(state.tiltEnabled);
    }

    function setShowNames(show) {
      state.showNames = !!show;
      namesOptBtn.setAttribute("aria-checked", state.showNames ? "true" : "false");
      appEl.classList.toggle("is-compact", !state.showNames);
      if (options.onNamesChange) options.onNamesChange(state.showNames);
    }

    function formatTempReadout(tempK, unit) {
      var tempC = tempK - 273.15;
      if (unit === "K") return Math.round(tempK) + " K";
      if (unit === "F") return Math.round(tempC * 1.8 + 32) + " °F";
      return Math.round(tempC) + " °C";
    }

    function updateTempUI() {
      tempReadout.textContent = formatTempReadout(state.tempK, state.tempUnit);
      tempSlider.value = String(state.tempK);
      tempBarEl.classList.toggle("pt3d-hidden", !state.tempMode);
      appEl.classList.toggle("is-temp-mode", state.tempMode);
      tempToggleBtn.classList.toggle("is-active", state.tempMode);
      tempToggleBtn.setAttribute("aria-pressed", state.tempMode ? "true" : "false");
      tempOptBtn.setAttribute("aria-checked", state.tempMode ? "true" : "false");
      if (options.onTempStateChange) {
        options.onTempStateChange(state.tempMode, state.tempK, state.tempUnit);
      }
    }

    function setTempMode(enabled) {
      state.tempMode = !!enabled;
      updateTempUI();
    }

    function setTempUnit(unit) {
      state.tempUnit = unit;
      updateTempUI();
    }

    function toggleFullscreen() {
      try {
        if (!document.fullscreenElement) {
          var req = document.documentElement.requestFullscreen();
          if (req && req.catch) req.catch(function () {});
        } else {
          var ex = document.exitFullscreen();
          if (ex && ex.catch) ex.catch(function () {});
        }
      } catch (e) {
        // Ignore fullscreen blocks in sandboxed iframes
      }
    }

    function setHelpModalOpen(open) {
      helpModalBackdrop.classList.toggle("is-open", !!open);
      helpModalBackdrop.setAttribute("aria-hidden", open ? "false" : "true");
    }

    function handleSearchChange() {
      var q = searchInput.value;
      var hasQ = q.trim().length > 0;
      searchClearBtn.classList.toggle("pt3d-hidden", !hasQ);
      var matches = options.onSearch ? options.onSearch(q) : [];
      if (hasQ) {
        searchCountEl.textContent = matches.length + (matches.length === 1 ? " match" : " matches");
        searchCountEl.classList.remove("pt3d-hidden");
      } else {
        searchCountEl.classList.add("pt3d-hidden");
      }
      return matches;
    }

    function resetView() {
      searchInput.value = "";
      handleSearchChange();
      setColorMode("category");
      state.tempK = 293;
      setTempMode(false);
      if (options.onReset) options.onReset();
      setMenuOpen(false);
    }

    function bindEvents() {
      moreBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        setMenuOpen(!state.menuOpen);
      });

      document.addEventListener("click", function (ev) {
        if (state.menuOpen && !menuEl.contains(ev.target) && ev.target !== moreBtn) {
          setMenuOpen(false);
        }
      });

      menuEl.addEventListener("click", function (ev) {
        var themeBtn = ev.target.closest("[data-theme-choice]");
        if (themeBtn) {
          applyTheme(themeBtn.dataset.themeChoice, true);
          return;
        }
        var colorBtn = ev.target.closest("[data-colorby]");
        if (colorBtn) {
          setColorMode(colorBtn.dataset.colorby);
          return;
        }
      });

      tiltOptBtn.addEventListener("click", function () {
        setTiltEnabled(!state.tiltEnabled);
      });

      namesOptBtn.addEventListener("click", function () {
        setShowNames(!state.showNames);
      });

      tempOptBtn.addEventListener("click", function () {
        setTempMode(!state.tempMode);
      });

      fsOptBtn.addEventListener("click", function () {
        setMenuOpen(false);
        toggleFullscreen();
      });

      helpOptBtn.addEventListener("click", function () {
        setMenuOpen(false);
        setHelpModalOpen(true);
      });

      resetOptBtn.addEventListener("click", resetView);

      searchInput.addEventListener("input", handleSearchChange);

      searchInput.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") {
          var matches = handleSearchChange();
          if (matches && matches.length > 0 && options.onSelectMatch) {
            options.onSelectMatch(matches[0].number);
          }
        } else if (ev.key === "Escape") {
          searchInput.value = "";
          handleSearchChange();
          searchInput.blur();
        }
      });

      searchClearBtn.addEventListener("click", function () {
        searchInput.value = "";
        handleSearchChange();
        searchInput.focus();
      });

      tempToggleBtn.addEventListener("click", function () {
        setTempMode(!state.tempMode);
      });

      tempSlider.addEventListener("input", function () {
        state.tempK = Number(tempSlider.value);
        updateTempUI();
      });

      roomTempBtn.addEventListener("click", function () {
        state.tempK = 293;
        updateTempUI();
      });

      if (heatmapResetBtn) {
        heatmapResetBtn.addEventListener("click", function () {
          setColorMode("category");
        });
      }

      helpModalClose.addEventListener("click", function () {
        setHelpModalOpen(false);
      });

      helpModalBackdrop.addEventListener("click", function (ev) {
        if (ev.target === helpModalBackdrop) setHelpModalOpen(false);
      });

      document.addEventListener("keydown", function (ev) {
        var tag = ev.target && ev.target.tagName;
        var inInput = tag === "INPUT" || tag === "TEXTAREA" || (ev.target && ev.target.isContentEditable);

        if (ev.key === "Escape") {
          if (options.onEscape && options.onEscape()) return;
          if (helpModalBackdrop.classList.contains("is-open")) {
            setHelpModalOpen(false);
            return;
          }
          if (state.menuOpen) {
            setMenuOpen(false);
            moreBtn.focus();
            return;
          }
          if (searchInput.value.trim()) {
            searchInput.value = "";
            handleSearchChange();
            return;
          }
          if (options.onClearFilter) options.onClearFilter();
          return;
        }

        if (inInput) return;

        if (ev.key === "/") {
          ev.preventDefault();
          searchInput.focus();
          searchInput.select();
        } else if (ev.key === "?") {
          ev.preventDefault();
          setHelpModalOpen(!helpModalBackdrop.classList.contains("is-open"));
        } else if (ev.key === "f" || ev.key === "F") {
          if (!ev.ctrlKey && !ev.metaKey && !ev.altKey) {
            ev.preventDefault();
            toggleFullscreen();
          }
        } else if (ev.key === "r" || ev.key === "R") {
          if (!ev.ctrlKey && !ev.metaKey && !ev.altKey) {
            ev.preventDefault();
            resetView();
          }
        }
      });
    }

    initTheme();
    setTiltEnabled(state.tiltEnabled);
    updateTempUI();
    bindEvents();

    return {
      setTempUnit: setTempUnit,
      getTheme: function () { return state.theme; },
      setTheme: function (t) { applyTheme(t, true); },
      resetView: resetView
    };
  }

  PT3D.createControlsController = createControlsController;
})(window);
