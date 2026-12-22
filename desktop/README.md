# FYNX Esports desktop app

A Windows desktop app that opens the live FYNX website in its own window.
It always shows the newest version of the site, because it loads the site from GitHub Pages.

## For users

Run `FYNX-Esports-1.0.0.exe`. No install is needed. The app starts, remembers your login and updates itself with the website.

- Links to other sites (for example Terms) open in your normal browser.
- Only one app window runs at a time.
- The app is not code-signed, so Windows SmartScreen may ask "Run anyway" the first time.

## Build it again (for the developer)

Needs Node.js 20 or newer (https://nodejs.org).

```
cd desktop
npm install
npm run build
```

The new file is in `desktop/dist/FYNX-Esports-<version>.exe`.

To change the version, edit `version` in `package.json`.

To try it without building:

```
npm start
```

## Files

- `main.js`: the app window. It opens `https://veljustplay.github.io/fynx-esports/dashboard.html`. The site sends a visitor without a login to the login page.
- `icon.png` and `build/icon.ico`: the app icon, made from `assets/logo.png`.
- `package.json`: app name, version and build settings (electron-builder, Windows portable target).
