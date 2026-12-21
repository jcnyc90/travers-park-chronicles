# Travers Park Chronicles | Studio handoff

**Checkpoint 1.15 • 21 December 2026 • M1 art approved • M2 locomotion styles approved (Jusselia C1 + Spencer S5) • Ready for M3 clean Southeast sprite production in ChatGPT / Codex**

## Next authorized step (M3 — ChatGPT / Codex)

The Director rejected the external `SE 01` / `SE 02` procedural vector-limb + pasted-head prototypes (*“they still walk robotic”*) and pivoted away from stiff biomechanical tubes to stylized, hand-inked full-body animation. After reviewing interactive external showcases built in Gemini Antigravity ([M2-C1-S5-Approved-Showroom.html](M2-C1-S5-Approved-Showroom.html)), the Director explicitly approved and locked both **M2 locomotion style directions**:

1. **Jusselia — `C1 · Storybook “On Twos”`** *(Witchbrook / Eastward feel)*
   - Full-body hand-inked storybook frames matching the approved M1 masters (zero procedural vector limbs, zero pasted rigid cutout heads).
   - Stepped cleanly at **`~8.5 FPS` walk** (`Left-Contact → Left-Pass → Right-Contact → Right-Pass`) and **`12 FPS` 3× sprint** (`~10–12°` forward lean, `~7 px` airborne arc) over smooth `60 FPS` world-space travel.
   - Fixed `D05` anatomical sole/pelvis grounding (no lowest-pixel `groundFrame()` auto-shift; crown drops `~3–4%` on wide contact poses and rises naturally on single-support passing).
   - Preserves `CUNY` strictly on her anatomical right outer pant leg and `ESA` on her anatomical left leg.

2. **Spencer — `S5 · Disney / Ghibli Feature-Film Fluid Stride`** *(Lady & the Tramp / 101 Dalmatians feel)*
   - Full-body hand-inked storybook frames matching the approved M1 masters (zero 4-leg procedural spider-IK tubes).
   - **`12 FPS` 6-pose hand-drawn walk loop** (`reach → front-catch chest dip → coiled mid-stride gather → opposite extension → front-catch chest dip → weight transfer`) with visible S-curve spine wave (`+2.5°` chest dip absorbing weight as tail plume curves high, `-2°` rise on reach, `~3 px` coiled gather suspension with legs tucked under belly and floppy ears floating outward).
   - **`13 FPS` 4-phase rotary gallop on 3× sprint** (`coiled gather → full airborne puppy stretch bound → reach → cushioned front-catch dip`), at `0.62 m` neutral crown scale (`37.6%` of Jusselia's `1.65 m`).

**Important prototype art disclosure (do NOT ship raw feel-test images into `web/`):**
- The feel-test frames inside [M2-C1-S5-Approved-Showroom.html](M2-C1-S5-Approved-Showroom.html) and [jusselia_c1_poses_audit.png](jusselia_c1_poses_audit.png) were generated strictly to select movement feel and timing. Jusselia's temporary `sprint_R` / `sprint_L` poses show minor leg-text drift (`CDNY` / `WSA`) and a repeated arm swing on `sprint_L`.
- [spencer_s5_poses_audit.png](spencer_s5_poses_audit.png) captures the approved `S5` key poses cleanly, though production `M3` sprites should be authored cleanly as full Southeast strips from the approved M1 masters (`references/characters/m1-2026-12-20/M1-character-references.pdf` and local cache `.studio/m1-unpacked-pngs/`).

**M3 scope for ChatGPT / Codex:**
- Author clean production-grade **Southeast-only** `C1` Jusselia and `S5` Spencer hand-inked strips (idle, walk, 3× jog/gallop, start/stop settle) matching the approved M1 masters and `M2` style contract.
- Implement `D05` anatomical grounding registration without breaking legacy sheets.
- Verify Southeast `C1–C10` + `1×` / `0.25×` fixed-pavement drift and obtain explicit Director motion approval **before** expanding to the other seven compass directions (`M4`).
- The live `web/` game runtime remains untouched at this checkpoint; `studio_lock` was released back to `green`.

---

## Start a fresh chat

Use this paragraph with the latest copy of this handoff and the master plan.

> Resume Travers Park Chronicles at the next authorized step (M3) in this handoff. Check the project on my Mac first (`git status`, `git log`, `node pipeline/studio_lock.mjs status`), read `references/characters/m2-2026-12-21/TPC-Studio-Handoff-v1.15.md` and `docs/DIRECTOR_COLLABORATION_LOG.md`, and keep all prior approved decisions (`01`–`07b`, `D01`–`D14`, `09a` Jusselia `C1`, `09b` Spencer `S5`) in scope. Acquire the writer lock only when authorized to edit. No one should ask the Director to run Terminal commands.

If the Mac is offline, continue the design conversation from the supplied plan. Describe evidence as archived and mark live status unchecked.

## Resume point

The prior studio investigation and one independent review are complete. The two archived review prompts are historical instructions, not two additional reviews. The Director asked to reconcile the investigations, guide decisions and prepare continuity. ChatGPT prepared the external plan and prior `v1.14` record. Gemini Antigravity ran the `M2` stylized movement showcase and prepared this `v1.15` handoff checkpoint.

**01 complete · Jusselia’s facial reference.** The Director confirmed that the upper-left illustration master on page 1 of Jusselia - Sharpness Review.pdf looks like the Jusselia they envisioned. The approved likeness is the face in Art/Jusselia - Master.png in the external proof pack. Use that face as the reference when reviewing any later simplification. The gameplay study on the right changes her eyes, smile and complexion. It remains an experiment. See 06 and 07 for the later pose, size and visual reference decisions. This decision supersedes the pending likeness question in checkpoint 1.1 and the earlier proof pack notes.

**02 complete · Spencer’s visual direction.** The Director approved the original game’s expressive dark eyes, rounded muzzle, floppy ears, warm apricot curls, purple collar and curled tail with the softer shading of the Path A study. Keep the friendly, curious expression. Give the curls distinct shapes and preserve natural canine anatomy. Aim for the clarity of Jusselia’s approved portrait. See Spencer - Source Pixel Comparison.png or page 3 of the Master Plan for the two historical sprites. This initial approval covered design direction. See 07a and 07b for the subsequent size and reference decisions.

**03 complete · Personality and movement.** The Director chose B for the opening walk. Jusselia moves with a confident, purposeful stride and observes her surroundings. Her curls and backpack respond subtly to each step. Spencer keeps pace, looks up at her occasionally and explores the sidewalk with his nose during pauses. His ears bounce naturally at a trot. Their signature exchange is a glance down from Jusselia and a small wag from Spencer. Both become more alert beneath the elevated train as the mood shifts. This is performance direction only. Animation timing, finished clips and implementation remain open.

**04 complete · 3× travel.** The Director approved Option A, accelerated travel. Preserve the existing 3× travel speed and immediate steering and release. Jusselia jogs with control while Spencer keeps a brisk, energetic trot. Ease their poses into and out of the faster pace without delaying player input. Keep shoes and paws planted during support. Hair, clothing, ears and tail should follow the motion naturally. Check for sliding, frantic steps and excessive bounce. An athletic sprint for a future chase remains an unapproved idea.

The prior audit found that the pair covers three times the distance while the jog cycle advances about 1.36 times as fast at matched input. The creative choice sets the target. A later authorized trial must still demonstrate convincing contact, turns, stops and transitions at 3×. This decision grants no implementation authority.

**05a complete · Minimum target device.** The Director selected iPhone 14 as the minimum supported model. Use the standard iPhone 14 as the baseline for the character size review and future on-device tests. This supersedes the earlier iPhone 12 recommendation. Device ownership and access are unknown. Performance on a physical iPhone 14 remains unverified.

**05b selected · Default portrait camera.** The Director chose B, Balanced, for the default gameplay view in portrait. Use B - Balanced.png as the framing reference. The 1.45× value is relative to study A. The engine settings, optional zoom levels, landscape framing and final world scale remain open. Verify actual size with controls on a physical iPhone 14 before sign-off.

**06 · Page 1 approved.** The Director approved Jusselia’s and Spencer’s poses and overall body proportions on page 1 of Travers Park Chronicles - Character and Camera Study.pdf. Preserve these in any later cleanup. Page 2’s control layout and environmental scale remain open. The prior choice of camera B stands. No changes were made to the Mac project. No animation, new gameplay tests, device verification or implementation was authorized or performed. This draft alone does not complete the design milestone.

**Page 1 · Pose study.** The prior standing illustrations anchor two additional AI-generated poses per character. Teal contact marks identify intended support. Both arms and legs, the curl outline and Spencer’s muzzle should be checked for consistency in future work. The poses demonstrate the idea of weight transfer. Foot slip, paw order and continuous balance remain untested.

**07 · Reference sheets delivered for review.** The Director requested all three external refinements and definitive character sheets. See Travers Park Chronicles - Definitive Character References.pdf and Travers Park Chronicles - Reference Art.zip. Pages 1–4 define likeness, turnarounds, acting, color and anatomy. Page 5 covers eight directions, pages 6–7 cover scale and page 8 checks silhouettes. Preserve the approved poses and body proportions. The Director has selected the recalibrated sizes. The Director subsequently approved the revised character drawings under 07b.

**Refinements.** Match Jusselia’s crown, short temple curl and nape cluster across both walk drawings. Keep Spencer’s nose high on his rounded muzzle as he lowers his head. Use the standing illustrations for likeness. These AI-assisted drawings and projected arrows are static guides. They have no layered rigs, exact camera renders or tested motion.

**Scale correction.** The earlier 2.05 m door was an assumption. The Mac’s docs/VISUAL_GLUE.md and references/style_lock/foundation_scale_bible.jpg specify 2.15 m doors, 1.25 m mailboxes, 1.65 m for Jusselia and 0.62 m for Spencer. Use Spencer’s neutral head top as the working landmark based on the illustration. The plume can move independently. The 154 pt doorway implies 71.63 pt per vertical metre in mockup B. Page 7 compares original and recalibrated silhouettes. Use the right-hand door-calibrated study as the preferred size reference for camera B. The painted background is a comparison fixture.

**Verified on the Mac.** Remote Desktop Commander reconnected and confirmed the recorded HEAD and earlier architecture, character motion and visual glue hash prefixes. The connected GitHub main revision 73e215a1 differed and was excluded from calibration. pipeline/bake_corner.mjs assigns sidewalk 1 and crossing 2. The z2_corner zone metadata contained 4,600 walkable sidewalk cells and 151 crossing cells at zero elevation. All eight adjacent walkable joins between these types were flush. Keep the crossing level. Outside it, 15 cm or 10.7 screen points is only a proposed raised edge. The 14 cm stair risers do not define curb height. The corner metadata SHA-256 starts 63773c2cc2c56ed0. These findings are local to that corner.

**07a · Character size selected.** Keep camera B, Balanced. In the right-hand image on page 7, Jusselia’s complete silhouette is approximately 123 screen points high and Spencer’s is approximately 49. These replace 132 and 63 for this portrait mockup. Use the full silhouette for visual comparison and the page 6 world landmarks for scale calculations. Keep the camera framing and world heights unchanged. Verify readability in motion with controls visible on a physical iPhone 14 when authorized.

**07b · Definitive character artwork approved.** Use pages 1–5 of Travers Park Chronicles - Definitive Character References.pdf as the visual references for future animation work. The Director approved Jusselia’s curls, expressions and turnaround, Spencer’s muzzle, coat and anatomical proportions, and both characters’ appearances in all eight directions. This supersedes the earlier pending review status for these drawings, including the note on page 8. The separate camera B selection and page 7 recalibrated size preference stand.

Approved reference file SHA-256 (whole PDF for identification, approval limited to pages 1–5) — `12d649df40684622c50bc26dab4cfcc766c457a7a81a8da1f792acb3f668c4a4`.

**08 / 08a · Historical SE 01 / SE 02 procedural vector study (rejected under 08b).** ChatGPT Codex checkpointed `e01cafc` and `137ac6f` and built an external metric rig (`TPC-SE-Study`, `TPC-SE02`) with procedural body tubes and rigid pasted head illustrations. Under `08b` the Director rejected those renders as robotic and requested stylized movement archetypes instead.

**09a · Jusselia locomotion style approved (`C1 · Storybook “On Twos”`).** Director explicitly approved and locked `C1` from the external Gemini Antigravity showroom (`M2-C1-S5-Approved-Showroom.html`).

**09b · Spencer locomotion style approved (`S5 · Disney / Ghibli Fluid Stride`).** Director explicitly approved and locked `S5` from the external Gemini Antigravity showroom (`M2-C1-S5-Approved-Showroom.html`) and requested handoff to ChatGPT / Codex for `M3`.

## Sharpness and detail preservation

This is now a production requirement for character review. Apply it to C1 identity and all subsequent motion and device reviews. The checks below are proposed ways to demonstrate compliance. They remain subject to the Director's scale decision.

1. Keep a transparent, high-resolution illustration reference and an independently simplified gameplay drawing. Retain the face, curl outline, skin tone, outfit markings and their correct sides. Inspect for broken outlines, fringes, clipping and reversed text. Save editable layers when a production drawing is commissioned.
2. At normal play size, judge the silhouette, backpack, glasses and expression against pavement, tree shade and the lobby. Compare a direct reduction and an artist-cleaned version at identical scale. Hold the design if the eyes and glasses collapse together or the expression disappears. Decide whether text needs to be readable at that distance. Preserve correct lettering in close-ups.
3. At maximum zoom compare a native-resolution render with a magnified small file at the same apparent size. Reject smeared lines, blocky stair steps that disrupt the face, accidental color shifts and jumping detail. Capture the actual renderer, device, pixel density, zoom, source dimensions and output pixels. A PDF preview can rescale images.
4. In a separately authorized trial, check the pair in motion at both scales and on the target phone. Watch for flicker, edge shimmer and changing identity. Check memory, frame pacing and loading before selecting any higher-density asset strategy. A 3× cell has nine times as many pixels as a 1× cell.

**External study completed, 20 December 2026.** ChatGPT generated two 1,024 × 1,536 transparent, flattened AI illustrations for review. The gameplay drawing is a second interpretation. Exports use Lanczos reduction and aligned framing. No manual pixel retouching, layered original, animation or in-game test is claimed. The source sprite and Path A comparison were available. A new read of the locked reference photo timed out, so fidelity to that photo remains unchecked.

**Static results.** The original and both small studies are 108 px tall at alpha ≥128, from row 6 to 113 inclusive in 96 × 120 cells. This aligns silhouettes only. The original is 39 px wide and each new study is 35 px wide. The simplified glasses read more strongly than the direct reduction. At native size, the original retains a relatively large face and the new lettering and expression still lose detail. At 57 px visible height, eyes and frames merge. This is a stress case pending calibration. At 2× and 3×, separate larger exports preserve the face and emblem better than enlarging the small sprite. Dark green reduces separation around the curls and backpack. Neither this static result nor a Git commit establishes acceptance.

The external pack is **Jusselia - Art and Gameplay Proofs.zip**. It contains both source illustrations, three PNG exports, the visual comparison and measurement notes. Keep this material outside the Mac project. All project paths, hashes and checks below refer to the earlier read-only snapshot unless noted.

## Decisions to walk through individually

| ID | Status | What the Director decides | Guidance for the next discussion |
| --- | --- | --- | --- |
| 01 | Approved | Jusselia’s facial reference | Upper-left illustration master, sharpness review p. 1. Likeness only. |
| 02 | Direction approved | Spencer’s appearance | Original facial and coat features with softer shading. See 07a and 07b for size and artwork approval. |
| 03 | Direction approved | How the pair behave | B, purposeful and curious. Glance and wag during pauses. More alert under the train. |
| 04 | Direction approved | Meaning of 3× travel | A, accelerated travel. Preserve speed and control, with a controlled jog and brisk trot. Verify separately in motion. |
| 05a | Selected | Minimum device | Standard iPhone 14. Physical testing remains pending. |
| 05b | Selected | Default portrait framing | B, Balanced. Verify scale with controls on a physical iPhone 14 later. |
| 06 | Page 1 approved | Both characters’ poses and overall body proportions | Page 2 review and further production remain open. |
| 07a | Selected | Character size in camera B | Recalibrated study, page 7, right. Verify on device later. |
| 07b | Approved | Definitive character artwork | Pages 1–5, both characters and eight directions. Motion production remains separate. |
| 08 | Rejected (`08b`) | External SE 01 / SE 02 procedural vector-limb study | Rejected as robotic; replaced by stylized hand-inked M2 direction below. |
| 09a | Approved | Jusselia locomotion style (`M2`) | `C1 · Storybook “On Twos”` (8.5 FPS walk / 12 FPS leaning run, full-body hand-inked frames). |
| 09b | Approved | Spencer locomotion style (`M2`) | `S5 · Disney / Ghibli Fluid Stride` (12 FPS 6-pose spine-wave walk / 13 FPS rotary gallop). |
| M3 onward | Pending | Clean SE `C1 + S5` strips, `D05` grounding, `C1–C10` SE proof, then `M4` 8-dir & device QA | Require separate evidence and explicit Director approval at each milestone. |

A response can settle only part of a question. Record it at that granularity. Keep a skipped item open. Do not treat choice of locomotion style as approval of final production sprites, a clip, or a build.

## Reconciled direction

- Preserve the Canvas2D engine, 2:1 camera, fixed outdoor compass, world-space collision, controls, travel speeds, offline saves and historical art. Follow the five documented studio foundations and character decisions D01–D14 within their documented scope. D08 holds expansion. D10 requires explicit exact-build approval.
- Keep Jusselia and Spencer together. Give each separate anatomy, independent idle and travel states, named support, weight transfer, turns and interruptible stops. Stylized hand-inked full-body animation (`C1` + `S5`) replaces procedural vector-limb IK.
- M0 plan → M1 paired design and scale (approved) → M2 locomotion style selection (`C1` + `S5` approved) → M3 clean SE production sheets, `D05` grounding & SE `C1–C10` proof → M4 eight headings only after SE acceptance and authorization → M5 opening walk and separate environment sign-off → Rosa and the living neighborhood → Roosevelt Avenue and upstairs mystery → M6 release review. Hold wider content until the opening is accepted. Combat belongs to Episode 2.
- The Director decides major creative, architectural and release questions. Within an authorized task, the assigned lead handles ordinary technical details. Record actual contributors independently from Git metadata.

## Evidence that changes decisions

| Observation | How to use it |
| --- | --- |
| Archived functional suite reports seven passing gates. Nine motion items are three issues repeated at three viewport widths. | Preserve the seven checks. Require all applicable C1–C10 character checks for the same candidate. Separate a missing result from a pass. |
| Main route and plain corner use base sheets. The SE procedural pilot and Path A select different art. | Identify route, pilot, baseline flag, actual file, gait and speed in every capture. Full tilt on the corner selects jog in open space. |
| Path A has seven human jog aliases and 14 missing dog heading/gait combinations. All 18 measured cases exceed the 2 normalized px diagnostic line. | Check the actual art and all four paw identities. The identical controlled and reproduction JSON files establish stored agreement, not measurement validity. |
| SE procedural flat drift was 0.76/0.66 human walk/jog, 0.63 dog walk. Dog jog was unmarked. | Use it as a contact control. Keep tests expecting unchanged faces and four dog jog drawings attached to their historical fixture. |
| Maximum held travel in scene pixels was 17.00 painted, 20.12 full corner and 38.91 corner boost. | Distinguish held-image travel from ground slip. Check normal, accelerated and transition cases separately. |
| The corner has about 111.9 MiB in two plate arrays. Archived Chrome viewport results do not establish iPhone performance. | Device performance, continuous current-build motion, calibrated landmarks and Director acceptance remain open. |

The independent review examined 48 sequential stills and sampled three historical videos. It recorded initial findings before reading the archive, with prior chat context mentioning the regression, reproduction and nine targets. No fresh game tests or live gameplay were performed for this planning handoff.

## How to recover the evidence

- Mac project — `/Users/computer/Projects/travers-park-chronicles`
- Starting HEAD for Checkpoint 1.15 — `137ac6f4969746ce22d95c74cf6cff3adcdca6ce` (check `git log -n 1` for the new Checkpoint 1.15 commit hash)
- Prior historical baseline — `8c800a650c15084174f08c37c7618a12bedab36c`
- Web release — `917459d644a0f741b867` (untouched by M1 and M2 checkpoints).
- M1 PDF — `references/characters/m1-2026-12-20/M1-character-references.pdf` (`12d649df40684622c50bc26dab4cfcc766c457a7a81a8da1f792acb3f668c4a4`)
- Local gitignored M1 unpacked PNG convenience cache — `.studio/m1-unpacked-pngs/` (includes `jusselia_standing.png`, `jusselia_stride_pair.png`, `jusselia_expressions.png`, `spencer_standing.png`, `spencer_stride_pair.png`, `camera_b_pair.png`, `jackson_heights_stage_clean.jpg`)
- M2 package — `references/characters/m2-2026-12-21/` (`M2-C1-S5-Approved-Showroom.html`, `jusselia_c1_poses_audit.png`, `spencer_s5_poses_audit.png`, `TPC-Studio-Handoff-v1.15.md`, `SHA256SUMS`)
- Local archive — `docs/studio-audit/2026-12-20/` remains untracked. Keep it intact.
- Baseline scene controls — `web/data/episode.json`, `web/src/main.js` and `web/assets/sprites/*.json`. Historic video — `docs/corner/se-walk-rebuild.mp4`. Confirm source revision and route before reusing evidence.

### Historical local state before the M1 checkpoint commits

These SHA-256 prefixes describe the pre-M1 planning inputs before `e01cafc` and `137ac6f`.

| Relative path | First 16 hex digits |
| --- | --- |
| AGENTS.md | 5336810c276ff582 |
| ARCHITECTURE.md | c16e9643a9814307 |
| GAME_DESIGN.md | bd465ca65cc21ecc |
| docs/CHARACTER_MOTION.md | 0d7995076dcabc62 |
| docs/DIRECTOR_COLLABORATION_LOG.md | c43e401229443236 |
| docs/MILESTONE_A_STATUS.md | 386425d0a7a3ef31 |
| docs/STUDIO_AUDIT_DECISIONS.md | 27f4c7a1d1a2c2da |
| docs/VISUAL_GLUE.md | dcc887c44fe9614a |
| docs/studio-audit/2026-12-20/SHA256SUMS | fbb9d33ec93e45a1 |

## Update procedure at every milestone or chat change

1. Read the most recent explicit Director instructions and this checkpoint. Compare the project and archive with the recorded baseline. If something differs, label the affected evidence historical until reconciled. Preserve unrelated decisions and work.
2. Record each answer in a new dated row. Distinguish preference, request for revision, scope authorization, technical pass, visual pass, device pass, Director approval and release authority. A later decision supersedes only what it explicitly changes.
3. Save the external record as a new numbered revision with the next open question at the top. Carry forward all prior decisions, unresolved risks and links. Retain the previous version. This is a manual handoff protocol, not automatic synchronization.
4. For a future authorized project change only, follow AGENTS.md, identify the actual writer, preserve uncommitted work, verify a rollback point, use the shared studio lock and release only the writer’s own lease. An occupied or unreadable lock means stay read-only. No writer lease is required for this planning review.
5. Before ending a future session, record what was actually completed, failed, skipped and left open. Give the next session one specific action and the current authority boundary.

### Append-only decision log

| Date | ID | Exact Director response | Type and scope | Artifact or build | Next step |
| --- | --- | --- | --- | --- | --- |
| 2026-12-20 | Planning | “go for it do 1-4” | Reconcile, guide choices and prepare handoff only | Plan v1.0 | 01 |
| 2026-12-20 | 01 | “which do you recommend” | Guidance requested, no selection | Plan p. 2 | Await preference |
| 2026-12-20 | 01 | “is she supposed to look that blurry?” | Concern about visual clarity | Earlier comparison | Evaluate scale and detail |
| 2026-12-20 | 01 | “Yes do all of that” | Require sharpness and prepare external static studies at multiple sizes | Sharpness review and proof pack | Ask about the master face only |
| 2026-12-20 | 01 | “Yes” | Director confirms Jusselia’s facial likeness only | Sharpness review p. 1, upper-left illustration master | 02 · Spencer’s appearance |
| 2026-12-20 | 02 | “Yes looks good” | Spencer’s visual direction approved | Original game features and Path A shading, Master Plan p. 3 | 03 · Opening walk |
| 2026-12-20 | 03 | “Yes” | Personality and movement direction approved for both characters | Option B, opening walk and change of mood beneath the train | 04 · Meaning of 3× travel |
| 2026-12-20 | 04 | “Yes option a approval” | Accelerated travel direction approved | Option A, 3× control | 05 · Oldest intended iPhone |
| 2026-12-20 | 05a | “Minimum Device: iPhone 14” | Minimum target selected | iPhone 14 | 05b · Character size review |
| 2026-12-20 | 05b | “Yes” | Prepare three external mockups only | Portrait comparison and three individual stills | Await preferred framing |
| 2026-12-20 | 05b | “B” | Preferred default portrait camera | B - Balanced.png | 06 · Scope for the next review |
| 2026-12-20 | 06 | “Yes I authotize” | One external two-page visual study only | Travers Park Chronicles - Character and Camera Study.pdf | Stop for Director review |
| 2026-12-20 | 06 | “I approve them.” | Poses and overall body proportions of both characters | Character and Camera Study, p. 1 | Director asked about refinement timing |
| 2026-12-20 | 07 | “proceed with all three refinements and prepare the definitive character reference sheets” | External reference artwork and scale review only | Eight-page model file and art pack | Review page 7 |
| 2026-12-20 | 07a | “i prefer the **the recalibrated sizes**” | Visual scale preference for both characters | Camera B, page 7, right-hand study | Review revised artwork separately |
| 2026-12-20 | 07b | “i approve” | Definitive character artwork for both characters and all eight directions | Travers Park Chronicles - Definitive Character References.pdf, pages 1–5 | Scope motion study separately |
| 2026-12-20 | 08 | “Yes, you are authorized to build the external Southeast-only animation prototype (idle + walk + smooth start/stop for both Jusselia and Spencer), with these mandatory guardrails” (opening excerpt) | Save M1 and commit pending rules first. Use fixed lengths, grounded anatomy, true four-beat walking and a fixed-camera review before expansion. | SE 01 review and two local commits | Director motion review pending |
| 2026-12-21 | 08b | “they still walk robotic. and rather than trying to make them walk like real humans and real dogs show me 3-4x ai indie game characer movements and pet movements so i could choose from one of those as how i want jusselia and spencer to move/walk/sprint.” | Reject SE 01/02 procedural vector-IK walk; authorize stylized movement archetype comparison | External M2 showroom | Compare stylized walks |
| 2026-12-21 | 09a | “lets lock in and approve jusselia c1 on twos. i want 5 more variety/different types of walking styles for spencer. it doesnt have to be constrictred to indie ai games.” | Director approves & locks Jusselia locomotion style direction (C1 Storybook On Twos); requests 5 broader animation styles for Spencer | M2-C1-S5-Approved-Showroom.html | Choose Spencer style (S5–S9) |
| 2026-12-21 | 09b | “lets approve and lock in s5 disney/ghibli for spencer. for whatever comes next, i need to do it on chatgpt/codex because we will hit usage limit here soon” | Director approves & locks Spencer locomotion style direction (S5 Disney/Ghibli Fluid Stride) and requests handoff to ChatGPT/Codex | M2-C1-S5-Approved-Showroom.html & checkpoint 1.15 | M3 · Clean SE C1+S5 production sheets, D05 registration & SE QA |

### Future checkpoint template

- Date, revision, actual contributor and role
- Current phase, exact authority, exclusions and stop condition
- Starting and ending HEAD, dirty paths, release and asset revision
- Files actually changed, preserved work, backup and rollback location
- Candidate, route, pilot, input trace, device, evidence paths and exact checks run
- Passes, failures, skipped items and reason, limitations and open risks
- Director’s exact words, decision type, approved scope, evidence and superseded item
- Writer lease state, next owner and one next action
