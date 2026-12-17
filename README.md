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

## Notes
- Speech recognition uses your browser's built-in service (Chrome, Edge, Safari). Firefox has no speech recognition: you can still listen and type.
- Everything is stored on your device only. No account, no tracking.
- Offline: lessons and spoken French (device voice) work offline; speech recognition in Chrome usually needs internet.

## Run locally
`python -m http.server 8080` in this folder, then open http://localhost:8080 (microphone requires HTTPS or localhost).
