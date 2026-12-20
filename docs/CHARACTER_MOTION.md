# Character motion plan

**Status** · Steps 1 and 2 are complete. Step 3 needs Josh’s review. The southeast test uses eight distinct drawings per cycle. Shoe and paw placement still needs work.

Jusselia should look like she is walking through her neighborhood and Spencer should look like he wants to be beside her. Keep the current pace, immediate steering, tap paths and 3× travel. Josh requested the full motion pass before further exterior work. The [five studio decisions](STUDIO_AUDIT_DECISIONS.md#4-the-5-locked-grill-me-decisions-canonical-record) still apply.

## Resume here

[Watch the 14-second side-by-side comparison](corner/motion-se-comparison.mp4). Both halves use the same sidewalk, path, camera and controls. The original four-frame version is on the left. The eight-frame pilot is on the right. At 8 seconds the pavement stays fixed for a quarter-speed walk and jog. Compare the planted shoe, Spencer’s front paws and the change in character size and detail.

[Play the southeast test on this Mac](http://127.0.0.1:8796/play/?review=corner&pilot=se) with the Director Desk running. Hold **S + D** or steer along the sidewalk toward the lower right. Half tilt walks, full tilt jogs. For a phone on the same Wi-Fi, append `&pilot=se` to the Desk’s corner URL. The pilot uses a separate save. Standard story and corner sessions use their original drawings and stride lengths.

Keep the work on southeast until Josh approves the look and movement. Verify which shoe or paw supports each pose against the fixed pavement before adjusting the art. Keep the other seven directions and Step 4 on hold. Follow [AGENTS.md](../AGENTS.md) including the writer lock.

Earlier recordings follow.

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

- Keep generic clip selection and contact handling in the engine. Put character choices in data. [spriteFactory.js](../web/src/engine/spriteFactory.js) currently selects four cached drawings per direction at 8 fps for Jusselia and 8.5 for Spencer. Rest uses a walk frame. [renderer25d.js](../web/src/engine/renderer25d.js) already supports anchors, contact shadows and depth. Preserve cached buffers, integer pixels, original world collision and save compatibility.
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

### Southeast pilot measurements

The replay opens the real pilot URL in Chrome at all three sizes. It checks the spawn, compares the pixel buffers for duplicate drawings, and matches each moving drawing to its contact record. Both characters use eight distinct frames at each pace. Spencer starts once per run with zero backward steps or overlaps. Jusselia travels at most 11.18 scene pixels in one walking pose and 10.30 in one jogging pose.

The next check tracks the point labeled flat across **multiple** poses until the foot lifts. Peak displacement from the first sample, converted to the 32 px/m production scale, exceeded the proposed 2 px goal in all four cases.

| Marked contact | Walk | Jog or trot |
| --- | ---: | ---: |
| Jusselia | 8.19 px | 6.12 px |
| Spencer | 16.50 px | 4.26 px |

These are displacements of the recorded points. A mislabeled paw can inflate the result. For example, Spencer’s walk assigns the same left front paw to columns 5 and 6 while its local x moves from 67 to 90 in the direction of travel. Some jog poses mark flat contact even with a positive lift. Review the labels and airborne frames before treating those numbers as visible sliding distances.

The separate `--targets` run reports 18 open observations across three layouts. Each has four newly measured contact issues plus the existing northwest hold and idle variation issues. The regular suite guards controls, pace, follow behavior and frame selection. The two-pixel target remains open.

After runtime or asset changes rebuild with `node pipeline/build_release_manifest.mjs`. Run `node tools/director/health.mjs` for the full suite, including the regular motion checks. Record the report, open targets and next action in the [collaboration log](DIRECTOR_COLLABORATION_LOG.md). Commit tested work and release only your own lease.

## Director review

After technical checks pass, show matched before and after recordings with Jusselia and Spencer at gameplay size. Include desktop and phone screenshots. Ignore temporary street colors and placeholder buildings. Keep these decisions open until reviewed.

- [ ] Shoes and paws carry weight without skating at slow and full pace.
- [ ] Steering, stopping, reversing and 3× feel immediate. Spencer stays beside her without stuttering or passing through her.
- [ ] A quiet pause feels alive. Rosa greets the pair naturally and resumes walking.
- [ ] Both phone orientations remain readable and responsive on a physical iPhone, including the crossing, steps, dialogue and sound.

The visual decision, installed offline test and existing exterior approval remain separate. Keep final exterior painting and Zone 3 paused.
