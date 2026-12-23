# FYNX Esports desktop app

A Windows desktop app that opens the live FYNX website in its own window.

## What the app shows

Inside the app only these pages open:

- the login / register page,
- the dashboard (tickets, team chat, profile, pass),
- the legal pages from the footer: Legal notice, Privacy, Terms.

The public home page (`index.html`) and the marketing sections are not part of the app. Links to them go to the dashboard instead, and the extra nav links are hidden. Links to other websites open in the normal browser.

## Automatic updates

Updates are automatic in two ways:

1. **Website changes:** the app loads the live site from GitHub Pages. Every change you push to the site shows up in the app, with no new app release.
2. **App changes:** when the files in `desktop/` change on `main`, GitHub Actions builds a new installer and publishes a new GitHub Release with a higher version (1.0.1, 1.0.2, ...). The installed app checks for updates when it starts and every 4 hours. When a new version is ready, the app shows an **Update** button in the bottom right corner of the window. The user clicks it to download and restart into the new version. If the user does not click it, the app installs the update by itself after 7 days. The app also shows Windows notifications for new broadcasts and new chat messages.

The app version comes from the `version` field in `desktop/package.json` (three numbers, for example `2.0.1`). If that version is already released, the workflow adds 1 to the last number. Change the `version` field when you want a new major or minor version.

## For users

Run `FYNX-Esports-Setup-<version>.exe`. It installs the app for the current Windows user, adds a desktop shortcut, and starts the app. No admin rights are needed.

- The app shows an Update button when a new app version is ready. Click it to update. If you do not click it, the app updates itself after 7 days.
- The app shows Windows notifications for new broadcasts and chat messages.
- Links to other sites (for example Terms) open in your normal browser.
- Only one app window runs at a time.
- The app is not code-signed, so Windows SmartScreen may ask "Run anyway" the first time.

## Build it on your computer (for the developer)

Needs Node.js 20 or newer (https://nodejs.org).

```
cd desktop
npm install
npm run build
```

The new installer is in `desktop/dist/FYNX-Esports-Setup-<version>.exe`.
To publish a release from your computer, set `GH_TOKEN` to a GitHub token and run `npm run build -- --publish always`.

To try the app without building:

```
npm start
```

## Files

- `main.js`: the app window, the page list (login, dashboard, legal pages only), the Update button and auto-update code (electron-updater), and the Windows notifications.
- `preload.js`: the small bridge that lets the website ask the app for an update and show a Windows notification.
- `icon.png` and `build/icon.ico`: the app icon, made from the FYNX monogram.
- `package.json`: app name, version, build settings (NSIS installer) and the GitHub Releases publish target.
- `.github/workflows/desktop-release.yml`: the automatic build and release.
