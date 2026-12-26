<h1 align="center">👥 Liko-FCM — Friends & ChatRoom Manager</h1>
<h3 align="center">Friends and room management</h3>

<p align="center"><a href="README.md">繁體中文</a> ｜ <b>English</b></p>

<div align="center">

![Version](https://img.shields.io/badge/version-1.6.9-purple.svg)
![License: MIT](https://img.shields.io/badge/License-MIT-purple.svg)
![BondageClub](https://img.shields.io/badge/BondageClub-Compatible-pink.svg)
![Languages](https://img.shields.io/badge/i18n-11%20languages-blue.svg)

</div>

A Bondage Club UserScript for managing friends and rooms, saving profiles and avatars, exploring relationship graphs, and chatting through the bundled **FCM CHAT** (BEEP / whisper conversations).

---

## ✨ Features

### 🎛 Main Panel
Open it from the FCM icon in the chat room, main hall or profile screen. Tabs can be reordered and hidden in Settings.

| Tab | Description |
|---|---|
| **Relations** | Friends, owner, lovers, submissives, whitelist, blacklist and ghost list, with online status, zone and current room (click to travel). Sort by pin, relation, ID, name, date added or last seen; switch between nicknames and BC names. |
| **Room Mgmt** | Members, admins, whitelist and banlist; promote/demote, whitelist, ban, kick. Admins can **reorder players by drag or click** (swap / insert) and share the room to chat. |
| **Search Rooms** | Search and join public rooms, filter by zone, keep favorites. |
| **People** | Search characters you have encountered (name or ID), add friends, manage lists, share profiles. Also `/profiles <name or ID>`. |
| **Relations Graph** | Draws a graph from saved profiles: search people, set depth (1–100), line style and color; warns before drawing very large graphs. |
| **Settings** | Main, communication and chat settings. |
| **Help** | FAQ and tips. |

One-click actions: view profile, BEEP, message, add/remove friend (the other party can be notified when in the same room), list management, and **Summon** (a BEEP carrying your room info; the recipient needs a matching BC summon rule).

### 📋 Profiles & Avatars
- **Four save modes**: Off / Name only / Avatar only / Full profile (default: Off).
- Full mode **shares** WCE's `bce-past-profiles` database. Settings only shows a tag when WCE/LCE saving is detected and **never switches the mode automatically**; if WCE already saves profiles, keep FCM on Off to avoid duplicate writes.
- Avatar snapshots live in a separate `fcm-snapshot` database. Batch-load friend avatars, clear the cache or update your own; the source can be URL / game / none, square or round.
- Profile export/import as JSON (WCE compatible; the newer `seen` wins).
- The profile screen shows "last seen". With **Profile relation quick search** enabled, owner and lover rows get a search entry into People (compatible with the [AFC](https://github.com/awdrrawd/BC-AFC) extended lovers panel).

### 💬 FCM CHAT
Master switch in Settings, **off by default**.

- **Conversations**: BEEPs and whispers in one thread (merging can be turned off); recent, pinned, by relation and custom groups; right-click a person to chat, pin, group or go to their room; per-contact drafts; plain text to offline contacts is queued and sent when they return.
- **Message tools**: reply, copy, forward to a contact or the room, translate (requires the Liko MAT addon); multi-select export to HTML/JSON, or delete local history (only on your side).
- **Profile sharing**: share a saved full profile with `@ID` in private messages; the receiver stores it and keeps only newer data.
- **Status and auto reply**: online / away / busy, with auto reply messages for away and busy.
- **Notifications**: floating balloons (six positions, draggable, snapping, optional per-contact balloons), animation and sound (custom sound upload).
- **Appearance**: seven theme presets plus custom colors, fonts and sizes, square or round avatars; chat can follow the FCM theme or use its own.
- **Images**: images in chat messages load only from trusted origins; upload and video playback come from optional Liko addons.
- **BCX**: BCX private message and whisper restrictions are respected by default; a bypass option is off by default.

### 🗣 Chat Room Enhancements
- A purple glow on the input while in whisper/BEEP mode, optionally with the target's avatar.
- **OOC protection**: blocks Ctrl+Enter in whisper mode.
- **Ghost hiding**: characters on your ghost list are not drawn (only on your screen).

### 📜 Sharing
Profile sharing in the room uses PROFILESHARE, interoperable with LCE and the standalone Liko-WPS. Receive priority: FCM > LCE > standalone WPS.

### 🌐 Languages
Traditional Chinese, Simplified Chinese, English, German, French, Russian, Ukrainian, Spanish, Japanese, Korean and Vietnamese. Follows the game language by default.

**Help translate**: edit translations in the **[FCM Translation Studio](https://awdrrawd.github.io/BC-FCM/Translation/)**, export `<language code>.json`, then open an [issue](https://github.com/awdrrawd/BC-FCM/issues) or a PR replacing the file in `Translation/`.

---

## 📦 Installation

| Method | Steps |
|---|---|
| **Liko PCM** (recommended) | Enable FCM in the [Liko PCM](https://awdrrawd.github.io/liko-Plugin-Repository/) list |
| **FUSAM** (recommended) | Install [FUSAM](https://sidiousious.gitlab.io/bc-addon-loader/) → log in to BC → **ADD-ON** at the top of Settings → **Liko-FCM** → pick a branch → **Save** → reload |
| **Tampermonkey / Violentmonkey** | Install **[loader.user.js](https://awdrrawd.github.io/BC-FCM/loader.user.js)**; it loads the latest build from GitHub Pages |
| **Browser console** | F12 → Console, paste the code below |
| **Bookmarklet** | Use the bookmarklet below |

```javascript
import(`https://awdrrawd.github.io/BC-FCM/assets/main.js?v=${Date.now()}`);
```

**Bookmarklet**: Create a bookmark and paste the whole line below into its URL field. Click it once BC is open (click again after a reload).

```javascript
javascript:(function(){import('https://awdrrawd.github.io/BC-FCM/assets/main.js?v='+Date.now());})();
```

Dependency: [bcModSdk](https://github.com/Jomshir98/bondage-club-mod-sdk) 1.2, using the copy Bondage Club ships (`Scripts/lib/bcmodsdk.min.js`). Optional integrations: WCE, LCE, AFC, Liko MAT, BCX. See [integrations](docs/integrations.md) (Chinese).

---

## 📚 Documentation

See **[docs/](docs/README.md)** (Chinese) and the interactive [architecture map](docs/fcm-architecture.html).

---

## 🛠️ Local Development and Testing

Sources are ES modules in `src/`, bundled by Vite into `dist/assets/main.js` (entry) and `app.js`. Pushing to `main` validates and deploys to GitHub Pages.

### 1. Setup
**Node.js 24** is recommended (same as CI). Unit tests use `module.registerHooks`, so 22.15 is the minimum.

```bash
npm ci                            # install from package-lock.json
npx playwright install chromium   # once, only for browser tests
npm run hooks:install             # optional: pre-commit / pre-push checks
```

### 2. Test in game
1. Install `loader.local.user.js` in Tampermonkey/Violentmonkey and **disable the production loader** (only whichever loads first takes effect).
2. Run `npm run dev` (on Windows, `run_dev.bat`): rebuilds on change and serves `http://localhost:5176`.
3. Reload BC. After editing, wait for the rebuild and reload again.

### 3. Automated checks

| Command | What it runs |
|---|---|
| `npm run check:quick` | project validation + lint (pre-commit) |
| `npm run check` | project validation + lint + unit tests + build |
| `npm run test` | unit tests only |
| `npm run test:browser` | Playwright regression |
| `npm run check:all` | `check` + `test:browser` (pre-push) |
| `npm run test:perf` | large graph timing (machine dependent, not part of the checks above) |
| `npm run check:i18n` | vendored i18n engine matches its sync record |
| `npm run check:bc -- --bc-dir <BC source>` | hooked BC functions changed? |

To use an installed Chrome or Edge instead of downloading Chromium, set `FCM_TEST_CHANNEL=chrome` (or `msedge`); for the push hook, `git config fcm.testChannel chrome`.

---

## 📄 License

MIT License © Likolisu. Please keep the copyright notice or link back when reusing the code.

🐾 Made with 🐾 by **Likolisu**
