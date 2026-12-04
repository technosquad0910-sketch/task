# Legends of Eternity: Godot 4.3+ port

This folder is a native Godot 4 port of the browser game in `../web`. It is written in GDScript and uses the
**Mobile** renderer (the Web export falls back to `gl_compatibility`).

> **Status: honest disclaimer.** Every `.gd` file here has been **syntax-checked with `gdparse`
> (gdtoolkit 4)**. None of it has been **opened or run in Godot**, because no Godot binary was available
> when it was written. The following have not been verified yet:
> - type-checker warnings and errors
> - shader compilation
> - runtime behaviour and performance
> - the export preset keys
>
> Run the validation steps below before relying on it.

## Layout

| Path | What |
|---|---|
| `project.godot` | name, main scene, sensor-landscape, `canvas_items`/`expand` stretch, Mobile renderer, touch-from-mouse, ETC2/ASTC |
| `scenes/main.tscn` + `scripts/main.gd` | entry point: menu → match → result; fixed 1/30 s simulation step (max 6 steps/frame) |
| `scripts/core/` | 1:1 port of `web/src/core` (map, mulberry32 RNG, nav grid/A*, units, heroes, projectiles, game rules, 30 abilities + passives, AI). It does not depend on any rendering. |
| `scripts/render/world_view.gd` | splat-shader terrain, water, MultiMesh trees/rocks, primitive hero/minion/tower/monster models, animations, particles, health bars, camera |
| `scripts/ui/hud.gd`, `scripts/ui/menu.gd` | HUD (joystick, skill buttons, minimap, shop, scoreboard, pause, result) and the title / hero select |
| `scripts/input/player_controller.gd` | touch (joystick, drag-to-aim skills) + mouse/keyboard |
| `scripts/audio/audio_manager.gd` | sfx pool with distance attenuation, music crossfade |
| `tests/headless_sim.gd` | headless self-test (map determinism + a full 10-AI match) |
| `data/`, `assets/` | **copied** from the web project by `tools/sync_godot_assets.sh` |

## 1. Sync data and assets

The JSON data, OGG audio, textures and icons are copied from the web project. Run this from the repo root
whenever they change:

```sh
tools/sync_godot_assets.sh
```

## 2. Open and run

1. Install **Godot 4.3 or newer** (standard build; .NET is not needed).
2. Open Godot, choose **Import**, and select `godot/project.godot`. Let the first asset import finish.
3. Press **F5** (Run Project).

Or, from the command line:

```sh
godot --path godot --editor --quit     # first import (creates .godot/)
godot --path godot                     # run the game
```

### Controls

- **Touch** (mouse emulates touch):
  - left-thumb joystick to move
  - big button to attack
  - tap a skill to auto-cast, or drag it to aim (drag onto the X to cancel)
  - `+` buttons level skills
  - drag the minimap to look around
- **Keyboard and mouse**:
  - WASD or right-click to move
  - Space / J to attack
  - hold Q/E/R (or 1/2/3) to aim at the cursor, release to cast
  - Ctrl/Alt + Q/E/R to level a skill
  - F for the battle spell, B to recall
  - P for the shop, Tab for scores
  - Y toggles auto-pilot, Esc pauses

## 3. Headless self-test

The test checks:
- **Map determinism** against reference values from the JS build. These values were produced by `node`
  (`web/tests/sim.mjs` / the map builder):
  - mulberry32(1337) sequence
  - 800 obstacles, 106 rocks
  - nav grid 114², 3177 blocked cells
  - one A* path
- **A full match**: 10 AI heroes, up to 40 game-minutes, with progress every 2 game-minutes.

It exits `0` only if both checks pass and a winner is reached.

```sh
godot --headless --path godot --import          # Godot 4.3+: import once (or use --editor --quit)
godot --headless --path godot --script res://tests/headless_sim.gd -- --minutes=40 --difficulty=normal
echo "exit code: $?"
```

Look for the final line `SELFTEST map=PASS match=PASS`.
- The JS version finishes a match in about 13 game-minutes and about 10 s of wall time.
- GDScript is expected to be roughly 20–50× slower, so allow a few minutes.
- Optional arguments: `--minutes=N`, `--difficulty=easy|normal|hard`, `--seed=N` (seeds `randf()` for the AI).

To compare with the JS reference:

```sh
cd web && node tests/sim.mjs
```

## 4. Export an Android APK

`export_presets.cfg` already contains the presets.

**Android** preset:
- package `com.legendsofeternity.godot`
- arm64-v8a + armeabi-v7a
- landscape
- output `build/LegendsOfEternity.apk`

**Web** preset:
- output `build/web/index.html`

Steps:

1. **Export templates**: Editor → Manage Export Templates → Download and Install. This must match your Godot
   version exactly.
2. **JDK 17 and the Android SDK** (platform-tools, build-tools 34, platform 34). In Editor → Editor Settings →
   Export → Android, set:
   - *Java SDK Path*
   - *Android SDK Path*
3. **Debug keystore** (if you don't already have `~/.android/debug.keystore`):
   ```sh
   keytool -genkeypair -v -keystore ~/.android/debug.keystore -storepass android \
     -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 \
     -dname "CN=Android Debug,O=Android,C=US"
   ```
   Point Editor Settings → Export → Android → *Debug Keystore* at it:
   - user `androiddebugkey`
   - password `android`

   The preset's own keystore fields are deliberately empty, so the editor-wide debug keystore is used.
   For a release build, fill in the release keystore in the preset or in `.godot/export_credentials.cfg`.
   That file is git-ignored.
4. **Export**, either from the editor (Project → Export → Android → *Export Project*, debug) or from the CLI:
   ```sh
   cd godot
   mkdir -p build
   godot --headless --export-debug "Android" build/LegendsOfEternity.apk
   ```
5. Install it: `adb install -r build/LegendsOfEternity.apk`.

### Notes

- **Min/target SDK.** The brief asked for min SDK 24 and target SDK 34. Godot only accepts
  `gradle_build/min_sdk` / `target_sdk` overrides when **Use Gradle Build** is on. With the prebuilt template
  (gradle off, as configured here), Godot 4.3 uses its defaults (min 21, target 34), and the fields are left
  empty so export validation passes. To force min SDK 24:
  1. Project → Install Android Build Template.
  2. Enable *Use Gradle Build* in the preset.
  3. Set `min_sdk=24` and `target_sdk=34`.
- **Web export** needs the Web export templates. It uses the Compatibility renderer automatically
  (`rendering_method.web="gl_compatibility"`).
- Textures are imported with ETC2/ASTC (`textures/vram_compression/import_etc2_astc=true`), which mobile
  needs.

## Validation checklist (first time with a real Godot)

```sh
tools/sync_godot_assets.sh
for f in $(find godot -name '*.gd'); do gdparse "$f" || echo "FAIL $f"; done   # syntax (already passing)
godot --headless --path godot --import                                         # import + full script type check
godot --headless --path godot --script res://tests/headless_sim.gd -- --minutes=40
godot --path godot                                                             # play: menu, hero select, match
cd godot && godot --headless --export-debug "Android" build/LegendsOfEternity.apk
```

Watch the import step for `Parse Error` / `SCRIPT ERROR` lines. GDScript's static type checker is stricter
than `gdparse`, so fix anything it reports first.
