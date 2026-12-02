/*
 * 3D Periodic Table - Application bootstrapper.
 */
(function (root) {
  "use strict";
  var PT3D = (root.PT3D = root.PT3D || {});

  // Default selected element on initial load (32 = Germanium, matching Image 1; set to null for empty state).
  var DEFAULT_ELEMENT = 32;

  function init() {
    PT3D.maybeLogDebugValidation();

    var elements = root.ELEMENTS || [];
    var elementByNumber = {};
    for (var i = 0; i < elements.length; i++) {
      elementByNumber[elements[i].number] = elements[i];
    }

    var bohr = PT3D.createBohrController();
    var card = PT3D.createCardController();

    var table;
    var panel;
    var controls;

    function selectElement(num, meta) {
      var el = num === null ? null : elementByNumber[num] || null;
      table.setSelected(el ? el.number : null);
      panel.showElement(el, meta);
      bohr.setElement(el);
      card.setElement(el);
    }

    table = PT3D.createTableController({
      onSelect: function (num, meta) {
        selectElement(num, meta);
      }
    });

    panel = PT3D.createPanelController({
      onNavigate: function (num, meta) {
        selectElement(num, meta);
      },
      onUnitChange: function (unit) {
        controls.setTempUnit(unit);
      }
    });

    controls = PT3D.createControlsController({
      onThemeChange: function () {
        table.refreshTheme();
        bohr.refreshTheme();
        card.refreshTheme();
      },
      onColorModeChange: function (mode) {
        table.setColorMode(mode);
      },
      onTiltChange: function (enabled) {
        table.setTiltEnabled(enabled);
      },
      onNamesChange: function () {
        table.refitNames();
      },
      onTempStateChange: function (enabled, tempK, unit) {
        table.setTemperatureState(enabled, tempK, unit);
      },
      onSearch: function (query) {
        return table.setSearch(query);
      },
      onSelectMatch: function (num) {
        selectElement(num, { source: "search" });
      },
      onClearFilter: function () {
        table.clearCategoryLock();
      },
      onEscape: function () {
        if (card.isModalOpen()) {
          card.closeModal();
          return true;
        }
        if (table.hasLockedCategory()) {
          table.clearCategoryLock();
          return true;
        }
        return false;
      },
      onReset: function () {
        table.clearCategoryLock();
        table.setColorMode("category");
        table.setTemperatureState(false, 293, panel.getUnit());
        bohr.resetView();
      }
    });

    // Initial selection
    if (DEFAULT_ELEMENT !== null && elementByNumber[DEFAULT_ELEMENT]) {
      selectElement(DEFAULT_ELEMENT, { source: "init" });
    } else {
      selectElement(null, { source: "init" });
    }

    PT3D.selectElement = selectElement;
    PT3D.DEFAULT_ELEMENT = DEFAULT_ELEMENT;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
