/*
 * 3D Periodic Table - Annotated Element Card (Image 2 style), interactive callouts,
 * full icon legend, expanded modal, and SVG/PNG download.
 */
(function (root) {
  "use strict";
  var PT3D = (root.PT3D = root.PT3D || {});

  function getOxideIconInner(oxide, strokeColor) {
    switch (oxide) {
      case "strongly-acidic":
        return '<path d="M 18 5 A 11 11 0 0 0 18 27 Z" fill="' + strokeColor + '" stroke="' + strokeColor + '" stroke-width="2" stroke-linejoin="round"/>';
      case "weakly-acidic":
        return '<path d="M 18 5 A 11 11 0 0 0 18 27 Z" fill="none" stroke="' + strokeColor + '" stroke-width="2.1" stroke-linejoin="round"/>';
      case "amphoteric":
        return '<path d="M 16 5 A 11 11 0 0 0 16 27 Z" fill="' + strokeColor + '" stroke="' + strokeColor + '" stroke-width="1.8"/>' +
               '<path d="M 16 5 A 11 11 0 0 1 16 27 Z" fill="none" stroke="' + strokeColor + '" stroke-width="1.8"/>';
      case "weakly-basic":
        return '<path d="M 14 5 A 11 11 0 0 1 14 27 Z" fill="none" stroke="' + strokeColor + '" stroke-width="2.1" stroke-linejoin="round"/>';
      case "strongly-basic":
        return '<path d="M 14 5 A 11 11 0 0 1 14 27 Z" fill="' + strokeColor + '" stroke="' + strokeColor + '" stroke-width="2" stroke-linejoin="round"/>';
      case "neutral":
        return '<circle cx="16" cy="16" r="10" fill="none" stroke="' + strokeColor + '" stroke-width="2"/><line x1="8" y1="16" x2="24" y2="16" stroke="' + strokeColor + '" stroke-width="1.8"/>';
      case "not-applicable":
        return '<circle cx="16" cy="16" r="9" fill="none" stroke="' + strokeColor + '" stroke-width="1.8" opacity="0.65"/><line x1="9" y1="23" x2="23" y2="9" stroke="' + strokeColor + '" stroke-width="2"/>';
      default:
        return '<circle cx="16" cy="16" r="10" fill="none" stroke="' + strokeColor + '" stroke-width="1.7" stroke-dasharray="3 2.5"/><text x="16" y="20" text-anchor="middle" font-size="12" font-weight="700" fill="' + strokeColor + '">?</text>';
    }
  }

  function getCrystalIconInner(crystal, strokeColor) {
    switch (crystal) {
      case "hexagonal":
        return '<polygon points="16,3 27,9.5 27,22.5 16,29 5,22.5 5,9.5" fill="none" stroke="' + strokeColor + '" stroke-width="2" stroke-linejoin="round"/>' +
               '<line x1="16" y1="3" x2="16" y2="29" stroke="' + strokeColor + '" stroke-width="1.6"/>' +
               '<line x1="5" y1="9.5" x2="27" y2="22.5" stroke="' + strokeColor + '" stroke-width="1.6"/>' +
               '<line x1="27" y1="9.5" x2="5" y2="22.5" stroke="' + strokeColor + '" stroke-width="1.6"/>';
      case "cubic-simple":
        return '<polygon points="16,4 27,9 27,22 16,27 5,22 5,9" fill="none" stroke="' + strokeColor + '" stroke-width="1.9" stroke-linejoin="round"/>' +
               '<polyline points="5,9 16,14 27,9" fill="none" stroke="' + strokeColor + '" stroke-width="1.6"/>' +
               '<line x1="16" y1="14" x2="16" y2="27" stroke="' + strokeColor + '" stroke-width="1.6"/>';
      case "cubic-body-centered":
        return '<rect x="6" y="9" width="14" height="14" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<rect x="12" y="5" width="14" height="14" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<line x1="6" y1="9" x2="12" y2="5" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<line x1="20" y1="9" x2="26" y2="5" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<line x1="6" y1="23" x2="12" y2="19" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<line x1="20" y1="23" x2="26" y2="19" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<circle cx="16" cy="14" r="2.7" fill="' + strokeColor + '"/>';
      case "cubic-face-centered":
        return '<rect x="6" y="9" width="14" height="14" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<rect x="12" y="5" width="14" height="14" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<line x1="6" y1="9" x2="12" y2="5" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<line x1="20" y1="9" x2="26" y2="5" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<line x1="6" y1="23" x2="12" y2="19" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<line x1="20" y1="23" x2="26" y2="19" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<circle cx="13" cy="16" r="1.9" fill="' + strokeColor + '"/>' +
               '<circle cx="19" cy="12" r="1.9" fill="' + strokeColor + '"/>' +
               '<circle cx="16" cy="7" r="1.8" fill="' + strokeColor + '"/>';
      case "diamond-cubic":
        return '<rect x="6" y="6" width="20" height="20" fill="none" stroke="' + strokeColor + '" stroke-width="1.8"/>' +
               '<circle cx="16" cy="16" r="2.4" fill="' + strokeColor + '"/>' +
               '<line x1="16" y1="16" x2="9" y2="9" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<line x1="16" y1="16" x2="23" y2="9" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<line x1="16" y1="16" x2="9" y2="23" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<line x1="16" y1="16" x2="23" y2="23" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<circle cx="9" cy="9" r="1.8" fill="' + strokeColor + '"/><circle cx="23" cy="23" r="1.8" fill="' + strokeColor + '"/>';
      case "tetragonal":
        return '<rect x="9" y="4" width="11" height="20" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<rect x="13" y="8" width="11" height="20" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<line x1="9" y1="4" x2="13" y2="8" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="20" y1="4" x2="24" y2="8" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="9" y1="24" x2="13" y2="28" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="20" y1="24" x2="24" y2="28" stroke="' + strokeColor + '" stroke-width="1.4"/>';
      case "orthorhombic":
        return '<rect x="5" y="10" width="17" height="13" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<rect x="10" y="6" width="17" height="13" fill="none" stroke="' + strokeColor + '" stroke-width="1.7"/>' +
               '<line x1="5" y1="10" x2="10" y2="6" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="22" y1="10" x2="27" y2="6" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="5" y1="23" x2="10" y2="19" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="22" y1="23" x2="27" y2="19" stroke="' + strokeColor + '" stroke-width="1.4"/>';
      case "rhombohedral":
        return '<polygon points="16,4 27,10 16,16 5,10" fill="none" stroke="' + strokeColor + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<polygon points="16,16 27,22 16,28 5,22" fill="none" stroke="' + strokeColor + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<line x1="5" y1="10" x2="5" y2="22" stroke="' + strokeColor + '" stroke-width="1.6"/>' +
               '<line x1="27" y1="10" x2="27" y2="22" stroke="' + strokeColor + '" stroke-width="1.6"/>';
      case "monoclinic":
        return '<polygon points="9,8 23,8 19,24 5,24" fill="none" stroke="' + strokeColor + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<polygon points="14,5 28,5 24,21 10,21" fill="none" stroke="' + strokeColor + '" stroke-width="1.6" stroke-linejoin="round"/>' +
               '<line x1="9" y1="8" x2="14" y2="5" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="23" y1="8" x2="28" y2="5" stroke="' + strokeColor + '" stroke-width="1.4"/>' +
               '<line x1="5" y1="24" x2="10" y2="21" stroke="' + strokeColor + '" stroke-width="1.4"/>';
      case "triclinic":
        return '<polygon points="10,7 25,9 21,25 6,22" fill="none" stroke="' + strokeColor + '" stroke-width="1.8" stroke-linejoin="round"/>' +
               '<polyline points="10,7 14,4 28,6 25,9" fill="none" stroke="' + strokeColor + '" stroke-width="1.5"/>' +
               '<polyline points="28,6 24,21 21,25" fill="none" stroke="' + strokeColor + '" stroke-width="1.5"/>';
      default:
        return '<rect x="6" y="6" width="20" height="20" rx="2" fill="none" stroke="' + strokeColor + '" stroke-width="1.7" stroke-dasharray="3 2.5"/>' +
               '<text x="16" y="21" text-anchor="middle" font-size="13" font-weight="700" fill="' + strokeColor + '">?</text>';
    }
  }

  function getStateIconInner(phase, strokeColor) {
    switch (phase) {
      case "solid":
        return '<line x1="4" y1="16" x2="28" y2="16" stroke="' + strokeColor + '" stroke-width="3.2" stroke-linecap="round"/>';
      case "liquid":
        return '<path d="M 3 16 Q 7.5 10, 12 16 T 21 16 T 29 16" fill="none" stroke="' + strokeColor + '" stroke-width="2.6" stroke-linecap="round"/>';
      case "gas":
        return '<circle cx="8" cy="12" r="2.2" fill="' + strokeColor + '"/>' +
               '<circle cx="17" cy="9" r="2.2" fill="' + strokeColor + '"/>' +
               '<circle cx="24" cy="14" r="2.2" fill="' + strokeColor + '"/>' +
               '<circle cx="12" cy="21" r="2.2" fill="' + strokeColor + '"/>' +
               '<circle cx="21" cy="22" r="2.2" fill="' + strokeColor + '"/>';
      default:
        return '<line x1="4" y1="16" x2="28" y2="16" stroke="' + strokeColor + '" stroke-width="2.6" stroke-dasharray="5 4" stroke-linecap="round"/>';
    }
  }

  function buildStandaloneIconSvg(innerMarkup) {
    return '<svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">' + innerMarkup + "</svg>";
  }

  function buildElectronConfigTspans(configStr) {
    var src = String(configStr || "").trim();
    var out = "";
    var re = /(\d)([spdf])(\d+)/g;
    var lastIndex = 0;
    var pendingReset = false;
    var m;
    while ((m = re.exec(src)) !== null) {
      if (m.index > lastIndex) {
        var prefix = src.slice(lastIndex, m.index).replace(/\s+/g, "");
        if (prefix) {
          out += (pendingReset ? '<tspan dy="6">' + PT3D.escapeHtml(prefix) + "</tspan>" : PT3D.escapeHtml(prefix));
          pendingReset = false;
        }
      }
      out +=
        "<tspan" + (pendingReset ? ' dy="6"' : "") + ">" + PT3D.escapeHtml(m[1]) + "</tspan>" +
        '<tspan font-style="italic">' + PT3D.escapeHtml(m[2]) + "</tspan>" +
        '<tspan dy="-6" font-size="0.65em">' + PT3D.escapeHtml(m[3]) + "</tspan>";
      pendingReset = true;
      lastIndex = re.lastIndex;
    }
    if (lastIndex < src.length) {
      var tail = src.slice(lastIndex).replace(/\s+/g, "");
      if (tail) {
        out += (pendingReset ? '<tspan dy="6">' + PT3D.escapeHtml(tail) + "</tspan>" : PT3D.escapeHtml(tail));
      }
    }
    return out;
  }

  function getThemeColorsForCategory(category) {
    var cs = root.getComputedStyle(document.documentElement);
    return {
      bg: cs.getPropertyValue("--cat-" + category + "-bg").trim() || "#FFEFA8",
      accent: cs.getPropertyValue("--cat-" + category + "-accent").trim() || "#955600",
      ink: cs.getPropertyValue("--pt3d-card-ink").trim() || "#111317",
      line: cs.getPropertyValue("--pt3d-card-line").trim() || "#1f2328",
      surface: cs.getPropertyValue("--pt3d-bg-surface").trim() || "#ffffff",
      textPrimary: cs.getPropertyValue("--pt3d-text-primary").trim() || "#202124"
    };
  }

  function getCalloutExplanations(el) {
    var massText = PT3D.formatAtomicMassCard(el);
    var oxideMeta = PT3D.OXIDE_INFO[el.oxideCharacter] || PT3D.OXIDE_INFO.unknown;
    var crystalMeta = PT3D.CRYSTAL_INFO[el.crystalStructure] || PT3D.CRYSTAL_INFO.unknown;
    var phaseMeta = PT3D.PHASE_INFO[el.phaseAt20C] || PT3D.PHASE_INFO.unknown;

    return {
      "atomic-number": "Atomic number (" + el.number + "): The number of protons in the nucleus of every " + el.name.toLowerCase() + " atom.",
      "symbol": "Element symbol (" + el.symbol + "): One- or two-letter chemical symbol used in formulas and equations.",
      "electron-config": "Electron configuration (" + el.electronConfig + "): How electrons occupy orbitals around the nucleus; italic letters (s, p, d, f) indicate subshells.",
      "name": "Element name (" + el.name.toLowerCase() + "): Standard IUPAC English name of element #" + el.number + ".",
      "atomic-weight": "Atomic weight (" + massText + "): " + (el.atomicMassInterval ? "IUPAC standard atomic weight interval reflecting natural isotopic variation." : el.massIsMassNumber ? "Mass number of the most stable known isotope (no standard atomic weight)." : "Standard relative atomic mass (u)."),
      "oxide": "Oxide properties — " + oxideMeta.label + ": " + oxideMeta.description,
      "crystal": "Crystal structure — " + crystalMeta.label + ": " + crystalMeta.description,
      "state": "Physical state at 20 °C (68 °F) — " + phaseMeta.label + ": " + phaseMeta.description
    };
  }

  function renderCardDiagramSvg(el, colors, includeStandaloneTitle) {
    var massStr = PT3D.formatAtomicMassCard(el);
    var massFontSize = massStr.length > 15 ? 16 : massStr.length > 10 ? 18 : 20;
    var symFontSize = el.symbol.length > 1 ? 88 : 106;
    var cfgLen = String(el.electronConfig || "").replace(/\s+/g, "").length;
    var cfgFontSize = cfgLen > 18 ? 14 : cfgLen > 13 ? 16.5 : 20;
    var nameLower = el.name.toLowerCase();
    var nameFontSize = nameLower.length > 11 ? 18.5 : 23;

    var titleNode = includeStandaloneTitle
      ? '<text x="20" y="34" font-size="24" font-weight="700" fill="' + colors.ink + '">' + PT3D.escapeHtml(el.name) + "</text>"
      : "";
    var yOffset = includeStandaloneTitle ? 36 : 0;
    var vbHeight = includeStandaloneTitle ? 360 : 320;

    return (
      '<svg class="pt3d-card-svg" viewBox="0 0 680 ' + vbHeight + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Annotated element card for ' + PT3D.escapeHtml(el.name) + '">' +
      '<g font-family="Roboto, Arial, sans-serif">' +
      titleNode +
      '<g transform="translate(0,' + yOffset + ')">' +
        // Main rounded card tile
        '<rect x="190" y="18" width="265" height="270" rx="5" fill="' + colors.bg + '" stroke="' + colors.accent + '" stroke-width="3.2"/>' +

        // Atomic number
        '<g class="pt3d-card-part" data-part="atomic-number">' +
          '<rect class="pt3d-card-part-ring" x="199" y="25" width="76" height="44" rx="4"/>' +
          '<text x="204" y="61" font-size="38" font-weight="700" fill="' + colors.ink + '">' + el.number + "</text>" +
        "</g>" +

        // Atomic weight
        '<g class="pt3d-card-part" data-part="atomic-weight">' +
          '<rect class="pt3d-card-part-ring" x="278" y="26" width="170" height="32" rx="4"/>' +
          '<text x="444" y="50" text-anchor="end" font-size="' + massFontSize + '" font-weight="400" fill="' + colors.ink + '">' + PT3D.escapeHtml(massStr) + "</text>" +
        "</g>" +

        // Element symbol
        '<g class="pt3d-card-part" data-part="symbol">' +
          '<rect class="pt3d-card-part-ring" x="198" y="76" width="150" height="106" rx="6"/>' +
          '<text x="203" y="166" font-size="' + symFontSize + '" font-weight="700" letter-spacing="-2" fill="' + colors.ink + '">' + PT3D.escapeHtml(el.symbol) + "</text>" +
        "</g>" +

        // Electron configuration
        '<g class="pt3d-card-part" data-part="electron-config">' +
          '<rect class="pt3d-card-part-ring" x="199" y="206" width="184" height="34" rx="4"/>' +
          '<text x="204" y="232" font-size="' + cfgFontSize + '" font-weight="400" fill="' + colors.ink + '">' + buildElectronConfigTspans(el.electronConfig) + "</text>" +
        "</g>" +

        // Element name
        '<g class="pt3d-card-part" data-part="name">' +
          '<rect class="pt3d-card-part-ring" x="199" y="244" width="190" height="34" rx="4"/>' +
          '<text x="204" y="269" font-size="' + nameFontSize + '" font-weight="400" fill="' + colors.ink + '">' + PT3D.escapeHtml(nameLower) + "</text>" +
        "</g>" +

        // Three vertical right-side icons
        '<g class="pt3d-card-part" data-part="oxide" transform="translate(396, 86)">' +
          '<rect class="pt3d-card-part-ring" x="-4" y="-4" width="40" height="40" rx="6"/>' +
          getOxideIconInner(el.oxideCharacter, colors.accent) +
        "</g>" +

        '<g class="pt3d-card-part" data-part="crystal" transform="translate(396, 152)">' +
          '<rect class="pt3d-card-part-ring" x="-4" y="-4" width="40" height="40" rx="6"/>' +
          getCrystalIconInner(el.crystalStructure, colors.accent) +
        "</g>" +

        '<g class="pt3d-card-part" data-part="state" transform="translate(396, 212)">' +
          '<rect class="pt3d-card-part-ring" x="-4" y="-4" width="40" height="40" rx="6"/>' +
          getStateIconInner(el.phaseAt20C, colors.accent) +
        "</g>" +

        // Left Callouts (matching Image 2)
        '<g class="pt3d-callout-group" data-part="atomic-number">' +
          '<text class="pt3d-callout-label" x="96" y="45" text-anchor="end">atomic</text>' +
          '<text class="pt3d-callout-label" x="96" y="61" text-anchor="end">number</text>' +
          '<line class="pt3d-callout-line" x1="104" y1="53" x2="188" y2="53"/>' +
        "</g>" +

        '<g class="pt3d-callout-group" data-part="symbol">' +
          '<text class="pt3d-callout-label" x="96" y="130" text-anchor="end">symbol</text>' +
          '<line class="pt3d-callout-line" x1="104" y1="126" x2="188" y2="132"/>' +
        "</g>" +

        '<g class="pt3d-callout-group" data-part="electron-config">' +
          '<text class="pt3d-callout-label" x="118" y="198" text-anchor="end">electron</text>' +
          '<text class="pt3d-callout-label" x="118" y="214" text-anchor="end">configuration</text>' +
          '<line class="pt3d-callout-line" x1="126" y1="208" x2="188" y2="225"/>' +
        "</g>" +

        '<g class="pt3d-callout-group" data-part="name">' +
          '<text class="pt3d-callout-label" x="96" y="268" text-anchor="end">name</text>' +
          '<line class="pt3d-callout-line" x1="104" y1="264" x2="188" y2="264"/>' +
        "</g>" +

        // Right Callouts (matching Image 2)
        '<g class="pt3d-callout-group" data-part="atomic-weight">' +
          '<line class="pt3d-callout-line" x1="457" y1="45" x2="494" y2="33"/>' +
          '<text class="pt3d-callout-label" x="502" y="37" text-anchor="start">atomic weight</text>' +
        "</g>" +

        '<g class="pt3d-callout-group" data-part="oxide">' +
          '<line class="pt3d-callout-line" x1="436" y1="102" x2="494" y2="102"/>' +
          '<text class="pt3d-callout-label" x="502" y="98" text-anchor="start">acid-base properties</text>' +
          '<text class="pt3d-callout-label" x="502" y="114" text-anchor="start">of higher-valence oxides</text>' +
        "</g>" +

        '<g class="pt3d-callout-group" data-part="crystal">' +
          '<line class="pt3d-callout-line" x1="436" y1="168" x2="494" y2="184"/>' +
          '<text class="pt3d-callout-label" x="502" y="188" text-anchor="start">crystal structure</text>' +
        "</g>" +

        '<g class="pt3d-callout-group" data-part="state">' +
          '<line class="pt3d-callout-line" x1="436" y1="229" x2="494" y2="258"/>' +
          '<text class="pt3d-callout-label" x="502" y="256" text-anchor="start">physical state</text>' +
          '<text class="pt3d-callout-label" x="502" y="272" text-anchor="start">at 20 °C (68 °F)</text>' +
        "</g>" +
      "</g>" +
      "</g>" +
      "</svg>"
    );
  }

  function buildFullLegendHtml(accentColor) {
    var cats = root.ELEMENT_CATEGORIES || [];
    var catItems = "";
    for (var i = 0; i < cats.length; i++) {
      catItems +=
        '<div class="pt3d-full-legend-item">' +
          '<span class="pt3d-card-swatch" style="width:14px;height:14px;background:var(--cat-' + cats[i].id + '-bg);border-color:var(--cat-' + cats[i].id + '-accent);"></span>' +
          "<span>" + PT3D.escapeHtml(cats[i].label) + "</span>" +
        "</div>";
    }

    var phaseKeys = ["solid", "liquid", "gas", "unknown"];
    var phaseItems = "";
    for (var p = 0; p < phaseKeys.length; p++) {
      var pk = phaseKeys[p];
      phaseItems +=
        '<div class="pt3d-full-legend-item">' +
          '<span class="pt3d-card-legend-icon">' + buildStandaloneIconSvg(getStateIconInner(pk, accentColor)) + "</span>" +
          "<span>" + PT3D.escapeHtml(PT3D.PHASE_INFO[pk].label) + "</span>" +
        "</div>";
    }

    var crystalKeys = Object.keys(PT3D.CRYSTAL_INFO);
    var crystalItems = "";
    for (var c = 0; c < crystalKeys.length; c++) {
      var ck = crystalKeys[c];
      crystalItems +=
        '<div class="pt3d-full-legend-item">' +
          '<span class="pt3d-card-legend-icon">' + buildStandaloneIconSvg(getCrystalIconInner(ck, accentColor)) + "</span>" +
          "<span>" + PT3D.escapeHtml(PT3D.CRYSTAL_INFO[ck].label) + "</span>" +
        "</div>";
    }

    var oxideKeys = Object.keys(PT3D.OXIDE_INFO);
    var oxideItems = "";
    for (var o = 0; o < oxideKeys.length; o++) {
      var ok = oxideKeys[o];
      oxideItems +=
        '<div class="pt3d-full-legend-item">' +
          '<span class="pt3d-card-legend-icon">' + buildStandaloneIconSvg(getOxideIconInner(ok, accentColor)) + "</span>" +
          "<span>" + PT3D.escapeHtml(PT3D.OXIDE_INFO[ok].label) + "</span>" +
        "</div>";
    }

    return (
      '<div class="pt3d-full-legend pt3d-hidden">' +
        '<div class="pt3d-full-legend-group"><h4 class="pt3d-full-legend-heading">Categories</h4><div class="pt3d-full-legend-items">' + catItems + "</div></div>" +
        '<div class="pt3d-full-legend-group"><h4 class="pt3d-full-legend-heading">Physical State at 20 °C</h4><div class="pt3d-full-legend-items">' + phaseItems + "</div></div>" +
        '<div class="pt3d-full-legend-group"><h4 class="pt3d-full-legend-heading">Crystal Structure</h4><div class="pt3d-full-legend-items">' + crystalItems + "</div></div>" +
        '<div class="pt3d-full-legend-group"><h4 class="pt3d-full-legend-heading">Oxide Acid–Base Character</h4><div class="pt3d-full-legend-items">' + oxideItems + "</div></div>" +
      "</div>"
    );
  }

  function renderCardContainer(hostEl, el, isModal) {
    if (!el) {
      hostEl.innerHTML = "";
      return;
    }
    var colors = getThemeColorsForCategory(el.category);
    var catLabel = PT3D.getCategoryLabel(el.category);
    var phaseLabel = (PT3D.PHASE_INFO[el.phaseAt20C] && PT3D.PHASE_INFO[el.phaseAt20C].label) || "Unknown";
    var crystalLabel = (PT3D.CRYSTAL_INFO[el.crystalStructure] && PT3D.CRYSTAL_INFO[el.crystalStructure].label) || "Unknown";
    var oxideLabel = (PT3D.OXIDE_INFO[el.oxideCharacter] && PT3D.OXIDE_INFO[el.oxideCharacter].label) || "Unknown";

    var html =
      '<div class="pt3d-card-wrap">' +
        '<div class="pt3d-card-diagram-box">' + renderCardDiagramSvg(el, colors, false) + "</div>" +
        '<div class="pt3d-callout-explain pt3d-hidden"></div>' +
        '<div class="pt3d-card-legend" style="border-color:' + colors.accent + ';">' +
          '<div class="pt3d-card-legend-row">' +
            '<div class="pt3d-card-legend-cell">' +
              '<span class="pt3d-card-swatch" style="background:' + colors.bg + ';border-color:' + colors.accent + ';"></span>' +
              "<span>" + PT3D.escapeHtml(catLabel) + "</span>" +
            "</div>" +
            '<div class="pt3d-card-legend-cell">' +
              '<span class="pt3d-card-legend-icon" style="color:' + colors.accent + ';">' + buildStandaloneIconSvg(getStateIconInner(el.phaseAt20C, colors.accent)) + "</span>" +
              "<span>" + PT3D.escapeHtml(phaseLabel) + "</span>" +
            "</div>" +
          "</div>" +
          '<div class="pt3d-card-legend-row" style="border-top-color:' + colors.accent + ';">' +
            '<div class="pt3d-card-legend-cell">' +
              '<span class="pt3d-card-legend-icon" style="color:' + colors.accent + ';">' + buildStandaloneIconSvg(getCrystalIconInner(el.crystalStructure, colors.accent)) + "</span>" +
              "<span>" + PT3D.escapeHtml(crystalLabel) + "</span>" +
            "</div>" +
            '<div class="pt3d-card-legend-cell">' +
              '<span class="pt3d-card-legend-icon" style="color:' + colors.accent + ';">' + buildStandaloneIconSvg(getOxideIconInner(el.oxideCharacter, colors.accent)) + "</span>" +
              "<span>" + PT3D.escapeHtml(oxideLabel) + "</span>" +
            "</div>" +
          "</div>" +
        "</div>" +
        '<button type="button" class="pt3d-btn-subtle pt3d-full-legend-toggle" aria-expanded="false">Show full icon legend</button>' +
        buildFullLegendHtml(colors.accent) +
      "</div>";

    hostEl.innerHTML = html;

    var wrap = hostEl.querySelector(".pt3d-card-wrap");
    if (!isModal && !PT3D.prefersReducedMotion()) {
      wrap.classList.add("is-flipping");
    }

    // Wire interactive callouts <-> card parts
    var explanations = getCalloutExplanations(el);
    var explainBox = hostEl.querySelector(".pt3d-callout-explain");
    var svgEl = hostEl.querySelector(".pt3d-card-svg");

    function setHotPart(part, active) {
      if (!part || !svgEl) return;
      var nodes = svgEl.querySelectorAll('[data-part="' + part + '"]');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].classList.toggle("is-hot", active);
      }
    }

    svgEl.addEventListener("mouseover", function (ev) {
      var target = ev.target.closest("[data-part]");
      if (target) setHotPart(target.dataset.part, true);
    });

    svgEl.addEventListener("mouseout", function (ev) {
      var target = ev.target.closest("[data-part]");
      if (target) setHotPart(target.dataset.part, false);
    });

    svgEl.addEventListener("click", function (ev) {
      var target = ev.target.closest("[data-part]");
      if (!target) return;
      var text = explanations[target.dataset.part];
      if (!text) return;
      explainBox.textContent = text;
      explainBox.classList.remove("pt3d-hidden");
    });

    var toggleBtn = hostEl.querySelector(".pt3d-full-legend-toggle");
    var fullBox = hostEl.querySelector(".pt3d-full-legend");
    toggleBtn.addEventListener("click", function () {
      var willShow = fullBox.classList.contains("pt3d-hidden");
      fullBox.classList.toggle("pt3d-hidden", !willShow);
      toggleBtn.setAttribute("aria-expanded", willShow ? "true" : "false");
      toggleBtn.textContent = willShow ? "Hide full icon legend" : "Show full icon legend";
    });
  }

  function buildExportSvgString(el) {
    var colors = getThemeColorsForCategory(el.category);
    var catLabel = PT3D.getCategoryLabel(el.category);
    var phaseLabel = (PT3D.PHASE_INFO[el.phaseAt20C] && PT3D.PHASE_INFO[el.phaseAt20C].label) || "Unknown";
    var crystalLabel = (PT3D.CRYSTAL_INFO[el.crystalStructure] && PT3D.CRYSTAL_INFO[el.crystalStructure].label) || "Unknown";
    var oxideLabel = (PT3D.OXIDE_INFO[el.oxideCharacter] && PT3D.OXIDE_INFO[el.oxideCharacter].label) || "Unknown";

    var innerDiagram = renderCardDiagramSvg(el, colors, true)
      .replace(/^<svg[^>]*>/, "")
      .replace(/<\/svg>$/, "");

    var styleBlock =
      "<style>" +
      ".pt3d-callout-label{fill:" + colors.ink + ";font-family:Roboto,Arial,sans-serif;font-size:13px;}" +
      ".pt3d-callout-line{stroke:" + colors.line + ";stroke-width:1.3;fill:none;}" +
      ".pt3d-card-part-ring{display:none;}" +
      "</style>";

    var legendSvg =
      '<g transform="translate(20, 355)" font-family="Roboto, Arial, sans-serif">' +
        '<rect x="0" y="0" width="640" height="84" fill="' + colors.surface + '" stroke="' + colors.accent + '" stroke-width="2"/>' +
        '<line x1="0" y1="42" x2="640" y2="42" stroke="' + colors.accent + '" stroke-width="1.6"/>' +
        '<rect x="14" y="11" width="20" height="20" fill="' + colors.bg + '" stroke="' + colors.accent + '" stroke-width="1.5"/>' +
        '<text x="44" y="26" font-size="13" fill="' + colors.ink + '">' + PT3D.escapeHtml(catLabel) + "</text>" +
        '<g transform="translate(330, 5)">' + getStateIconInner(el.phaseAt20C, colors.accent) + "</g>" +
        '<text x="372" y="26" font-size="13" fill="' + colors.ink + '">' + PT3D.escapeHtml(phaseLabel) + "</text>" +
        '<g transform="translate(8, 47)">' + getCrystalIconInner(el.crystalStructure, colors.accent) + "</g>" +
        '<text x="44" y="68" font-size="13" fill="' + colors.ink + '">' + PT3D.escapeHtml(crystalLabel) + "</text>" +
        '<g transform="translate(330, 47)">' + getOxideIconInner(el.oxideCharacter, colors.accent) + "</g>" +
        '<text x="372" y="68" font-size="13" fill="' + colors.ink + '">' + PT3D.escapeHtml(oxideLabel) + "</text>" +
      "</g>";

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="680" height="460" viewBox="0 0 680 460">' +
      styleBlock +
      '<rect width="680" height="460" fill="' + colors.surface + '"/>' +
      innerDiagram +
      legendSvg +
      "</svg>"
    );
  }

  function triggerDownload(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function downloadCardSvg(el) {
    if (!el) return;
    var svgStr = buildExportSvgString(el);
    var blob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    triggerDownload(blob, el.symbol.toLowerCase() + "-element-card.svg");
  }

  function downloadCardPng(el) {
    if (!el) return;
    var svgStr = buildExportSvgString(el);
    var img = new Image();
    var svgBlob = new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" });
    var url = URL.createObjectURL(svgBlob);

    img.onload = function () {
      var canvas = document.createElement("canvas");
      canvas.width = 1360;
      canvas.height = 920;
      var ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      if (canvas.toBlob) {
        canvas.toBlob(function (pngBlob) {
          if (pngBlob) triggerDownload(pngBlob, el.symbol.toLowerCase() + "-element-card.png");
        }, "image/png");
      }
    };
    img.src = url;
  }

  function createCardController() {
    var inlineHost = document.getElementById("pt3d-card-inline-host");
    var modalBackdrop = document.getElementById("pt3d-card-modal-backdrop");
    var modalTitle = document.getElementById("pt3d-card-modal-title");
    var modalHost = document.getElementById("pt3d-card-modal-host");
    var modalCloseBtn = document.getElementById("pt3d-card-modal-close");

    var expandBtn = document.getElementById("pt3d-card-expand-btn");
    var expandTopBtn = document.getElementById("pt3d-expand-card-top-btn");
    var dlSvgBtn = document.getElementById("pt3d-card-dl-svg-btn");
    var dlPngBtn = document.getElementById("pt3d-card-dl-png-btn");
    var modalDlSvgBtn = document.getElementById("pt3d-modal-dl-svg-btn");
    var modalDlPngBtn = document.getElementById("pt3d-modal-dl-png-btn");

    var currentEl = null;

    function openModal() {
      if (!currentEl) return;
      modalTitle.textContent = currentEl.name;
      renderCardContainer(modalHost, currentEl, true);
      modalBackdrop.classList.add("is-open");
      modalBackdrop.setAttribute("aria-hidden", "false");
    }

    function closeModal() {
      modalBackdrop.classList.remove("is-open");
      modalBackdrop.setAttribute("aria-hidden", "true");
    }

    expandBtn.addEventListener("click", openModal);
    if (expandTopBtn) expandTopBtn.addEventListener("click", openModal);
    modalCloseBtn.addEventListener("click", closeModal);
    modalBackdrop.addEventListener("click", function (ev) {
      if (ev.target === modalBackdrop) closeModal();
    });

    dlSvgBtn.addEventListener("click", function () { downloadCardSvg(currentEl); });
    dlPngBtn.addEventListener("click", function () { downloadCardPng(currentEl); });
    modalDlSvgBtn.addEventListener("click", function () { downloadCardSvg(currentEl); });
    modalDlPngBtn.addEventListener("click", function () { downloadCardPng(currentEl); });

    return {
      setElement: function (el) {
        currentEl = el;
        renderCardContainer(inlineHost, el, false);
        if (modalBackdrop.classList.contains("is-open") && el) {
          modalTitle.textContent = el.name;
          renderCardContainer(modalHost, el, true);
        }
      },
      refreshTheme: function () {
        if (currentEl) {
          renderCardContainer(inlineHost, currentEl, false);
          if (modalBackdrop.classList.contains("is-open")) {
            renderCardContainer(modalHost, currentEl, true);
          }
        }
      },
      isModalOpen: function () {
        return modalBackdrop.classList.contains("is-open");
      },
      closeModal: closeModal
    };
  }

  PT3D.createCardController = createCardController;
})(window);
