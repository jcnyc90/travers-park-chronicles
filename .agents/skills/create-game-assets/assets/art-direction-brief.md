# Art direction brief — Paseo Park Chronicles (Slice 1, Track A)

## Game frame

- Player fantasy: Play as **Jusselia** alongside **Spencer** (doodle puppy) in *Paseo Park Chronicles*, a grounded, satirical civic-law RPG set in Jackson Heights, Queens.
- Core verbs: Walk and explore 37th Ave (`77-02` to `79-28`), inspect civic landmarks and murals, enter interiors (`78-02` US Post Office lobby), toggle wardrobe (`Tab` / `F2`), and investigate neighborhood legal/civic cases.
- Engine and renderer: Godot `4.7.2` (`canvas_items` stretch mode, `keep` aspect, `Linear` world texture filter, `TEXTURE_FILTER_NEAREST` for pixel actors).
- Target platforms: macOS (Apple M4, 16 GB RAM primary target; `60.00` FPS target).
- Camera/view/facing: **Track A (`DJ-032`)** — `1280 × 720` HD True *EarthBound* 3/4 Side-Wall Oblique (flat horizontal front walls, full roofs, `45°` receding right side walls).
- Native viewport and common display scale: `1280 × 720` viewport; locked Mother 3 actors rendered at `2×` integer nearest-neighbor scale (`32/28 × 53` native sprite → `64 × 106` px displayed, `14.7%` of screen height).
- Typical asset size on screen: Hero `64 × 106` px (`36 × 54` px walk cell in a `5 × 4` `180 × 216` px atlas); human NPCs `46–56` px native (`22–30 × 20–28` px counter busts); doors `72–160` px (`1.30–1.65×` hero height); `3,840 × 720` exterior street block; `1,280 × 720` interior lobby.

## Visual system

- Shape language: *Grounded Queens + EarthBound / Mother 3 Quirky Edge* — chunky handheld pixel craft (`~3–4 px` art pixels, `~5 px` brick courses in `studio_data/eb_materials.json` / `~16 px` displayed courses) with crisp rectangular architectural volumes and `45°` right-side depth walls.
- Silhouette priorities: Instantly readable hero silhouettes (**V1** Lavender Nuptse with black yoke + Drenched Gray Beats Solo 4, glasses off, no backpack; **V3** `#2 Chili Red` sunflower dress + `#10 Sheer Lavender` glasses) and faithful 37th Ave landmarks (`77-02` P.S. 69Q, `78-02` US Post Office with post-2025 right-garden ADA ramp and `AUTO` left door, `79-02`–`79-28` Robert Morris Apartments).
- Value structure: Upper-left golden-hour warmth (`#ffdda4`, `#e8bd90`) contrasted against cool lavender-slate cast shadows (`#8c8091`, `#b3a0a0`) outdoors; bright institutional fluorescent contrast (`#e8e2d5` plaster, `#383e40` / `#e2dac6` checkerboard floor) inside the `78-02` Post Office lobby.
- Palette roles and exact swatches: Governed by `studio_data/master_palette.json` and `studio_data/eb_materials.json`:
  - Exterior daylight (`DJ-027`): ink `#392e40`, deep shadow `#614451`, stone lit `#e8bd90`, highlight `#ffdda4`, shade `#ac8790`, glass `#52637b`, cast shadow `#8c8091` / `#b3a0a0`, sidewalk `#e7c59d`, curb `#a39094`, asphalt `#777784`.
  - Material brick/foliage (`eb_materials.json`): primary ink `#352630`, soft ink `#4a373b`, brick front `#963c2c` / `#9b4030` / `#8f3a2b` (mortar `#522f2c`), brick side `#85382e` / `#7d342b` / `#8d3c31` (mortar `#74302a`), foliage `#27433d`–`#9fc148`.
  - Hero Jusselia (`locked` & `V1`): hair `#000000` / `#1c1c22`, skin `#f2a979` / `#ce865e`, Nuptse lavender `#7e64a6` / `#a88cd4` / `#ceb8f0` (yoke `#181920`–`#383c48`), Beats gray `#b6bec8` / `#d6dce3`, Chili Red dress `#c21807` / `#921006` / `#6c0c05`, sunflower `#fad026` / `#205c22`, glasses `#e0bad4` / `#e8b6bc`.
  - Mother 3 UI: panel `#241e2b`, border `#f2d194`, speaker `#fad173`, body `#faf2e0`.
- Materials and surface cues: Pixel-grid brick (`10 × 5` px brick, `1` px mortar), stone joints, speckled concrete sidewalk slabs (`96 × 48` px), clustered pixel foliage (never polygon blobs), low-noise cel shading, and legible street/storefront signage.
- Edge/line treatment: `1–2 px` warm plum/espresso outlines (`#352630` / `#392E40` / `#3B2D38`–`#4A373B`). **Zero pure `#000000` architectural outlines.**
- Lighting direction and contrast: Upper-left golden-hour sunlight with cool lavender-slate cast shadows on exterior plates; even civic fluorescent lighting indoors.
- Detail density and focal hierarchy: Highest contrast and pixel crispness on Jusselia, Spencer, interactive props, and doors; disciplined, low-noise masonry and pavement rhythm on background plates.
- Motion character: Snappy 4-direction Mother 3 walk cycle (`5` columns × `4` rows, `36 × 54` px frames) with zero sub-pixel shimmer.
- Explicit exclusions: Never target "cozy" or *Cozy Grove*; zero `.polygon()` calls in active builders; zero code-drawn Python buildings/scenes as final game art; zero raw/base `SDXL`; zero smooth AI-painted gradients or polygon foliage; zero pure `#000000` architectural lines.

## Technical contract

- Asset dimensions/aspect: Exterior block `3840 × 720` (`RGB`), interior lobby `1280 × 720` (`RGB`), portraits `64 × 64` (`RGBA`), walk atlas `180 × 216` (`RGBA`), building cutouts `192–384 × 112–118` (`RGBA`).
- Alpha/background: Binary alpha only (`binary_alpha_only: true` in `studio_data/world_metrics.json`) for sprites, portraits, and building cutouts; opaque `RGB` for full `720p` background plates.
- Grid/tile/frame size: `36 × 54` px walk frames (`5 × 4` atlas); `5 × 10` px brick grid (`1` px mortar); `96 × 48` px sidewalk slabs.
- Anchor/pivot/baseline: `bottom-center` for standing actors and building cutouts; `center` for `64 × 64` portraits; `top-left` for full-screen `720p` background plates. Sidewalk `y` band `492–634` (`576–657` in `eb_materials.json`), curb `634–656` (`658–671`).
- Filtering/mipmaps/compression: `nearest` (`TEXTURE_FILTER_NEAREST`) for `2×` pixel actors and cutouts; `linear` for `1280 × 720` Track A world plates; no mipmaps on pixel sprites.
- Color space: `sRGB` PNGs.
- Texture/poly/material budgets: 2D raster sprites and plates only; `60.00` mean FPS and `≤ 16.880 ms` p95 frame time on Apple M4 (`DG-02`).
- Naming and folders: `game/assets/portraits/`, `game/assets/buildings/`, `game/assets/slice1_path2/`, `game/assets/slice1_m3/`, `game/assets/sprites/`, `game/assets/tilesets/`.

## Visual target

- Approved seed/reference paths: `proofs/slice1/mother3_oblique_style_slice/street_source.png` (`1672 × 941`, Director Josh's #1 plate) and `data_reference/style_targets/street_ethos_target.png`.
- Required do/don't examples: Do anchor `1:1` to `street_source.png` + dated `data_reference/photos/` and pass `proofs/slice1/earthbound_3q_block/eb_material_parity_4x.png` (`4×` zoom), `scripts/art_lint.py`, and `unittest`; don't mix painterly plates, *Cozy Grove* shaders, or raw SDXL outputs.
- Native-scale gameplay capture: `game/Play_Paseo.command --bench-dg02` (`1280 × 720` Track A walk).
- Approval owner/date: Director Josh (`0 of 8` slices formally approved in `state/studio-state.json`; `DG-01` closed `2026-12-03`, `DG-02` measured `2026-12-06` and awaiting Director signoff).
