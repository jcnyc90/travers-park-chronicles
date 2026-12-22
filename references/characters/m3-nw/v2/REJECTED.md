# REJECTED — NW v2 Candidate Poses (2026-12-22)

**Status:** REJECTED by Director visual audit. **DO NOT import into `web/` or any sprite sheet.**

## Per-file verdict
- `jusselia_nw_idle.png` — Keep as rear-3/4 NW angle reference only.
- `jusselia_nw_walk_1.png` — REJECT (wrong angle, angled toward camera / SW).
- `jusselia_nw_walk_2.png` — REJECT (pure side profile, missing glasses).
- `jusselia_nw_walk_3.png` — REJECT (pure side profile, ~14% shorter: h=670 px vs 754–775 px).
- `jusselia_nw_walk_4.png` — REJECT (pure side profile, missing glasses, white pant stripe).
- `spencer_nw_idle.png` — Keep as rear-view NW angle reference only.
- `spencer_nw_walk_1..4.png` — REJECT ALL FOUR (wrong direction: facing toward camera / SW instead of away NW, plus 4 inconsistent fur styles).

## Next action
Re-run `pipeline/run_nw_v2.py` anchored directly on `jusselia_nw_idle.png` / `spencer_nw_idle.png` (rear-3/4 NW pose locks) instead of side/front walk sheets.
