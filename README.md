# Legends of Eternity

An original 3D fantasy 5v5 MOBA. Three lanes, a jungle, turrets, minion waves, 10 heroes with their own abilities and ultimates, an item shop, gold, XP and levels, AI teammates and enemies, respawns, and victory and defeat.

The game ships in three forms that share one design (`data/*.json`) and one set of assets (`assets/`):

| Form | Location | Status |
|---|---|---|
| **Browser (HTML5/WebGL)** | `web/` → `web/dist/` | Fully playable. Tested headless in Chromium (desktop and touch-phone emulation). |
| **Android APK (native WebView shell)** | `android/webview-shell/` → `builds/LegendsOfEternity.apk` | Built and signed (v1/v2/v3) in this repository. **Not yet run on a physical device or emulator.** |
| **Godot 4 native project** | `godot/` | Complete GDScript port (≈7,200 lines: rules, AI, 3D view, HUD, touch input, audio, menus, Android/Web export presets). All 16 scripts pass a GDScript 4 syntax check (`gdparse`). **Not yet opened, run or exported in Godot.** See `godot/README_GODOT.md`. |

---

## 1. Play in the browser

```bash
cd web
npm install
npm run dev        # http://localhost:5173  (also reachable from a phone on the same Wi-Fi)
npm run build      # production build in web/dist/ (static files, open from any web server)
npm run preview    # serve the production build
```

`web/dist/` is a self-contained static site with relative paths. Upload it to any static host, such as GitHub Pages, Netlify or itch.io (HTML5 upload: zip the *contents* of `dist/`). It does not work from `file://` because browsers block ES modules there. Use any local server instead, for example `npx serve web/dist`.

### Controls
| Touch | Keyboard / mouse |
|---|---|
| Left thumb: virtual joystick | **WASD** / arrows to move, right-click to walk to a point |
| Big red button: attack the best nearby target | **Space** (hold) to attack, left-click an enemy to target it |
| Tap a skill: auto-aim. Drag a skill: aim manually. Drop it on ✕ to cancel | Hold **Q / E / R** (or 1/2/3) to aim at the cursor, release to cast |
| **+** above a skill: spend a skill point | **Ctrl+Q/E/R** to level a skill |
| Small buttons: battle spell (Flash / Heal) and Recall | **F** spell · **B** recall |
| Gold button: shop · green button: quick-buy the next recommended item | **P** shop · **Tab** scoreboard · **Esc** pause · **Y** auto-pilot |
| Drag on the minimap to look around | Same |

---

## 2. Android APK

### Pre-built
`builds/LegendsOfEternity.apk`: package `com.legendsofeternity.game`, version 1.0.0, minSdk 21 (Android 5.0), targetSdk 30. It is signed with a **debug** key (`android/debug.keystore`, password `android`), so it is for sideloading and testing, not the Play Store.

Install it with `adb install builds/LegendsOfEternity.apk`, or copy it to the phone and open it (allow "install unknown apps"). The game runs fully offline in landscape, immersive fullscreen. The Back button opens the pause menu.

### How it works
`MainActivity.java` hosts a hardware-accelerated `WebView` and serves the HTML5 build from the APK's `assets/www/` folder through a virtual `https://appassets.androidplatform.net/` origin. This lets ES modules, `fetch()` and WebAudio decoding work exactly as they do on the web. Gameplay code is identical to the browser version.

### Rebuild the APK (no Gradle, no Android Studio)
```bash
sudo apt-get install android-sdk android-sdk-platform-23 openjdk-17-jdk nodejs npm   # Debian/Ubuntu
(cd web && npm install)
bash tools/build_apk.sh            # web build → aapt → javac → dx → zipalign → apksigner
# output: builds/LegendsOfEternity.apk
```

For a **release** build, create your own keystore (`keytool -genkeypair -keystore release.jks -alias loe -keyalg RSA -keysize 2048 -validity 10000`), then run:
`KEYSTORE=release.jks KS_PASS=yourpass KS_ALIAS=loe APK_NAME=LegendsOfEternity-release.apk bash tools/build_apk.sh`.
Google Play needs an **AAB** with targetSdk 34 or higher. Build that from the Godot project (section 3) or wrap `web/dist` in Android Studio with a targetSdk 34 Gradle project. The Java class above can be reused unchanged.

### Android Studio alternative
1. Create a new "Empty Views Activity" project, package `com.legendsofeternity.game`, minSdk 21.
2. Replace `MainActivity.java` with `android/webview-shell/src/.../MainActivity.java` and merge `AndroidManifest.xml`.
3. Copy `web/dist/*` into `app/src/main/assets/www/`.
4. Build › Generate Signed Bundle/APK.

---

## 3. Godot 4 project (future fully native build)
See [`godot/README_GODOT.md`](godot/README_GODOT.md). In short: install Godot 4.3+ with export templates, the Android SDK and JDK 17, then run `bash tools/sync_godot_assets.sh` and open `godot/project.godot`. Next, run the headless rules test `godot --headless --path godot --script res://tests/headless_sim.gd`, then export with `godot --headless --path godot --export-debug "Android" ../builds/LegendsOfEternity-godot.apk`.

---

## 4. Architecture (built for porting)

```
data/            heroes.json · items.json · balance.json   ← single source of game design (shared by web + Godot)
assets/          audio (OGG + MP3) · textures (tileable PNG) · icons (ability/item/app)  ← all original, generated by tools/
web/src/core/    PURE GAMEPLAY (no DOM, no Three.js): map, nav-grid A*, units, combat, economy, abilities, AI
web/src/render/  Three.js view: terrain, models, animation, VFX, health bars, camera
web/src/ui/      HUD, shop, scoreboard, menus (DOM)
web/src/input/   touch joystick, drag-to-aim skills, keyboard/mouse → core commands
web/src/audio/   WebAudio manager listening to core events
godot/           GDScript port of web/src/core + native 3D view/HUD
android/         native WebView shell (Java)
tools/           asset generators (audio/textures/icons/launcher icon), APK build, Godot asset sync
```

* The **core** runs at a fixed 30 Hz step and talks to the outside only through events (`damage`, `death`, `vfx`, `cast`, `levelUp`, …). The renderer, audio and UI subscribe to those events. Because of this split, `web/tests/sim.mjs` can play whole AI-vs-AI matches in Node with no browser.
* The map is generated deterministically from a seed (`mulberry32`), so every platform builds the same battlefield.
* Abilities are a data + behaviour split: numbers live in `heroes.json`, and behaviour is assembled from primitives (damage, heal, shield, dash, skillshot, area, buff, stun/slow/root/knock-up) in `core/abilities.js`.

### Game content
* **Heroes (10):**
  * Kaelen the Dawnblade (Fighter)
  * Lyra the Starweaver (Mage)
  * Thorne the Ironwall (Tank)
  * Vex the Shadowstep (Assassin)
  * Seren the Windarrow (Marksman)
  * Mira the Bloomheart (Support)
  * Grak the Bloodfang (Fighter)
  * Nyx the Voidcaller (Mage)
  * Bram the Stormforge (Tank)
  * Ryn the Emberflint (Marksman)

  Each hero has a passive, 2 skills and an ultimate (levels 4/8/12), plus a battle spell (Flash or Heal).
* **Map:** three lanes, each with 3 turrets per side, a nexus crystal and a fountain. A river crosses the map diagonally. The jungle has 8 camps: Ember Sprite (burn buff), Frost Spirit (cooldown buff), Ash Wolves and Crystal Beetles. There are 2 epic monsters: the Ancient Golem (team gold) and the Eternal Wyrm (team buff plus empowered minions).
* **Rules:**
  * Minion waves every 30s, with a siege minion every 3rd wave. Super minions spawn after a base turret falls.
  * Turrets are invulnerable until the previous turret in their lane falls. The nexus is invulnerable until a base turret falls. Without your own minions nearby, turrets take only 40% damage. Turret damage ramps up on consecutive shots at the same hero.
  * Gold comes from last hits, a passive income, kill and assist bounties with streak bonuses, and turret and objective gold.
  * XP is shared among nearby allies. Respawn time grows with level and game time.
  * Recall takes 6s. The fountain heals allies and kills enemies.
  * Fog of war: you see enemies only within the vision of your units and turrets.
* **Shop:** 22 items in Attack, Magic, Defense and Boots categories, with a recommended build per role, a quick-buy button and sell-back at 60%.
* **AI:**
  * Lane assignment, wave-following farming and last-hitting.
  * Avoids turrets unless minions are tanking them. Weighs team power before engaging.
  * Picks focus targets, uses skills with lead prediction according to each ability's AI hint, and kites back when outmatched.
  * Junglers clear camps and gank. After 10:00 the team groups for the Wyrm and pushes the weakest lane.
  * Retreats and recalls when low, then shops along its role's build.
  * Three difficulties change reaction time, aim error and how often skills are used.

---

## 5. Tests

```bash
cd web
node tests/sim.mjs            # headless full AI-vs-AI match (core only), prints result + KDA table
npm run build
node tests/e2e.cjs  /tmp/shots   # Chromium: title → hero select → match → shop → scoreboard, console-error check
node tests/mobile.cjs /tmp/shots # Pixel-7 landscape emulation under the APK's virtual origin; joystick + skill tap
node tests/endgame.cjs /tmp/shots # fast-forwards to a victory/defeat screen
```

---

## 6. Feature status

**Done and tested:**
- [x] 5v5 match with AI teammates and enemies
- [x] Three lanes, jungle, river, bases and fountains
- [x] 9 turrets and a nexus per team, with protection rules
- [x] Minion waves with siege and super minions
- [x] 8 jungle camps and 2 epic monsters, with buffs
- [x] 10 heroes: 30 active abilities and 10 passives
- [x] Gold, XP, 15 levels and skill points
- [x] Item shop: 22 items, role builds, sell-back
- [x] Battle spells, recall, respawn
- [x] Kill and assist bounties, streaks, announcements, kill feed
- [x] Victory/defeat screen with stats and MVP
- [x] Fog of war
- [x] Touch controls (joystick, drag-aim, cancel zone) and keyboard/mouse
- [x] HUD: minimap with camera drag, scoreboard, pause/settings, auto-pilot
- [x] 3 graphics quality levels and a mobile-tuned renderer (instancing, merged meshes, ≈300 draw calls)
- [x] Original procedural audio (33 SFX + 2 music loops), textures and icons
- [x] Android APK build pipeline: built and signed

**Not done / limitations:**
- [ ] Online multiplayer. All other players are AI. The core is deterministic-step, so it is suitable for a future lockstep or authoritative server.
- [ ] The APK has **not** been run on a real device or emulator here, because the cloud environment has no emulator or Android device. Runtime behaviour on Android depends on the device's System WebView (Chrome 80+ recommended).
- [ ] The Godot project is fully written and syntax-checked with `gdparse`, but it could not be opened, run or exported here, because Godot binaries are not downloadable from this environment. Expect type-checker fixes on first open. See `godot/README_GODOT.md`.
- [ ] Hero models are procedural low-poly primitives with procedural animation, not hand-sculpted skinned meshes. There are no voice lines.
- [ ] No ranked mode, account system or persistent progression. Only settings and last pick are saved locally.

### Build sizes (measured)
| Artifact | Size |
|---|---|
| `web/dist/` (complete browser build, MP3+OGG) | 10.15 MB (JS bundle 726 KB, 193 KB gzipped) |
| `builds/LegendsOfEternity.apk` | 7.07 MB |

Full breakdown: [`docs/BUILD_SIZES.md`](docs/BUILD_SIZES.md).

---

## 7. Regenerating assets
```bash
python3 tools/gen_audio.py      # numpy synthesis → OGG
bash tools/ogg_to_mp3.sh         # MP3 copies for the web build
python3 tools/gen_textures.py   # tileable textures + particle sprites
python3 tools/gen_icons.py      # ability / spell icons
python3 tools/gen_launcher_icon.py android/build/res
```
All assets in this repository are original and generated by these scripts. No third-party art or audio is used.

Runtime dependency: [three.js](https://threejs.org) r187 (MIT), bundled into the build.
