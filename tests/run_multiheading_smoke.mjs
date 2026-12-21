// Multi-heading smoke test: verifies SE -> NW -> SE -> unauthored heading
// switching works cleanly with createMultiHeadingMotion without leaking state.
import assert from "node:assert/strict";
import { createMultiHeadingMotion } from "../web/src/engine/registeredMotion.js";

function makeStubHeading(heading, strideMeters) {
  const resets = [];
  const frames = new WeakMap();
  return {
    resets,
    model: { heading },
    clips: {
      walk: { strideMeters },
      jog: { strideMeters: strideMeters * 1.8 },
    },
    hasHeading: (h) => h === heading,
    clipsFor: () => ({
      walk: { strideMeters },
      jog: { strideMeters: strideMeters * 1.8 },
    }),
    applies: (actor) => actor.facing === heading,
    sample(actor, distance) {
      const f = { heading, key: distance > 0 ? `${heading}-walk` : `${heading}-idle`, strideMeters };
      frames.set(actor, f);
      actor.strideMeters = strideMeters;
    },
    support: (phase, moving, gait) => ({ heading, phase, moving, gait }),
    reset(actor) {
      resets.push(heading);
      frames.delete(actor);
    },
    frame: (actor) => frames.get(actor),
  };
}

const se = makeStubHeading("se", 1.694);
const nw = makeStubHeading("nw", 1.72);
const motion = createMultiHeadingMotion({ se, nw });

assert.deepEqual(motion.headings, ["se", "nw"]);
assert.equal(motion.hasHeading("se"), true);
assert.equal(motion.hasHeading("nw"), true);
assert.equal(motion.hasHeading("ne"), false);
assert.equal(motion.clipsFor("se").walk.strideMeters, 1.694);
assert.equal(motion.clipsFor("nw").walk.strideMeters, 1.72);
assert.equal(motion.clipsFor("ne"), null);

const actor = { facing: "se" };
assert.equal(motion.applies(actor), true);
motion.sample(actor, 0.25, 1 / 60, false);
assert.equal(motion.frame(actor).key, "se-walk");
assert.equal(se.resets.length, 0);

// Turn SE -> NW: SE state must reset before NW activates.
actor.facing = "nw";
assert.equal(motion.applies(actor), true);
motion.sample(actor, 0.25, 1 / 60, false);
assert.equal(motion.frame(actor).key, "nw-walk");
assert.equal(se.resets.length, 1);
assert.equal(nw.resets.length, 0);

// Turn NW -> SE: NW state must reset before SE reactivates.
actor.facing = "se";
motion.sample(actor, 0, 1 / 60, false);
assert.equal(motion.frame(actor).key, "se-idle");
assert.equal(nw.resets.length, 1);

// Turn to unauthored heading (NE): applies() must return false and reset() clears both.
actor.facing = "ne";
assert.equal(motion.applies(actor), false);
motion.reset(actor);
assert.equal(se.resets.length, 2);
assert.equal(nw.resets.length, 2);

console.log("MULTIHEADING_SMOKE_PASS", { headings: motion.headings, seResets: se.resets.length, nwResets: nw.resets.length });
