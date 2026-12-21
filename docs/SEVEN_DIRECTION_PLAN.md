# Remaining 7 Directions Plan (Jusselia C1 + Spencer S5)

**Goal:** Replace the old pixel-style fallback sprites on the remaining 7 compass headings (`NW`, `NE`, `SW`, `E`, `W`, `N`, `S`) with crisp hand-inked storybook art matching the approved **Southeast (`SE`)** pilot and **M2 Showroom (`C1 + S5`)**.

## Locked Rules Before Drawing Anything
- **Same Character Canon:** Jusselia (`1.65 m`, ~5.5-head proportions, curls, glasses, black law-scales hoodie, `CUNY` / `ESA` leg lettering on the **correct** legs, olive backpack, grey sneakers) and Spencer (`0.62 m`, golden fluffy pup, purple collar, curled tail).
- **No Blind Mirroring:** Never flip `SE` horizontally to fake `SW` or `NE` to fake `NW`—that flips Jusselia's `CUNY` / `ESA` leg lettering and backpack strap orientation.
- **Same Lighting & Angle:** `30°` isometric camera, warm morning sunlight from the **upper-left** on every direction.
- **Same Spacing & Speed:** Cozy Walk (`1.8 m/s`), natural Run (`3.6 m/s`), Spencer `0.72 m` side / `0.78 m` trailing lane (`1.062 m` separation), smooth anti-aliased canvas rendering.

## Strip Format (Matching Approved SE)
For each new direction, build the same 5 strip files for Jusselia and 5 for Spencer (saved under `web/assets/sprites/m3/` or direction subfolders):
- `idle` (2 frames: relaxed watch + blink / look-up + wag)
- `start` (push-off + first step / ready)
- `walk` (4–6 key poses matching the approved `SE` walk cycle)
- `jog` (4 key poses matching the approved `SE` run/gallop cycle)
- `stop` (settle / brake + sniff)

## Recommended Rollout Order (One Checkable Batch at a Time)
1. **Batch 1 — Northwest (`NW`) first:** Rear three-quarter view (back of Jusselia's curls and olive backpack, Spencer trotting away slightly off to her side). Directly fixes the jarring art switch you just caught on your iPhone screenshot when turning around on the sidewalk!
2. **Batch 2 — East (`E`) & West (`W`):** Side-profile street walks (especially important for walking along 37th Ave straight left/right).
3. **Batch 3 — North (`N`) & South (`S`):** Straight away / toward the camera (crucial for climbing steps, crossing 78th St, and walking straight into storefronts).
4. **Batch 4 — Northeast (`NE`) & Southwest (`SW`):** Completes the full 8-direction circle with zero old pixel-style fallbacks left anywhere.

## Engine Upgrade Needed (Small, Before Batch 1 Goes Live)
- Today `web/src/engine/registeredMotion.js` supports only **one heading** (`actor.facing === model.heading`).
- Update `registeredMotion.js` to accept a **dictionary of headings** (e.g., `modelsByHeading["se"]`, `modelsByHeading["nw"]`, etc.) so turning from `SE` → `NW` keeps smooth transitions and state without wiping `motion.reset(actor)`.

## How Each Batch Gets Approved
1. Build the batch on a fresh test branch (keep `main` untouched).
2. Capture `1×` and `0.25×` clips showing walking, running, **turning back and forth between `SE` and the new direction**, and Spencer's side spacing.
3. Verify on **real iPhone portrait + landscape** before merging to `main` and pushing to GitHub.
