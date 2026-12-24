# Wardrobe

A private wardrobe app for one person: photograph what you own, see what's missing or worn out,
mix outfits and pack for trips. Plain HTML, CSS and JavaScript: no build, no accounts, no outside requests.

## What it does

- **Stuff**: photos by category with colour, age, condition, "wore it today" and filters.
- **Basics**: a starter wardrobe with target counts you can change.
- **Shop**: built from items marked *Replace*, unmet basics and your own entries.
- **Mix**: swipe or shuffle outfits and save the good ones.
- **Pack**: trip checklists that scale with the number of nights.
- **Settings** (top right): backup, restore, theme.

## Run it

Serve the folder over HTTP (opening `index.html` directly will not work):

    python3 -m http.server 8000

Then open <http://localhost:8000>. To use it on a phone and install it, host the folder on any
HTTPS static host (any sub-path is fine), open it and choose *Add to Home screen*.
Offline use and installing need HTTPS (or localhost).

When you change any file, bump `VERSION` in `sw.js` or devices keep the old copy.

## Where your data lives

Everything, photos included, is stored in the browser's IndexedDB **on that one device**. Nothing is uploaded.
Photos are shrunk to about 1000 px and re-encoded, which strips location and camera details.
Clearing site data, uninstalling the app or losing the phone loses it all.

## Back it up

Settings → *Export backup* saves one file. Keep a copy somewhere else (computer or cloud drive) about once a month.
*Import* can merge it with what is there or replace everything, and is also how you move to another device.
The file contains your photos, so treat it as private and don't commit it.

## Test

With Playwright installed globally and the app served on port 8781:

    NODE_PATH=$(npm root -g) node tests/smoke.cjs
