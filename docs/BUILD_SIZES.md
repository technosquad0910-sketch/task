# Build sizes (measured)

Measured on 2026-12-04 with `du -sb` and `unzip -l` on the files in this repository. All figures are real file sizes, with no padding.

| Artifact | Size | Notes |
|---|---|---|
| `builds/LegendsOfEternity.apk` | **7.07 MB** (7,409,380 bytes) | 97 entries, 7.96 MB uncompressed. Signed v1/v2/v3. OGG duplicates are excluded (MP3 only). |
| `web/dist/` (browser build) | **10.15 MB** | Includes both MP3 and OGG audio. Without OGG it is 7.83 MB. |
| └ JS bundle `bundle/index-*.js` | 726 KB (193 KB gzipped) | Game code plus three.js |
| └ CSS | 22 KB | |
| `assets/` (source assets) | 9.44 MB | audio 6.18 MB (35 OGG + 35 MP3), textures 2.74 MB (12 PNG), icons 0.97 MB |
| `data/` | 31 KB | heroes / items / balance JSON |
| `web/src/` | 0.25 MB | ≈5,060 lines of JS |
| `godot/` | 6.7 MB | GDScript sources plus synced data and assets |

The game is procedural: models, animation, terrain and VFX are built in code at runtime. That is why it is small. Content was not inflated to reach a size target.
