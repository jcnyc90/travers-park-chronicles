# AGENTS.md — Travers Park Chronicles Operating Rules

> **Mandatory character & roadmap canon (D01–D14, M0–M6):** Read [STUDIO_AUDIT_DECISIONS.md](docs/STUDIO_AUDIT_DECISIONS.md#7-director-approved-character-foundation-decisions--december-20-2026) (§7–§9), [MASTER_ROADMAP.md](docs/studio-audit/2026-12-20/MASTER_ROADMAP.md), [CHARACTER_MOTION.md](docs/CHARACTER_MOTION.md#ten-character-qa-gates), [m3-se/README.md](docs/m3-se/README.md), and [ARCHITECTURE.md](ARCHITECTURE.md#character-animation-contract-d01d14). M1 masters and M2 styles (`C1 + S5`) are approved; M3 Southeast is isolated in `?review=corner&pilot=m3` awaiting Director visual sign-off. Stage candidate prep under `references/` only—never promote unapproved directions into default `web/` play.

**Read `GAME_DESIGN.md` AND `ARCHITECTURE.md` before writing any code or generating any assets.**  
Every coding agent (Gemini Desktop, OpenCode, local Qwen via LM Studio, or Google Colab) working in this repository MUST obey these rules.

## Start here before editing

Use the single permanent home `/Users/computer/Projects/travers-park-chronicles` on `main`. Check `git worktree list` and both staged and unstaged changes. The old milestone branch is retained for rollback. Only isolated engine experiments may use temporary worktrees. Merge and retire them immediately after QA.

1. Read [the five decisions](docs/STUDIO_AUDIT_DECISIONS.md), [the collaboration log](docs/DIRECTOR_COLLABORATION_LOG.md) and [the checkpoint](docs/MILESTONE_A_STATUS.md#resume-here). Keep the same instructions for Codex, Gemini, Claude and other editors. Use `export PATH="/opt/homebrew/bin:$PATH"` on this Mac.
2. Run `node pipeline/studio_lock.mjs status`. Red or unreadable means stay read-only. On green, run `node pipeline/studio_lock.mjs acquire AgentName` before making any changes. Only a successful acquisition authorizes edits. Keep its unique lease for this session. The ignored `.studio/ACTIVE_AGENT_LOCK.json` is shared across linked worktrees. Never replace another writer's file or assume a timeout means permission.
3. Anchor + Capture + Return. Explain the current step simply, capture new Director insights in §6 of the audit, answer the concern and resume. Retain approved decisions unless Josh changes them. Record progress, evidence and outstanding work in the log at handoff.
4. Rebuild with `node pipeline/build_release_manifest.mjs` after runtime or asset changes. Run `node tools/director/health.mjs` to run the complete seven-gate suite and refresh the local Desk. Check `node tests/studio_lock.mjs` after lock edits. Commit the tested work. Release your own lease with `node pipeline/studio_lock.mjs release <lease>` on every exit, including a blocked handoff. Check for green. If interrupted, verify the previous writer has stopped before arranging recovery with its owner.

---

## 1. Non-Negotiable Technical & Anti-Drift Rules
- **Single Source of Truth:** `GAME_DESIGN.md` defines story & Episode 1 scope; `ARCHITECTURE.md` defines all locked technical contracts. Do not contradict either file.
- **Locked Stack:** **Web (HTML5 / Canvas2D + JS)** hosted free on GitHub Pages, packaged as an **Offline iOS PWA** supporting **both Portrait and Landscape** on iPhone Safari + Mac keyboard. 100% free, open-source toolchain only (zero paid APIs, zero Blender, zero Godot).
- **World-Space First:** All physics, collision, A* pathfinding, Spencer AI, triggers, and saves MUST run in **World Space `(u, v, z)` meters** — NEVER in 2D screen pixels.
- **Depth16 Lock:** Use **V6.2 `uint16` Depth16 (`D = R * 256 + B`)** everywhere. Never use the retired 511px V2.0 depth encoding.
- **Zero Hand-Guessed Boxes:** Never hand-guess rough rectangular `depth16` or `navGrid` boxes over a 2D image. Either export mathematically from a 3D Three.js graybox (`IoU >= 0.99`) OR extract pixel-accurate silhouettes directly from the painted image and pass the full-room Ghost-Occlusion QA sweep.
- **Vertical Scale Lock:** Lock `30.0°` orthographic projection exported in each zone's `zone_meta.json` as the single math contract. Use one explicit unit per zone/test (report scene pixels and world meters directly; legacy `32.0 ortho-px/m` baselines apply only to legacy rooms, not newer `96×48` corner/street scenes).
- **Hand-Inked Smooth Rendering Lock:** Hand-inked storybook art (Jusselia C1 + Spencer S5 per M2) MUST use smooth anti-aliased rendering (`imageSmoothingEnabled = true`, high quality) across desktop and phone scaling. Do NOT force `image-rendering: pixelated` or nearest-neighbor blitting on storybook characters.
- **Walk / Run / Fast-Travel Rule:** Keep normal movement speed distinct from running/jogging. Any `3×` speed toggle is an optional fast-travel convenience button, NOT a realistic gait target.
- **Engine vs. Content Wall:** `web/src/engine/` MUST remain 100% generic and reusable. NEVER hardcode zone names, dialogue text, clues, or story flags inside `web/src/engine/`. All content belongs in `web/data/*.json`.
- **Episode 1 Clock Scope:** Use story-triggered lighting/time phases (`sunny_morning` → `under_7_train` → `moody_grey` → `dim_interior`) for Episode 1 while preserving schedule-ready JSON schemas for Episode 2+.
- **Strict Phase Gate:** Run the plain-map engine checks first, then run the same checks and the seven scene gates on existing zones. Obtain Director visual approval before advancing content. Zones 1 and 2 must pass this sequence before further art work or Zone 3. For later zones, retain the engine checks and regressions across all prior zones. See `ARCHITECTURE.md` §11.
- **Exterior Proof & Neutral World Data Vault:** Follow [exterior world build instructions](ARCHITECTURE.md#exterior-world-build-instructions), the read-only **`Jackson_Heights_World_Data_Vault`** (Google Drive `10Mx05yVeLkHMBCUCwOJRs_VUdmOa9lcC` / local `/Users/computer/Library/CloudStorage/GoogleDrive-jcnyc90@gmail.com/My Drive/Jackson_Heights_World_Data_Vault/`, governed by `WORLD_DATA_POLICY.md` 3-Step Photo-First Digital Twin Gate + 6 Zone 1 NYC Open Data layers including field-verified Citi Bike `6365.10` on the 79th St east flank of `78-02` Post Office — strictly read-only, zero game code inside), and the Director's read-only outdoor pixel-art targets in `/Users/computer/Desktop/Inspo/` (`03_target_style_2_pixel_art_sidewalk.JPG`, `04_target_style_2_pixel_art_intersection.JPG`). Apply [exterior blockout approval checks](docs/DIGITAL_TWIN_AND_OPENING_ROUTE_2026-12-13.md#exterior-blockout-approval).

---

## 2. Active Skills (`.agents/skills/`)
Always check and follow the relevant `SKILL.md` before building scenes, characters, or layers:
- `nb3-pixel-scene-craft` — 3D orthographic graybox → `2:1` isometric painted pixel scene (`uint16` Depth16, cool-grey ground albedo `R - B <= 18`, Route A empty tree pits).
- `pixel-water-and-25d-layers` — Stepped `7 FPS` pixel water and layered canopies (**use Web Canvas2D, the §1 soft fade and V6.2 Depth16 per `ARCHITECTURE.md`**).
- **Archived / Do Not Use for Characters:** `nb3-pixel-character-craft` has been moved to `.agents/skills_archived_pixel_character/nb3-pixel-character-craft` (enforces 2.7-head chibi pixel art, no mouths, 1px black pixel outlines, and blind auto-mirroring — directly contradicts `docs/VISUAL_GLUE.md` and approved M2 storybook characters). Use `docs/VISUAL_GLUE.md`, M1 masters, and the approved M2 showroom (`C1 + S5`) instead.
*(Legacy Godot 4.7 skills have been archived in `.agents/skills_archived_godot/` — do not use them.)*

---

## 3. Folder Map
- `GAME_DESIGN.md` — Locked design doc & phased roadmap.
- `ARCHITECTURE.md` — Locked coordinate math, physics, Depth16, JSON schemas, PWA, and QA contracts.
- `docs/` — Queens geography briefs, storefront rosters, NYC public data guide, and `docs/studio-audit/2026-12-20/` (archived Dec 20 cross-AI audit & `MASTER_ROADMAP.md`).
  - `docs/dossiers/blocks/` — **397 verified Block & Building Dossiers** (`.md` + `.json` + `INDEX.md`) covering the entire `69th–94th St` final world (exact roof heights, floor counts, year built, zoning, storefronts, trees, hydrants, sewer catch basins, parking signs, and `63 RCNY Chapter 8` Historic District flags). **Rule:** Always read the relevant block dossier(s) before building any exterior zone—never guess real-world measurements.
- `data/digital_twin/` & `data/gis/` — Read-only real Jackson Heights street, building, tree, and storefront data.
- `data/full_world_nyc/` — Local-only (gitignored) **48,859 official NYC Open Data records** across 12 layers (`json/` + `csv/` + `manifest.json` + `civic_offices.json`) covering `69th–94th St`, `Astoria Blvd–Roosevelt Ave`.
- `references/` — Real Queens photos, Jusselia/Spencer character references, and `style_lock/` swatches.
- `pipeline/` — Offline graybox exporters, asset bakers, QA utilities, `fetch_full_world_nyc_data.py` (refreshes `data/full_world_nyc/`), and `build_block_dossiers.py` (regenerates `docs/dossiers/blocks/`).
- `web/` — GitHub Pages deploy root (`index.html`, `manifest.json`, `sw.js`, `assets/`, `data/`, `src/`).
- `tests/` — Automated Node + Playwright headless QA suite.

---

## 4. Mandatory Pre-Handoff Verification, Git Discipline & Review Format
- **Git Rollback Rule:** Always commit a clean snapshot before starting a new phase or zone, and NEVER force-push. Every agent working in the repo must leave `git status` clean once a milestone passes QA.
- **Local Toolchain:** Prepend `/opt/homebrew/bin` to `PATH` when invoking `node` / QA runners in non-login shells.
- **7-Gate QA Requirement (Technical Safety Only):** **Never hand a build to the Game Director until ALL 7 automated QA gates in `ARCHITECTURE.md` §11 pass** (schema integrity, spawn validity, floor/stair graph reachability, fixed-timestep 8-dir wall-sliding & elevation stress test, Spencer anti-snag test, Depth16 visual occlusion check, save/reload roundtrip + 0 console errors + 0 HUD overlaps in desktop, iPhone portrait, and iPhone landscape). **Important:** `7/7 PASS` proves technical stability only — it NEVER establishes acceptable movement feel, visual spacing, or animation quality. Visual review of normal-speed + slow-motion gameplay clips is always required.

Every review handoff to the Game Director MUST lead with:
1. **Goal / Objective:** One plain-English sentence stating what this milestone proves.
2. **Automated QA Status:** `7/7 PASS` + real rendered verification screenshots (desktop & iPhone).
3. **Pass / Fail Review Checklist:** 3–5 concrete things to test and look for.
4. **What to Ignore:** Explicit list of temporary placeholders (e.g., graybox colors) so the Director knows exactly what is being approved.

### Ending Every Chat & Milestone Push Prompts
- **Every chat ends with 3 choices:** (1) your recommended next step, (2) another parallel or acceptable task/step to continue, and (3) a blank option for the Director to write their own response.
- **For decision-only chats** (not necessarily a task or project): (1) your recommendation with pros & cons, (2) a second alternative with pros & cons, and (3) a blank option for the Director to write their own response.
- **Whenever a milestone is completed:** Always prompt to push the approved work to GitHub.

## Character coordination and evidence discipline

Record actual agent identity separately from Git author, starting revision, scope, changed files, evidence and unresolved issues. Verify previous claims independently. Distinguish proposed, prototype, implemented, technically verified, visually verified, device verified, Director approved and production ready. No implied approval from commits, silence or automated checks. Record explicit Director approval with exact build and scope. QA must match the actual pilot, source and assets; stale evidence is not a pass. Disclose substitutions and placeholders; investigate recurring symptoms at root cause before another patch. Reuse existing systems, resolve conflicting instructions, preserve approved decisions and historical assets. On interruption record unfinished work and release only your own lease. Do not expand directions before southeast approval or advance unrelated content past existing phase gates. Apply these rules to every agent including Codex, Antigravity, Claude and ChatGPT.

Follow `M0–M6` milestone gates (`docs/STUDIO_AUDIT_DECISIONS.md` §9): co-develop Jusselia and Spencer together, let the Director own major creative milestones while agents handle small technical details (ChatGPT planning/audit, Codex engineering/QA, Gemini/Antigravity visual/art/world craft), and treat `<= 2 px` contact drift / `<= 12` scene-px hold as active diagnostics (`1 px`, `3%` limb, `2%` scale remain calibration candidates alongside `1×` + `0.25×` visual review).
