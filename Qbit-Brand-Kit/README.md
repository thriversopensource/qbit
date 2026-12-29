# Qbit — Complete Brand Kit (v1.0)

Visual identity, logo lockups, app icons, favicons, social banners, developer design tokens, and official brand guidelines for **Qbit — Real-Time Multiplayer Quiz & Coding Arena**.

---

## Folder Inventory

```text
Qbit-Brand-Kit/
├── Qbit-Brand-Guidelines.pdf              # 5-page Brand Guidelines & Visual Identity Book
├── README.md                              # Quick-start guide (this file)
├── logos/
│   ├── qbit-logo-primary-transparent.png  # Primary stacked lockup (light mode, 2048x2048)
│   ├── qbit-logo-light-bg.png             # Stacked lockup on solid #FFFFFF
│   ├── qbit-logo-dark-transparent.png     # Dark-mode titanium + emerald stacked lockup (transparent)
│   ├── qbit-logo-dark-bg.png              # Dark-mode lockup on #0D1117 obsidian
│   ├── qbit-logo-horizontal-light.png     # Horizontal navbar lockup (light mode, transparent)
│   ├── qbit-logo-horizontal-dark.png      # Horizontal navbar lockup (dark mode, transparent)
│   ├── qbit-logo-mono-black.png           # Monochrome #0D1117 (transparent)
│   └── qbit-logo-mono-white.png           # Monochrome #F8FAFC (transparent)
├── icons/
│   ├── qbit-mark-light-transparent.png    # 1024x1024 faceted Q icon (light mode)
│   ├── qbit-mark-dark-transparent.png     # 1024x1024 faceted Q icon (dark mode)
│   ├── qbit-app-icon-dark-1024.png        # 1024x1024 dark squircle app badge
│   ├── qbit-app-icon-light-1024.png       # 1024x1024 light squircle app badge
│   └── qbit-mark.svg                      # Scalable faceted vector Q icon
├── favicons/
│   ├── favicon.ico                        # Multi-resolution (16/32/48px)
│   ├── favicon.svg                        # Scalable SVG browser tab icon
│   ├── favicon-16x16.png
│   ├── favicon-32x32.png
│   ├── apple-touch-icon.png               # 180x180 iOS home screen icon
│   ├── android-chrome-192x192.png
│   ├── android-chrome-512x512.png
│   └── site.webmanifest
├── social/
│   ├── github-social-preview-1280x640.png # Upload under GitHub Repo -> Settings -> Social Preview
│   ├── og-image-1200x630.png              # Open Graph link preview meta image
│   └── social-banner-1500x500.png         # LinkedIn / X / GitHub README banner
└── tokens/
    ├── design-tokens.json                 # W3C-format tokens for Figma / Style Dictionary
    ├── qbit-theme.css                     # Drop-in CSS custom properties (dark & light)
    ├── tailwind-v4-theme.css              # Tailwind CSS v4 @theme setup
    └── angular-variables.scss             # Drop-in Angular SCSS variables & mixins
```

---

## Quick Start for Your Angular Client

1. **Copy favicons** from `favicons/` into `client/public/` and add to `client/src/index.html`:

```html
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
<link rel="manifest" href="/site.webmanifest" />
<meta name="theme-color" content="#0D1117" />
```

2. **Copy navbar logos** (`logos/qbit-logo-horizontal-dark.png` and `logos/qbit-logo-horizontal-light.png`) into `client/public/assets/brand/`.
3. **Import theme tokens** by pasting `tokens/tailwind-v4-theme.css` (if using Tailwind v4) or `tokens/qbit-theme.css` into `client/src/styles.css`.
4. **Set GitHub repo social preview** using `social/github-social-preview-1280x640.png` under *Settings → General → Social preview*.
