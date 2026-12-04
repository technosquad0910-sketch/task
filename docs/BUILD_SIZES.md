# Build sizes (measured)

Measured on 2026-12-04 with `du -sb`, `ls -l`, `gzip -c | wc -c` and `unzip -l` on the files in this repository. All figures are real file sizes, with no padding.

| Artifact | Size | Notes |
|---|---|---|
| `builds/LegendsOfEternity.apk` (v1.1.0) | **8.20 MB** (8,597,081 bytes) | 185 entries, 9.22 MB uncompressed. Signed v1/v2/v3. MP3 audio only, including 88 voice clips. |
| `web/dist/` (browser build) | **11.33 MB** | Includes MP3 and OGG audio. The APK and Docker builds drop the OGG copies. |
| └ JS bundle `bundle/index-*.js` | 815 KB (223 KB gzipped) | Game code, online client and three.js |
| `assets/` (source assets) | 10.51 MB | audio (SFX, music, 88 voice clips = 1.08 MB), textures, icons |
| `server/` (excluding node_modules) | 0.05 MB | ≈690 lines of JS; its only dependency is `ws` |
| `web/src/` | ≈7,000 lines of JS | core, render (including `render/heroes/` models), ui, net, audio, input |
| `godot/` | 6.5 MB | GDScript port plus synced data and assets (written before the online and voice features were added) |

The game is procedural: models, animation, terrain and VFX are built in code at runtime. That is why it is small. Content was not inflated to reach a size target.
