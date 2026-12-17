# French Coach 🇫🇷 - For my Christine

Learn French by **speaking out loud**. The app listens, marks every word you say, corrects your pronunciation,
explains the logic of each sentence word by word, and adapts to your level (A1 → A2) using spaced repetition.

**Try it:** https://ryavo.github.io/french-coach/

## Install (works on phones, tablets and desktop)
- **Android / Windows / Linux / Mac (Chrome or Edge):** open the link, click the install icon in the address bar (or the in-app *Install* button).
- **iPhone / iPad:** open in Safari → Share → *Add to Home Screen*. (Voice recognition on iOS works in Safari, not in the home-screen icon; typing and listening still work there.)
- **Mac Safari:** File → *Add to Dock*.

## Features
- Practice by topic: Greetings, Numbers & Time, Family, Food, Travel, Shopping, Health and Weather.
- Bible (KJV English + Martin 1744 French, public domain): read any chapter, search words or verses in either language.
- Translator: English ⇄ French, type or speak, with instant results (uses the free MyMemory service for text beyond the app's own phrases).

## Desktop apps (Windows, macOS, Linux) - fully offline
Download from the [Releases page](https://github.com/ryavo/french-coach/releases):
- **Windows:** `FrenchCoach-Windows-x64.zip` - extract anywhere (e.g. D:\), run `French Coach.exe`. Portable: progress is saved in a `data` folder next to the app, nothing is installed on C:.
- **macOS:** `FrenchCoach-macOS-AppleSilicon.zip` (M1/M2/M3/M4) or `FrenchCoach-macOS-Intel.zip` - see *HOW TO OPEN ON MAC.txt* inside (the app is not Apple-signed).
- **Linux:** `FrenchCoach-Linux-x64.tar.gz` - extract, run `./French-Coach.sh`; `./install-menu-shortcut.sh` adds it to your menu.

The desktop apps contain everything (lessons, phrasebook, both Bibles) and need no internet. Voice *recognition* is not available
in the desktop apps (it relies on the browser's online speech service): for speaking practice use the website in Chrome, Edge or Safari.

**Phones and tablets:** open the website and install it (Android: *Install app*; iPhone/iPad: Share → *Add to Home Screen*).
After the first visit everything is stored on the device and works offline (Settings shows "Ready offline").

Build the desktop apps yourself: download the Electron v33.4.11 zips into a folder, then `python desktop/build_desktop.py <that folder>`.

## Notes
- Speech recognition uses your browser's built-in service (Chrome, Edge, Safari). Firefox has no speech recognition: you can still listen and type.
- Everything is stored on your device only. No account, no tracking. Location is shared only if the user turns it on (see below).

## Location sharing (opt-in)
Settings > "Share my location" lets a user, after an explicit consent step, share where their device is with the people they choose, through a private link. A green banner shows on every screen while sharing is on; "Stop" ends it and kills the link. Positions are encrypted on the device (AES-GCM); the key exists only in the link after `#`, so the server stores only scrambled data. Sharing runs while the app is open (browsers do not allow background tracking).

To switch it on, create a free project at supabase.com, run `supabase-setup.sql` in its SQL Editor, then put the project URL and the anon/publishable key into `SUPABASE_URL` / `SUPABASE_KEY` at the top of `locate.js`.
- Offline: lessons and spoken French (device voice) work offline; speech recognition in Chrome usually needs internet.

## Run locally
`python -m http.server 8080` in this folder, then open http://localhost:8080 (microphone requires HTTPS or localhost).
