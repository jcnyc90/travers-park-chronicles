# Southeast shoe and paw review

**Historical reference** · The “current” version in this document and viewer is the rejected test at 7efd06b. See the [new southeast comparison](CHARACTER_MOTION.md#resume-here) for the rebuilt walk.

**December 20, 2026 · Visual result — needs revision.** Josh described the revised walk as robotic, horse-like and fast skating. This review uses the existing drawings and poses from `7efd06b`. Keep the original likenesses, steering and speed. No changes to game data, motion, artwork or other directions.

[Open the frame viewer](corner/se-contact-review.html) locally in a browser with [its image](corner/se-review-poses.png) beside it. Choose the version, character and gait. Play at 1× first. Step through ticks to see how far a held drawing travels. The numbered buttons jump to individual poses, starting at 0. A pose with an asterisk exists in the cache but was skipped at this speed. The viewer samples its midpoint for inspection.

## What Josh saw in the current test

![Jusselia’s left shoe tracked against the sidewalk](corner/se-current-contacts.png)

One left step lasts from walk pose 20 to 35. The recorded point travels **12 scene pixels right and 6 down** between ticks 32 and 57. The same level shoe drawing is used for heel, flat and toe. There is no heel rotation that would explain the change in the marked point. [The rig](../web/src/engine/strideRig.js) marks the middle of the bottom row through all three stages. [The pose calculation](../web/src/engine/stridePose.js) eases the foot forward at both ends of support. Changing its name cannot stop it moving.

The previous test measured only the middle of each step. Peak displacement there was 1.22 production pixels walking and 0.99 jogging. Following that same point through the entire labeled stance gives 6.32 and 5.15 respectively before screen rounding. Treat the longer measurement as a sliding diagnostic for this fixed shoe. A real rotating foot needs separate heel and toe points.

| Current Jusselia | Right | Left | Decision |
| --- | --- | --- | --- |
| Walk landing | 0–4 | 20–24 | Keep the side. Repose the shoe to land heel first, then let the knee take weight. |
| Walk support | 5–9 | 25–29 | Keep the planted side as a reference. Separate the passing shoe around 27–29. |
| Walk release | 10–15 | 30–35 | Repose the heel rising around a planted toe. The rear leg straightens and the flat shoe slides. |
| Walk gap | 16–19 | 36–39 | Neither shoe has support. Carry the right toe into left heel contact, then the left toe into right heel contact. Rebuild the transition and its labels together. |
| Jog landing | 0–5 | 28–33 | Keep the side. Repose the landing and knee compression. |
| Jog support | 6–10 | 34–38 | Keep the side. Check the overlapping shoes around 35–38. |
| Jog release | 11–16 | 39–44 | Keep the side and redraw the roll off the toe. |
| Jog flight | 17–27 | 45–55 | Neither supports. Flight can stay in the jog. Bend the trailing knee and show lift, especially just after release. |

The walk has **8 of 40** poses without a support, with only a fraction of a pixel of lift in parts of each gap. Straight legs can look like sliding skis. The rig also requests more reach than its 35 px leg permits. At pose 15 it asks for 39.8 px and at jog pose 16 for 41.1 px. The bend calculation clamps to zero, then the drawn leg stretches. This is a likely contributor to the stiff snap. The next test should solve the hip height and knee bend together with the planted shoe. Preserve the face, clothing and body proportions.

**Current Spencer** uses the same four unmarked southeast drawings at both speeds. Pose 0 reaches with the near right front paw, 1 looks loaded on that paw, 2 shows it trailing as the left reaches, and 3 hides the transfer in overlapping legs. The right front candidates at (44,68), (40,68) and (35,68) move about 13.6 px right and 11.3 down between the first samples of walk 0 and 2. They cannot all represent one fixed plant. Use 0–1 to locate touchdown, rework 2–3 for transfer, and draw separate diagonal support for the trot. The hind contacts cannot be established from these four views. No existing labels to swap here.

## Earlier eight drawings per gait

[See all 32 annotated poses](corner/se-archive-contacts.png). The following corrections apply only to the earlier strips. The near side is the character’s right. Jusselia’s CUNY leg is her right. Frame numbers refer to the two source rows read left to right. Coordinates refer to the runtime cell after vertical alignment. A correction can fix an incorrect report while a drawing still needs work.

| Cycle | Label or placement correction using existing art | Pose changes |
| --- | --- | --- |
| Jusselia walk | 0–2 right, 4–5 left. Check heel points on 0 and 4. At **3** the right toe label hits the incoming left shoe at (76,124). Use the trailing right shoe near (57,124) or record the left landing separately. **7** marks the incoming right shoe as the left toe. | Rework 2 for knee compression and 6–7 for the obscured left support and transfer. Keep 0–1 and 4–5 as references. Adjust stance placement through the holds. |
| Jusselia jog | 1 is the clearest right load. 0 approaches, 2 releases, 3 looks like flight. 4 approaches on the left, 5 should carry weight, 6 is unclear and 7 returns to the right. Check lifts on **0 and 2–7**. Remove the toe claims on 3 and 7 if kept as flight. | First ground 5 and test the left load against 1. Repose 5–6 if the knee and supporting sole still merge. Preserve flight where justified. |
| Spencer walk | 0 may still carry the left front. 1–2 reach with the right front. 3–5 read as right front support. **4–5** say left while the nearer right paw has the dot. **6** begins a separate left front contact. 7 likely continues it. | Rework the advancing reach at 1–2 and the bunched feet at 7→0. Show the hind supports through the cycle. Keep 3–6 as front paw references. |
| Spencer trot | 0–2 suggest right front reach, load and release. 3–4 look tucked in flight. **4** marks a hind paw as left front. 5 reaches left front. **6–7** mark the near front paw as left. Check all lifts 1–7. | The forelegs reach together in 6–7. Rebuild 5–7 as left front with right hind, then 0–2 as right front with left hind. Keep 3–4 only if they read as flight. Neither diagonal is verified. |

**Two checks against a fixed sidewalk.** In the earlier Spencer walk, compare the first tick of 5 with the first tick of 6. His body advances 6.21 px right and 3.11 down. The recorded dot switches from (67,124) to (90,124), a 29.21 px jump right on the sidewalk. The releasing right paw near (63,120) instead moves about 2.21 right and 0.89 up. The reported 16.50 production pixel peak across both holds combines two paws. In Jusselia’s earlier walk 2→3, moving the dot to the trailing shoe cuts the horizontal change from 23.08 to 4.08 scene pixels. The 5.04 px downward change remains. Neither edit alone fixes the motion.

**Limits and next test.** The old clips force one label for the entire cycle at any given instant. They cannot describe two planted feet, diagonal pairs or a genuine flight gap. A positive sprite lift flags a conflict to inspect. It does not identify a paw or prove flight on a sloped screen axis. The skill’s right hind → right front → left hind → left front walk sequence is the target for touchdown order. Do not infer hidden paw contacts from that sequence. Start with one complete southeast walk transfer using the approved artwork. Judge the weight shift at normal speed before more drawings or directions.

## Evidence

Used the original [Jusselia](../pixel_chars/jusselia/raw/) and [Spencer](../pixel_chars/spencer/raw/) cards, the cached frames and the [corner projection](../web/assets/zones/z2_corner/zone_meta.json). Replayed the southeast lane from [motion QA](../tests/run_motion_qa.mjs) with the current and baseline flags in Chrome. Each run used 120 fixed ticks of half tilt, 30 at rest and 120 of full tilt with 3× off. Jusselia covered 3.6 m then 7.2 m in the moving intervals. Spencer’s own measured positions determine paw displacement.

The viewer stores one cycle per track, with each cache index and rounded scene displacement. Each pose is placed on the same sidewalk crop, with the other actor and shadows omitted for clarity. The review image holds the existing sprite pixels and pavement. No new character art was generated. Tick comparisons use the projected body position plus the cell point minus the anchor. Convert unrounded scene distances to the production ruler by multiplying by 32 ÷ (96 ÷ √2). Fixed-speed playback visited all 40 walk poses and 44 of 56 jog poses in the current human rig. The remaining 12 jog poses were inspected as stills.
