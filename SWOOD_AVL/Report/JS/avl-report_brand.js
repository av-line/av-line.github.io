/* avl-report_brand.js — Central White-Label Branding Engine
   Reads window.AVL_BRAND_CONFIG (declarative data), merges with AV-Line defaults,
   injects fonts / theme CSS / favicon synchronously in <head>, and exposes window.AVL_BRAND.
*/
(function () {
  'use strict';

  const DEFAULT_BRAND = {
    schemaVersion: 1,
    name: "AV-Line",
    titlePrefix: "AV-Line",
    websiteUrl: "https://www.av-line.de/",
    pdfHeaderTitle: {
      de: "AV-LINE PROJEKT REPORT",
      en: "AV-LINE PROJECT REPORT"
    },
    fontUrls: [
      "https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;600;700&display=swap",
      "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
    ],
    logos: {
      wideLight:    "https://av-line.github.io/images/LogoAVLine.webp",
      wideDark:     "https://av-line.github.io/images/LogoAVLine.webp",
      compactLight: "https://av-line.github.io/images/LogoAV.webp",
      compactDark:  "https://av-line.github.io/images/LogoAV.webp",
      printLight:   "https://av-line.github.io/images/LogoAV.webp",
      favicon:      "https://av-line.github.io/images/LogoAV.webp"
    },
    themeCssText: ""
  };

  function cloneValue(val) {
    if (Array.isArray(val)) return val.map(cloneValue);
    if (val && typeof val === 'object') {
      const out = {};
      Object.keys(val).forEach(k => { out[k] = cloneValue(val[k]); });
      return out;
    }
    return val;
  }

  function isNonEmptyString(v) {
    return typeof v === 'string' && v.trim() !== '';
  }

  function resolveBrand(rawCfg) {
    const cfg = (rawCfg && typeof rawCfg === 'object') ? rawCfg : {};
    const name = isNonEmptyString(cfg.name) ? cfg.name.trim() : DEFAULT_BRAND.name;
    const titlePrefix = isNonEmptyString(cfg.titlePrefix)
      ? cfg.titlePrefix.trim()
      : (isNonEmptyString(cfg.name) ? cfg.name.trim() : DEFAULT_BRAND.titlePrefix);

    // Explicit "" or null keeps websiteUrl empty (suppresses logo link)
    let websiteUrl = DEFAULT_BRAND.websiteUrl;
    if (typeof cfg.websiteUrl !== 'undefined') {
      websiteUrl = (cfg.websiteUrl === null || String(cfg.websiteUrl).trim() === '')
        ? ''
        : String(cfg.websiteUrl).trim();
    }

    const cfgTitles = (cfg.pdfHeaderTitle && typeof cfg.pdfHeaderTitle === 'object') ? cfg.pdfHeaderTitle : {};
    const hasCustomName = isNonEmptyString(cfg.name) && cfg.name.trim() !== DEFAULT_BRAND.name;
    const defaultDe = hasCustomName ? (name.toUpperCase() + " PROJEKT REPORT") : DEFAULT_BRAND.pdfHeaderTitle.de;
    const defaultEn = hasCustomName ? (name.toUpperCase() + " PROJECT REPORT") : DEFAULT_BRAND.pdfHeaderTitle.en;
    const pdfHeaderTitle = {
      de: isNonEmptyString(cfgTitles.de) ? cfgTitles.de.trim() : defaultDe,
      en: isNonEmptyString(cfgTitles.en) ? cfgTitles.en.trim() : defaultEn
    };

    const cfgLogos = (cfg.logos && typeof cfg.logos === 'object') ? cfg.logos : {};
    const pickLogo = (val) => (typeof val === 'string' && val.trim() !== '') ? val.trim() : '';

    const wideLight = pickLogo(cfgLogos.wideLight) || DEFAULT_BRAND.logos.wideLight;
    const wideDark = pickLogo(cfgLogos.wideDark) || wideLight;
    const compactLight = pickLogo(cfgLogos.compactLight) || (hasCustomName && pickLogo(cfgLogos.wideLight) ? wideLight : DEFAULT_BRAND.logos.compactLight);
    const compactDark = pickLogo(cfgLogos.compactDark) || compactLight;
    const printLight = pickLogo(cfgLogos.printLight) || compactLight || wideLight;
    const favicon = pickLogo(cfgLogos.favicon) || compactLight || wideLight;

    const fontUrls = Array.isArray(cfg.fontUrls)
      ? cfg.fontUrls.filter(isNonEmptyString).map(u => u.trim())
      : DEFAULT_BRAND.fontUrls.slice();

    const themeCssText = (typeof cfg.themeCssText === 'string') ? cfg.themeCssText : '';

    return {
      schemaVersion: typeof cfg.schemaVersion === 'number' ? cfg.schemaVersion : DEFAULT_BRAND.schemaVersion,
      name,
      titlePrefix,
      websiteUrl,
      pdfHeaderTitle,
      fontUrls,
      logos: {
        wideLight,
        wideDark,
        compactLight,
        compactDark,
        printLight,
        favicon
      },
      themeCssText
    };
  }

  let activeBrand = resolveBrand(window.AVL_BRAND_CONFIG);
  let hasExplicitActiveRgb = false;
  let hasExplicitPdfAccentRgb = false;

  function checkExplicitRgbVars(cssText) {
    const src = String(cssText || '');
    hasExplicitActiveRgb = /--color-active-primary-rgb\s*:/.test(src);
    hasExplicitPdfAccentRgb = /--pdf-accent-rgb\s*:/.test(src);
  }

  function parseColorToRgb(str) {
    if (!str || typeof str !== 'string') return null;
    const s = str.trim();

    // #RGB or #RRGGBB
    const hexMatch = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(s);
    if (hexMatch) {
      let h = hexMatch[1];
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16)
      ];
    }

    // rgb(r, g, b) or rgba(r, g, b, a)
    const rgbMatch = /^rgba?\(\s*([0-9.]+)\s*[, ]\s*([0-9.]+)\s*[, ]\s*([0-9.]+)/i.exec(s);
    if (rgbMatch) {
      const clamp = (n) => Math.max(0, Math.min(255, Math.round(parseFloat(n))));
      return [clamp(rgbMatch[1]), clamp(rgbMatch[2]), clamp(rgbMatch[3])];
    }

    return null;
  }

  function getCssVar(name, fallback) {
    try {
      const target = (document.body && document.body.classList.contains('dark-theme'))
        ? document.body
        : document.documentElement;
      if (!target || typeof window.getComputedStyle !== 'function') return fallback || '';
      const val = window.getComputedStyle(target).getPropertyValue(name);
      if (val && val.trim() !== '') return val.trim();
      if (target !== document.documentElement && document.documentElement) {
        const rootVal = window.getComputedStyle(document.documentElement).getPropertyValue(name);
        if (rootVal && rootVal.trim() !== '') return rootVal.trim();
      }
    } catch (e) { /* ignore */ }
    return fallback || '';
  }

  function getColorRgb(varName, fallbackRgb) {
    const val = getCssVar(varName, '');
    const parsed = parseColorToRgb(val);
    if (parsed) return parsed;
    return Array.isArray(fallbackRgb) ? fallbackRgb.slice(0, 3) : [0, 153, 217];
  }

  function getColorHexInt(varName, fallbackInt) {
    const val = getCssVar(varName, '');
    const parsed = parseColorToRgb(val);
    if (parsed) {
      return ((parsed[0] & 255) << 16) | ((parsed[1] & 255) << 8) | (parsed[2] & 255);
    }
    return (typeof fallbackInt === 'number') ? fallbackInt : 0x0099d9;
  }

  function syncDerivedRgbVars() {
    try {
      const root = document.documentElement;
      if (!root || !root.style) return;

      if (!hasExplicitActiveRgb) {
        const activeVal = getCssVar('--color-active-primary', '');
        const activeRgb = parseColorToRgb(activeVal);
        if (activeRgb) {
          root.style.setProperty('--color-active-primary-rgb', `${activeRgb[0]}, ${activeRgb[1]}, ${activeRgb[2]}`);
        }
      }

      if (!hasExplicitPdfAccentRgb) {
        const pdfVal = getCssVar('--pdf-accent', '') || getCssVar('--color-active-primary', '');
        const pdfRgb = parseColorToRgb(pdfVal);
        if (pdfRgb) {
          root.style.setProperty('--pdf-accent-rgb', `${pdfRgb[0]}, ${pdfRgb[1]}, ${pdfRgb[2]}`);
        }
      }
    } catch (e) { /* ignore */ }
  }

  function injectFonts(fontUrls) {
    if (!document.head || !Array.isArray(fontUrls)) return;
    fontUrls.forEach(url => {
      if (!isNonEmptyString(url)) return;
      const existing = document.head.querySelectorAll('link[data-avl-brand-font="true"]');
      for (let i = 0; i < existing.length; i++) {
        if (existing[i].getAttribute('href') === url) return;
      }
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = url;
      link.setAttribute('data-avl-brand-font', 'true');
      document.head.appendChild(link);
    });
  }

  function injectThemeCss(cssText) {
    if (!document.head) return;
    let styleEl = document.getElementById('avl-brand-theme');
    if (!isNonEmptyString(cssText)) {
      if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
      return;
    }
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'avl-brand-theme';
    }
    styleEl.textContent = cssText;
    // Append at end of <head> so brand overrides win over base stylesheets
    document.head.appendChild(styleEl);
  }

  function applyFavicon(faviconUrl) {
    if (!document.head || !isNonEmptyString(faviconUrl)) return;
    let link = document.head.querySelector('link[data-avl-brand-favicon="true"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      link.setAttribute('data-avl-brand-favicon', 'true');
      document.head.appendChild(link);
    }
    if (link.getAttribute('href') !== faviconUrl) {
      link.setAttribute('href', faviconUrl);
    }
  }

  function getLogo(slot, isDark) {
    const dark = (typeof isDark === 'boolean')
      ? isDark
      : !!(document.body && document.body.classList.contains('dark-theme'));
    const logos = activeBrand.logos;
    switch (slot) {
      case 'wide':
        return dark ? (logos.wideDark || logos.wideLight) : logos.wideLight;
      case 'compact':
        return dark ? (logos.compactDark || logos.compactLight) : logos.compactLight;
      case 'wideLight':
      case 'wideDark':
      case 'compactLight':
      case 'compactDark':
      case 'printLight':
      case 'favicon':
        return logos[slot] || '';
      default:
        return dark ? (logos.wideDark || logos.wideLight) : logos.wideLight;
    }
  }

  function updateLogos(isDark) {
    const dark = (typeof isDark === 'boolean')
      ? isDark
      : !!(document.body && document.body.classList.contains('dark-theme'));
    const wideSrc = getLogo('wide', dark);
    const compactSrc = getLogo('compact', dark);
    const altText = activeBrand.name || DEFAULT_BRAND.name;

    document.querySelectorAll('img.header-logo.logo-wide').forEach(img => {
      if (wideSrc && img.getAttribute('src') !== wideSrc) {
        img.setAttribute('src', wideSrc);
      }
      if (img.getAttribute('alt') !== altText) {
        img.setAttribute('alt', altText);
      }
    });

    document.querySelectorAll('img.header-logo.logo-compact').forEach(img => {
      if (compactSrc && img.getAttribute('src') !== compactSrc) {
        img.setAttribute('src', compactSrc);
      }
      if (img.getAttribute('alt') !== altText) {
        img.setAttribute('alt', altText);
      }
    });
  }

  function getTitlePrefix() {
    return activeBrand.titlePrefix || activeBrand.name || DEFAULT_BRAND.titlePrefix;
  }

  function getPdfHeaderTitle(lang) {
    const l = (typeof lang === 'string' && lang.trim())
      ? lang.trim().toLowerCase()
      : (window.AVL_LANG && typeof window.AVL_LANG.getLang === 'function' ? window.AVL_LANG.getLang() : 'en');
    const titles = activeBrand.pdfHeaderTitle || DEFAULT_BRAND.pdfHeaderTitle;
    return titles[l] || titles.en || titles.de || DEFAULT_BRAND.pdfHeaderTitle.en;
  }

  function getRawConfig() {
    if (window.AVL_BRAND_CONFIG && typeof window.AVL_BRAND_CONFIG === 'object') {
      return cloneValue(window.AVL_BRAND_CONFIG);
    }
    return cloneValue(DEFAULT_BRAND);
  }

  function applyTheme() {
    activeBrand = resolveBrand(window.AVL_BRAND_CONFIG);
    checkExplicitRgbVars(activeBrand.themeCssText);
    injectFonts(activeBrand.fontUrls);
    injectThemeCss(activeBrand.themeCssText);
    applyFavicon(activeBrand.logos.favicon);
    syncDerivedRgbVars();
    if (document.body) {
      updateLogos();
    }
  }

  window.AVL_BRAND = {
    get: () => cloneValue(activeBrand),
    getRawConfig,
    getTitlePrefix,
    getPdfHeaderTitle,
    getLogo,
    updateLogos,
    getCssVar,
    getColorRgb,
    getColorHexInt,
    syncDerivedRgbVars,
    applyTheme,
    _parseColorToRgb: parseColorToRgb
  };

  // Run immediately in <head> to prevent FOUC
  applyTheme();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      syncDerivedRgbVars();
      updateLogos();
    });
  }
})();
