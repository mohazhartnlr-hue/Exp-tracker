# My Expenses

A private, offline-first personal expense tracker website and installable mobile app (PWA) in **₹ INR**. No Play Store, no accounts, no cloud servers—all your data stays locally on your own device.

## What's Inside

- `index.html` — Welcome / Home website with feature overview, Dark/Light toggle, and phone install instructions.
- `app.html` — Full interactive dashboard (Overview, Transactions, Insights, Budget, Categories & Data).
- `manifest.webmanifest` & `sw.js` — PWA installability and 100% offline caching.
- `css/styles.css` — Responsive design system (Dark mode default + Light mode toggle).
- `js/` — Zero-dependency data store (`en-IN` INR formatting), pure SVG interactive charts, theme manager, and controllers.
- `icons/` — Generated app icons (`icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, `icon.svg`).

## Run Locally (PC)

Open a terminal inside the `my-expenses` folder and run:

```powershell
python -m http.server 8080
```

Then visit:
- Website: `http://localhost:8080/index.html`
- App Dashboard: `http://localhost:8080/app.html`

> **Tip:** Opening via `http://localhost:8080` enables the offline Service Worker and PWA install button.

## Install on Your Android Phone (No Play Store)

1. Host this folder on any free HTTPS static host (like GitHub Pages, Netlify, or Cloudflare Pages) **or** access your PC's local server on the same Wi-Fi (note: Chrome requires HTTPS or `localhost` for full Service Worker install prompts).
2. Open the site in **Chrome on Android**.
3. Tap **⋮ → Install app** (or **Add to Home screen**).
4. **My Expenses** appears in your app drawer, launches fullscreen, and works offline.

## Convert to a Standalone `.apk` Later

Whenever you want an actual `.apk` file to sideload:
- **Easiest (0 GB local tools):** Upload the hosted HTTPS URL to [PWABuilder](https://www.pwabuilder.com/) → **Package for Stores → Android → Download `.apk`**.
- **Local Android build:** Wrap this folder with **Capacitor** or a minimal Android **WebView** project when you're ready to install Android SDK/Java.

## Backups

Go to **Categories & Data → Export & Backup** inside the app to save:
- **CSV** for Excel or Google Sheets
- **JSON** full backup (entries, budgets, custom categories) that you can import/restore on another device anytime.
