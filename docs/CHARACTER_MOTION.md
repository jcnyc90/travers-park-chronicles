# Character motion plan

> **December 21, 2026 · M3 southeast review** · [Watch the pilot](m3-se/index.html) or [read the C1–C10 results](m3-se/README.md). Build `51c0d6542c0332652527` uses M1-based full-body drawings and D05 registration. [M2](../references/characters/m2-2026-12-21/M2-C1-S5-Approved-Showroom.html) remains the approved style reference for Jusselia C1 and Spencer S5. The Director rejected the SE 01 and SE 02 vector rigs. M3 visual approval, physical iPhone verification and M4 remain open.

Jusselia should look like she is walking through her neighborhood and Spencer should look like he wants to be beside her. Keep the current pace, immediate steering, tap paths and 3× travel. Josh requested the full motion pass before further exterior work. The [five studio decisions](STUDIO_AUDIT_DECISIONS.md#4-the-5-locked-grill-me-decisions-canonical-record) still apply.

## Resume here

Open [the viewer](m3-se/index.html) for fixed pavement at 1×, 0.25× or one frame at a time. For live play, open [the M3 corner](http://127.0.0.1:8796/play/?review=corner&pilot=m3) in the running Director Desk. Hold **S + D**, toggle **3×**, then release. This pilot only changes the southeast drawing set. Compare the trailing shoe, paw contacts, takeoff and braking with the [gate report](m3-se/README.md). Ask Josh to judge these exact clips. Keep the standard game, other seven headings and new environment work on hold.

### Historical walk tests before M1 and M2

The following recordings, pilot names, measurements and proposed next steps concern earlier experiments. Use the M3 evidence above for decisions about the current southeast pass.

[Watch the side-by-side walk](corner/se-walk-rebuild.mp4). Left is the previous test from 534fd5c. Right is the rebuild. The 60 fps video starts with the same rest pose, then shows 1.8 m/s and 1.2 m/s. The final 4.8 seconds play at quarter speed against stationary pavement. The gameplay crops use the same 2× enlargement. Both characters’ positions and the camera match at all 597 ticks.

[Play the southeast walk](http://127.0.0.1:8796/play/?review=corner&pilot=se) with the Desk running. Drag the pad halfway down-right, two units right for one down, with 3× off. Full tilt and keyboard movement select the existing jog. The test uses its own save. Check whether Jusselia transfers weight without marching, whether Spencer walks without hopping, and whether both still look like themselves. Ignore the blockout colors, unfinished street and existing starts and stops. Wait for Josh’s visual review before another direction or adoption.

[The walk builder](../web/src/engine/groundedWalk.js) and [settings](../web/data/walk_rig.json) use the existing sprite pixels. Jusselia now rolls her shoes from heel to toe with overlapping support, knee bend and opposite arm swing. The two-step cycle changed from 1.92 m to 1.84 m to reduce overreach. At 1.8 m/s this changes 113 to 117 steps per minute while preserving distance traveled. Spencer keeps a 0.96 m cycle with right rear, right front, left rear and left front touchdown order. Each paw stays down for 55% of the cycle. The original four-frame trot remains separate.

| Southeast at 1.8 m/s | Jusselia | Spencer |
| --- | ---: | ---: |
| Cached poses reached | 64 | 40 |
| Smallest number of supports | 1 | 2 |
| Peak displacement of a marked footprint in production pixels | 1.41 | 0.94 |

The [motion test](../tests/run_motion_qa.mjs) projects the actor’s rounded position and follows every contact through its full stance, including the outgoing limb. It subtracts the heel or toe point from the original shoe patch to compare a single footprint. The paw uses one pad point. The 2 px threshold passed on all three layouts. The checks also verify original facial pixels, opacity and shadows. The marks cannot prove visual weight or distinguish a paw hidden behind another leg. The current report lists nine other observations, three layouts each for the unchanged northwest held pose, idle variation and unverified trot.

[Earlier diagnosis](SE_CONTACT_REVIEW.md) and [frame viewer](corner/se-contact-review.html) refer to the two prior experiments. Their frame numbers do not apply to the rebuild.

### Prior comparisons

[Compare the turn in motion](corner/walk-turn-comparison.mp4). The left half shows the previous test. The right half uses the revised walk. At about 2.4 seconds Jusselia turns toward the camera. At 3.4 seconds she turns down-right. Both halves have the same inputs, world path and camera. The last four seconds replay a walk at quarter speed with the pavement held still.

The previous pilot URL now opens the rebuild above. The older recordings remain available for comparison.

Keep the previous strips out of normal play. Josh rejected the revised walk. Retain it only as a comparison. Review the face and glasses on turns, foot separation from the front and natural movement at normal speed. Follow [AGENTS.md](../AGENTS.md) including the writer lock.

[Earlier four-frame and eight-frame comparison](corner/motion-se-comparison.mp4)

[Watch the original walk](corner/motion-before.mp4) · [Watch the shoes at quarter speed](corner/motion-before-slow.mp4) · [Watch the Southeast 8-frame pilot](corner/motion-se-after.mp4) · [Watch the Southeast pilot at quarter speed](corner/motion-se-after-slow.mp4) · [View the 8-frame contact sheet](corner/se-pilot-contact-sheet.png)

The first clip is a gameplay-size crop from the desktop street test on `3e2722e`. It shows one second at rest, two at half tilt, two at full tilt, a stop, a reversal, then 3× from second nine. The second holds the pavement still. Both are silent fixed-step replays. Watch at normal speed first.

## Work and acceptance order

1. **Step rhythm and foot contact.** In [loop.js](../web/src/app/loop.js), measure each actual horizontal move in meters, including all three boost substeps. Advance the fraction of a stride by distance divided by the authored cycle length. Keep phase through turns and gait changes. Exclude blocked motion, teleports, loads and recovery snaps. Record which foot supports the body, its contact point and when it lifts. At the same gait, equal distances must reach the same phase within one fixed step across pad, keyboard and tap paths. Test wall slides and stairs. Preserve first-tick input and release. Changing the clock alone leaves sliding within held drawings.
2. **Spencer's follow.** In [companionAI.js](../web/src/engine/companionAI.js), use his actual travel for paw rhythm. Test a continuous speed match based on leader travel and separation, with 1.05× available to catch up. Keep the existing leash distances, breadcrumb safety, A* and recovery. Remove stale backtracking on reversals only when a clear path exists. Try a safe side step in open space and single file in narrow doorways. Measure stops, wrong-way steps, body overlap and peak separation on a slow walk and U-turn. Document any change to the [locked follow rules](../ARCHITECTURE.md#snag-proof-companion-ai-spencer) for sign-off before adopting it.
3. **One real walk and jog.** Prototype southeast first so the face, shoes and bag are visible. Compare both characters at actual play size. Animate alternating contact, knee compression, passing, rise and push-off. Counter-rotate shoulders and hips. Animate Spencer's four-beat walk and diagonal-pair trot with distinct paw loading. Use the existing locked likenesses and a dog rig matched to his proportions. Test heel and paw drift against the pavement. Get Josh's visual read before expanding to the remaining directions. Keep the legacy bundles intact until the 57 px production ruler, camera, art and Depth16 can migrate together.
4. **Starts, stops and turns.** Use interruptible push-off, braking, weight transfer and planted pivots. Face the direction of travel during slides. Let the body finish settling while controls remain live. Test quick taps, rapid reversals, diagonal pad sweeps, blocked input, waypoint arrivals, signal waits, interaction and dialogue transitions. No extra travel after release or accidental interaction.
5. **Jusselia and Rosa.** Give Jusselia a balanced stance, breathing, blinks, curl and backpack follow-through. Occasionally shift weight, adjust glasses or glance toward Spencer. Vary the intervals and cancel on input. Give Rosa her own silhouette, easy pace, greeting and return to routine. Her current recolored sheet shares Jusselia's cadence despite a much slower patrol. Keep reactions and schedules in content data.
6. **Spencer's personality.** Add a relaxed stand, soft tail wag, ear movement, occasional sniff and look up at Jusselia. Let both characters respond to each other without synchronized repeating loops. Interrupt immediately when the party moves. Keep any excursion on walkable ground and clear of doors and clues.
7. **Sound and final review.** Attach quiet alternating shoe and paw sounds to real contacts on tile, pavement and steps. Add subtle clothing movement. Use the existing effects bus, local licensed or original audio, mute and offline caching. Suppress duplicate contacts at 3×, after loading and during pauses. Review sound on and off. Repeat the same route, camera and input sequence in both directions at normal speed and in slow motion.

## Implementation notes for the next editor

- Keep generic clip selection and contact handling in the engine. Put character choices in data. [spriteFactory.js](../web/src/engine/spriteFactory.js) selects cached poses based on travel distance. Rest uses a frame from the original sheet. [renderer25d.js](../web/src/engine/renderer25d.js) already supports anchors, contact shadows and depth. Preserve cached buffers, integer pixels, original world collision and save compatibility.
- **Proposed starting values, subject to review.** Try 8–12 distinct drawings per direction for walk and jog, 6–8 for idle and 3–5 for starts, stops and pivots. Choose stride length from the drawn support-foot travel and projection. Test the slow pad as a walk and the corner's 3.6 m/s as a jog. Avoid rapid switching between gaits near the threshold. Treat 3× as accelerated travel.
- A contact needs a named foot or paw, a support interval and an artist-verified point within each pose. Track that point relative to a fixed patch of floor. Compensate with the limb drawing or a small bounded visual correction. Keep the body advancing, the shadow on the ground and the nav capsule unchanged. A lifted paw, swinging shoe or lowest pixel alone cannot establish support. Preserve intended lift during loading. Review the current automatic bottom alignment before adding airborne poses.
- For the first annotated cycle, try **at most two native production pixels** of ground drift during a continuous flat-foot support interval. This is a proposed visual tolerance. Convert via the actual projection when testing legacy scenes. Track heel, flat sole and toe separately as the foot rolls. Reject missing or empty contacts. Verify with a deliberately shifted sample. For elevation, compare against the projected support surface. Keep 3× and recovery snaps separate from normal gait measurements.

## Running the checks

From the project root with Homebrew on PATH, run these in order.

```sh
export PATH="/opt/homebrew/bin:$PATH"
node tests/run_foundation_qa.mjs plain
node tests/run_motion_qa.mjs
node tests/run_motion_qa.mjs --targets
```

[The motion test](../tests/run_motion_qa.mjs) uses disposable Chrome profiles and fixed 60 Hz input. It runs the plain marker fixture first, then the painted lobby and Tree Walk, then the corner at 1440×900, 390×844 and 844×390. The short lanes cover half tilt, full tilt, release, reverse and boost. The long corner replay measures the following. These are simulated layouts.

| Observation on the original corner | Proposed first target |
| --- | --- |
| 3.6 m and 7.2 m over two seconds each, both with 16 pose runs | At least two more pose runs at full tilt. Add equal-distance phase checks when the new clock exists. |
| Up to 23.3 scene pixels of travel during a single full-tilt drawing | At most 12 on this legacy test lane. Add the separate annotated contact test above. |
| Spencer starts 11 times over two seconds at half tilt | One continuous follow |
| Spencer moves the wrong way for four ticks after reversal | Zero wrong-way ticks on the open lane |
| Both show one held drawing for three seconds after stopping | Each shows a settle or idle change. Also review a longer pause by eye. |

The regular test protects pace and first-step response, rejects frozen travel and guards against worsening the measured corner limits. It writes `motion.json` in the printed evidence folder. Pose runs use cached frame identities. The report also checks the color of the lowest opaque pixel against the composited buffer at both ends of a hold. That is a sliding diagnostic, not proof of a planted foot. Plain markers have identical artwork.

### Revised walk measurements

[The motion settings](../web/data/walk_rig.json) identify the original art used for the body, shoes and limbs. [The pose calculation](../web/src/engine/stridePose.js) keeps each foot on its own side of the line of travel. [The renderer for this test](../web/src/engine/strideRig.js) samples the original clothing along the thigh and shin, bends the knee during the swing, and caches the resulting poses once. The original head moves only by whole pixels. No new character sheets were generated. The additional pose buffers and shadows take about 42 MiB in the test. Verify performance on a real iPhone before adoption.

| At the same travel speed | Original four-frame cycle | Previous southeast test | Revised test |
| --- | ---: | ---: | ---: |
| Walk at 1.8 m/s, steps per minute | 159 | 123 | 113 |
| Jog at 3.6 m/s, steps per minute | 270 | 230 | 164 |
| Peak marked flat shoe drift during southeast walk | Unverified | 8.19 px | 1.22 px |
| Peak marked flat shoe drift during southeast jog | Unverified | 6.12 px | 0.99 px |

Step rates are rounded from distance per two-step cycle. The drift check uses equivalent 32 px/m production pixels and applies to the flat part of a stride on the test lane. Heel roll, toe release, turning and 3× still need review by eye. The rig uses 40 walk samples and 56 jog samples per cycle. Chrome checks the original head pixels and contact points across 768 poses and exercises changes of direction. Spencer is back on the original sheet to avoid a change in style and scale. His paw contacts are unmarked.

### Southeast pilot measurements

Historical baseline only. The replay opens the previous test through a loopback QA flag in Chrome at all three sizes. It checks the spawn, compares the pixel buffers for duplicate drawings, and matches each moving drawing to its contact record. Both characters use eight distinct frames at each pace. Spencer starts once per run with zero backward steps or overlaps. Jusselia travels at most 11.18 scene pixels in one walking pose and 10.30 in one jogging pose.

The next check tracks the point labeled flat across **multiple** poses until the foot lifts. Peak displacement from the first sample, converted to the 32 px/m production scale, exceeded the proposed 2 px goal in all four cases.

| Marked contact | Walk | Jog or trot |
| --- | ---: | ---: |
| Jusselia | 8.19 px | 6.12 px |
| Spencer | 16.50 px | 4.26 px |

These are displacements of the recorded points. A mislabeled paw can inflate the result. For example, Spencer’s walk assigns the same left front paw to columns 5 and 6 while its local x moves from 67 to 90 in the direction of travel. Some jog poses mark flat contact even with a positive lift. Review the labels and airborne frames before treating those numbers as visible sliding distances.

The previous `--targets` run reported 18 open observations across three layouts. The revised test now has 12 open observations. Each of three layouts has the legacy northwest hold, idle variation and two unverified Spencer paw checks. The regular suite enforces the two-pixel target for Jusselia’s revised southeast flat contacts.

After runtime or asset changes rebuild with `node pipeline/build_release_manifest.mjs`. Run `node tools/director/health.mjs` for the full suite, including the regular motion checks. Record the report, open targets and next action in the [collaboration log](DIRECTOR_COLLABORATION_LOG.md). Commit tested work and release only your own lease.

## Director review

After technical checks pass, show matched before and after recordings with Jusselia and Spencer at gameplay size. Include desktop and phone screenshots. Ignore temporary street colors and placeholder buildings. Keep these decisions open until reviewed.

- [ ] Shoes and paws carry weight without skating at slow and full pace.
- [ ] Steering, stopping, reversing and 3× feel immediate. Spencer stays beside her without stuttering or passing through her.
- [ ] A quiet pause feels alive. Rosa greets the pair naturally and resumes walking.
- [ ] Both phone orientations remain readable and responsive on a physical iPhone, including the crossing, steps, dialogue and sound.

The visual decision, installed offline test and existing exterior approval remain separate. Keep final exterior painting and Zone 3 paused.

## Approved character foundation and acceptance

Prototype a consistent anatomical pose source feeding hand-inked 2D artwork; compare at gameplay size before selecting tools or replacing assets. Walking requires alternating support, weight transfer, knee compression, passing, rise and push-off; jogging requires distinct posture, cadence and appropriate flight. Preserve counterrotation, controlled body bounce and subtle secondary motion. Spencer requires species-appropriate paw sequence and loading. Independent idle, responsive starts/stops/turns and gait transitions are required; frame count follows quality rather than an arbitrary eight-frame target.

### Ten character QA gates

| Gate | Evidence required |
| --- | --- |
| C1 Identity | Master comparison across poses and headings; face, costume and accessories consistent. |
| C2 Anatomy | Landmark and limb-length checks; no unintended deformation. |
| C3 Direction | Eight-heading projection and distinct adjacent views; prototype scope explicitly limited to southeast. |
| C4 Contact | Track named support points against fixed pavement, heel/sole/toe or paw pads; include elevation and deliberate failing control. |
| C5 Gait | Normal-speed and slow-motion walk/jog or quadruped gait, correct support/flight and weight transfer. |
| C6 Transitions | Starts, stops, turns, speed changes, blocked input and responsive release. |
| C7 Completeness | Required independent clips present; no undisclosed substitutions or placeholders. |
| C8 Integration | Actual gameplay size, scale, shadows, lighting, depth and environment fit. |
| C9 Performance | Physical iPhone portrait and landscape frame-time/memory and controls; desktop regression. |
| C10 Director | Explicit approval of identified build, clips and scope; no inference from commits or silence. |

For southeast prototype, mark out-of-scope directions pending, not passed. Full production requires all eight headings and all applicable gates. Capture normal-speed, quarter-speed, frame-by-frame fixed-ground replay and transitions with matched inputs/camera. Bind evidence to exact source/asset revision, pilot and device. Existing seven scene gates remain mandatory. The earlier two-pixel drift tolerance and suggested one-pixel target, 3% limb and 2% scale variation are calibration candidates only; agree on units and thresholds before claiming pass. No current dynamic or device certification.
