/* brand-config.js — Purely declarative Brand / CI configuration
   Replace this file on the customer's central CI location for white-labeling.
   Zero logic belongs in this file.
*/
window.AVL_BRAND_CONFIG = {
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
  themeCssText: `
/* Optional overrides for Light/Dark UI, Print/PDF colors, Fonts & Radii */
:root {
  --font-ui: "Open Sans", sans-serif;
  --font-print: "Inter", sans-serif;
  --color-active-primary: #0099d9;
  --color-hover-primary: #0099d9;
  --color-border-hr: #0099d9;
  --color-text-placeholder: #0099d9;
  --color-donut-production: #0099d9;
  --color-sel-row-text: #000000;
  --pdf-accent: #0ea5e9;
  --pdf-accent-hover: #0284c7;
  --pdf-btn-hover: #0088cc;
  --radius-xs: 1px;
  --radius-sm: 2px;
  --radius-md: 4px;
  --radius-lg: 8px;
  --radius-xl: 14px;
}
body.dark-theme {
  --color-text-primary: #f5f5f5;
  --color-text-placeholder: #0099d9;
  --color-text-secondary: #999999;
  --color-bg-primary: #121212;
  --color-bg-secondary: #2a2a2a;
  --color-bg-sidebar: #222222;
  --color-border-hr: #0099d9;
  --color-hover-primary: #0099d9;
  --color-hover-secondary: #333333;
  --color-active-primary: #0099d9;
  --color-sel-row-text: #f5f5f5;
}
`
};
