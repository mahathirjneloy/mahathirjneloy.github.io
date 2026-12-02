/*
 * 3D Periodic Table - Shared utilities, formatting helpers, and dataset validator.
 */
(function (root) {
  "use strict";
  var PT3D = (root.PT3D = root.PT3D || {});

  var SHELL_NAMES = ["K", "L", "M", "N", "O", "P", "Q"];

  var PHASE_INFO = {
    solid: {
      label: "Solid",
      description: "Maintains a rigid crystal or amorphous structure with fixed volume and shape at 20 °C (68 °F)."
    },
    liquid: {
      label: "Liquid",
      description: "Flows freely with a definite volume but takes the shape of its container at 20 °C (68 °F)."
    },
    gas: {
      label: "Gas",
      description: "Expands to fill its container with widely spaced atoms or molecules at 20 °C (68 °F)."
    },
    unknown: {
      label: "Unknown",
      description: "Physical state at 20 °C has not been directly measured (short-lived synthetic element)."
    }
  };

  var CRYSTAL_INFO = {
    hexagonal: {
      label: "Hexagonal",
      description: "Six-fold rotational symmetry with atoms arranged in hexagonal layers (hcp / hexagonal lattice)."
    },
    "cubic-body-centered": {
      label: "Cubic body-centered",
      description: "Cube with atoms at all 8 corners and 1 atom at the exact center of the unit cell (bcc)."
    },
    "cubic-face-centered": {
      label: "Cubic face-centered",
      description: "Cube with atoms at all 8 corners and in the center of each of the 6 faces (fcc)."
    },
    "cubic-simple": {
      label: "Simple cubic",
      description: "Basic cubic unit cell with atoms only at the 8 corners of the cube."
    },
    "diamond-cubic": {
      label: "Diamond cubic",
      description: "Face-centered cubic lattice with tetrahedral bonding around every atom, as in silicon and germanium."
    },
    tetragonal: {
      label: "Tetragonal",
      description: "Rectangular prism with a square base and a distinct height axis (a = b ≠ c, all 90° angles)."
    },
    orthorhombic: {
      label: "Orthorhombic",
      description: "Rectangular box-shaped unit cell with three unequal perpendicular axes (a ≠ b ≠ c)."
    },
    rhombohedral: {
      label: "Rhombohedral",
      description: "Trigonal lattice shaped like a sheared cube where all three edges are equal and angles are equal (≠ 90°)."
    },
    monoclinic: {
      label: "Monoclinic",
      description: "Three unequal axes where two meet at 90° and the third is tilted at a non-90° angle."
    },
    triclinic: {
      label: "Triclinic",
      description: "Least symmetric crystal system: three unequal axes with no right angles."
    },
    unknown: {
      label: "Unknown",
      description: "Crystal lattice has not been experimentally determined."
    }
  };

  var OXIDE_INFO = {
    "strongly-acidic": {
      label: "Strongly acidic",
      description: "Higher-valence oxides react vigorously with water to form strong acids and neutralize bases."
    },
    "weakly-acidic": {
      label: "Weakly acidic",
      description: "Higher-valence oxides form weak acids in water and react primarily with strong bases."
    },
    amphoteric: {
      label: "Amphoteric",
      description: "Higher-valence oxides can behave as either an acid or a base depending on the reacting partner."
    },
    "weakly-basic": {
      label: "Weakly basic",
      description: "Higher-valence oxides show mild alkaline behavior and react with acids to form salts."
    },
    "strongly-basic": {
      label: "Strongly basic",
      description: "Higher-valence oxides react readily with water to form strong alkalis (hydroxides)."
    },
    neutral: {
      label: "Neutral",
      description: "Forms a neutral oxide (such as water, H₂O) that is neither distinctly acidic nor basic."
    },
    "not-applicable": {
      label: "No stable oxide",
      description: "Does not form a standard oxide (such as oxygen itself, fluorine, or lighter noble gases)."
    },
    unknown: {
      label: "Unknown",
      description: "Oxide acid-base character has not been experimentally established."
    }
  };

  function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatElectronConfigHtml(configStr, compactCardStyle) {
    if (!configStr) return "Unknown";
    var clean = String(configStr).trim();
    if (compactCardStyle) {
      var parts = clean.split(/\s+/);
      return parts.map(function (tok) {
        return escapeHtml(tok).replace(/(\d)([spdf])(\d+)/g, "$1<em>$2</em><sup>$3</sup>");
      }).join("");
    }
    return escapeHtml(clean).replace(/(\d[spdf])(\d+)/g, "$1<sup>$2</sup>");
  }

  function formatNumberClean(val, maxDecimals) {
    if (val === null || val === undefined || isNaN(val)) return "—";
    var num = Number(val);
    if (typeof maxDecimals === "number") {
      var fixed = Number(num.toFixed(maxDecimals));
      return String(fixed);
    }
    return String(Number(num.toPrecision(10)));
  }

  function formatAtomicMassPanel(el) {
    if (!el || el.atomicMass === null || el.atomicMass === undefined) {
      return { text: "Unknown", tooltip: "", numeric: null };
    }
    if (el.massIsMassNumber) {
      return {
        text: "[" + el.atomicMass + "] u",
        tooltip: "Mass number of the most stable known isotope",
        numeric: el.atomicMass,
        isBracketed: true
      };
    }
    var tip = "";
    if (el.atomicMassInterval && el.atomicMassInterval.length === 2) {
      tip = "IUPAC interval: [" + el.atomicMassInterval[0] + ", " + el.atomicMassInterval[1] + "] u";
    }
    return {
      text: el.atomicMass + " u",
      tooltip: tip,
      numeric: el.atomicMass,
      isBracketed: false
    };
  }

  function formatAtomicMassCard(el) {
    if (!el || el.atomicMass === null || el.atomicMass === undefined) return "—";
    if (el.atomicMassInterval && el.atomicMassInterval.length === 2) {
      return "[" + el.atomicMassInterval[0] + ", " + el.atomicMassInterval[1] + "]";
    }
    if (el.massIsMassNumber) {
      return "[" + el.atomicMass + "]";
    }
    return String(el.atomicMass);
  }

  function convertTemp(celsius, unit) {
    if (celsius === null || celsius === undefined || isNaN(celsius)) return null;
    if (unit === "F") return celsius * (9 / 5) + 32;
    if (unit === "K") return celsius + 273.15;
    return celsius;
  }

  function getTempUnitSuffix(unit) {
    if (unit === "F") return "°F";
    if (unit === "K") return "K";
    return "°C";
  }

  function formatTempValue(celsius, unit, tempNote) {
    if (celsius === null || celsius === undefined || isNaN(celsius)) return null;
    var converted = convertTemp(celsius, unit);
    var rounded = Math.round(converted * 100) / 100;
    var suffix = getTempUnitSuffix(unit);
    var noteText = "";
    if (tempNote === "estimated") noteText = " (estimated)";
    else if (tempNote === "predicted") noteText = " (predicted)";
    return {
      numeric: rounded,
      suffix: suffix,
      noteText: noteText,
      full: rounded + " " + suffix + noteText
    };
  }

  function formatDensity(el) {
    if (!el || el.densityGcm3 === null || el.densityGcm3 === undefined) return "Unknown";
    if (el.phaseAt20C === "gas") {
      var gPerL = Number((el.densityGcm3 * 1000).toPrecision(5));
      return gPerL + " g/L";
    }
    return el.densityGcm3 + " g/cm³";
  }

  function getPhaseAtTempK(el, tempK) {
    var tempC = tempK - 273.15;
    if (el.tempNote === "does-not-melt-at-1-atm") {
      if (el.boilingC === null) return "unknown";
      return tempC >= el.boilingC ? "gas" : "liquid";
    }
    if (el.tempNote === "sublimes") {
      if (el.boilingC === null) return "unknown";
      return tempC >= el.boilingC ? "gas" : "solid";
    }
    if (el.meltingC === null && el.boilingC === null) return "unknown";
    if (el.meltingC !== null && tempC < el.meltingC) return "solid";
    if (el.boilingC !== null && tempC >= el.boilingC) return "gas";
    if (el.meltingC !== null && el.boilingC !== null && tempC >= el.meltingC && tempC < el.boilingC) {
      return "liquid";
    }
    return "unknown";
  }

  function getCategoryLabel(categoryId) {
    var cats = root.ELEMENT_CATEGORIES || [];
    for (var i = 0; i < cats.length; i++) {
      if (cats[i].id === categoryId) return cats[i].label;
    }
    return "Unknown";
  }

  function computeNeutrons(el) {
    if (!el) return 0;
    return Math.max(0, Math.round(el.atomicMass) - el.number);
  }

  function getShellName(index) {
    return SHELL_NAMES[index] || ("Shell " + (index + 1));
  }

  function prefersReducedMotion() {
    return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function prefersDarkColorScheme() {
    return !!(root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  function safeStorageGet(key) {
    try {
      return root.localStorage ? root.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  }

  function safeStorageSet(key, value) {
    try {
      if (root.localStorage) root.localStorage.setItem(key, value);
    } catch (e) {
      // Ignore storage errors in sandboxed iframes / file:// restrictions
    }
  }

  function validateDataset() {
    var elements = root.ELEMENTS || [];
    var categories = root.ELEMENT_CATEGORIES || [];
    var validCats = {};
    var i;
    for (i = 0; i < categories.length; i++) {
      validCats[categories[i].id] = true;
    }

    var seenNumbers = {};
    var seenCoords = {};
    var issues = [];

    if (elements.length !== 118) {
      issues.push("Expected 118 elements, found " + elements.length);
    }

    for (i = 0; i < elements.length; i++) {
      var el = elements[i];
      if (seenNumbers[el.number]) {
        issues.push("Duplicate atomic number: " + el.number);
      }
      seenNumbers[el.number] = true;

      var shellSum = 0;
      for (var s = 0; s < el.shells.length; s++) shellSum += el.shells[s];
      if (shellSum !== el.number) {
        issues.push(el.symbol + ": shells sum (" + shellSum + ") != number (" + el.number + ")");
      }

      var cfgSum = 0;
      var regex = /\d[spdf](\d+)/g;
      var match;
      while ((match = regex.exec(el.electronConfigFull)) !== null) {
        cfgSum += parseInt(match[1], 10);
      }
      if (cfgSum !== el.number) {
        issues.push(el.symbol + ": electronConfigFull sum (" + cfgSum + ") != number (" + el.number + ")");
      }

      var coordKey = el.gridRow + "," + el.gridCol;
      if (seenCoords[coordKey]) {
        issues.push(el.symbol + ": grid coordinate collision at " + coordKey + " with " + seenCoords[coordKey]);
      }
      seenCoords[coordKey] = el.symbol;

      if (!validCats[el.category]) {
        issues.push(el.symbol + ": invalid category '" + el.category + "'");
      }
    }

    var result = {
      ok: issues.length === 0,
      count: elements.length,
      issues: issues
    };

    return result;
  }

  function maybeLogDebugValidation() {
    try {
      var params = new URLSearchParams(root.location ? root.location.search : "");
      if (params.has("debug")) {
        var res = validateDataset();
        console.log("[PT3D Debug] Dataset validation:", res.ok ? "PASS" : "FAIL", "| elements:", res.count);
        if (res.issues.length > 0) {
          console.log("[PT3D Debug] Issues:", res.issues);
        } else {
          console.log("[PT3D Debug] All checks passed: 118 elements, unique numbers, shells sum == Z, full config sum == Z, unique grid positions, valid categories.");
        }
      }
    } catch (e) {
      // Safe fallback
    }
  }

  PT3D.PHASE_INFO = PHASE_INFO;
  PT3D.CRYSTAL_INFO = CRYSTAL_INFO;
  PT3D.OXIDE_INFO = OXIDE_INFO;
  PT3D.escapeHtml = escapeHtml;
  PT3D.formatElectronConfigHtml = formatElectronConfigHtml;
  PT3D.formatNumberClean = formatNumberClean;
  PT3D.formatAtomicMassPanel = formatAtomicMassPanel;
  PT3D.formatAtomicMassCard = formatAtomicMassCard;
  PT3D.convertTemp = convertTemp;
  PT3D.getTempUnitSuffix = getTempUnitSuffix;
  PT3D.formatTempValue = formatTempValue;
  PT3D.formatDensity = formatDensity;
  PT3D.getPhaseAtTempK = getPhaseAtTempK;
  PT3D.getCategoryLabel = getCategoryLabel;
  PT3D.computeNeutrons = computeNeutrons;
  PT3D.getShellName = getShellName;
  PT3D.prefersReducedMotion = prefersReducedMotion;
  PT3D.prefersDarkColorScheme = prefersDarkColorScheme;
  PT3D.safeStorageGet = safeStorageGet;
  PT3D.safeStorageSet = safeStorageSet;
  PT3D.validateDataset = validateDataset;
  PT3D.maybeLogDebugValidation = maybeLogDebugValidation;
})(window);
