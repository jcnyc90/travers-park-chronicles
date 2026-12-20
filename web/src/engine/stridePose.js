// Build a stride in the ground plane. The point under the stance shoe moves back
// by the actor's travel, then the other leg swings past it in a parallel lane.
export function stridePose(rig, projection, view, gait, phase) {
  const { strideMeters, stance, roll, clearance, bounce, swing } = gait;
  const [forward, depth] = view.axis;
  const scale = projection.tileW / Math.SQRT2;
  const pitch = projection.tileH / projection.tileW;
  const cycle = phase * Math.PI * 2;
  const weight = Math.sin(cycle);
  const sway = Math.round(-depth * weight * rig.sway);
  const rise = Math.round(bounce * Math.cos(2 * cycle - .7));
  const legs = [1, -1].map(side => {
    const t = (phase + (side < 0 ? 0.5 : 0)) % 1;
    const transfer = Math.max(0, (t - stance) / (1 - stance));
    const ease = transfer ** 2 * (3 - 2 * transfer);
    const offset = stance / 2 - Math.min(t, stance);

    const edge = Math.max(0, Math.abs(offset) - (stance / 2 - roll));
    const travel = offset - Math.sign(offset) * edge ** 2 / (2 * roll);
    // Ease through heel and toe roll. Only the flat sole has full ground speed.
    const reach = strideMeters * scale * (travel + (stance - roll) * ease);
    const lift = Math.sin(Math.PI * transfer) ** 2;
    const lateral = side * rig.track;
    const ankleX = forward * reach - depth * lateral;
    const groundY = pitch * (depth * reach + forward * lateral);
    const soleY = groundY - clearance * lift;
    const hipX = sway - depth * lateral;
    const hipY = rise + pitch * forward * lateral;
    // Two links bend forward as the trailing foot leaves the ground.
    const leg = rig.legLength;
    const vertical = Math.max(1, leg - rise - clearance * lift);
    const extension = Math.hypot(reach, vertical);
    const bend = Math.sqrt(Math.max(0, leg * leg - extension * extension)) / 2;
    const kneeForward = reach / 2 + bend * vertical / extension;
    const kneeDrop = vertical / 2 - bend * reach / extension;
    return {
      side, t, reach, lift, groundY, soleY, ankleX, hipX, hipY,
      kneeX: hipX + forward * kneeForward,
      kneeY: hipY + kneeDrop + pitch * depth * kneeForward,
      arm: -reach / (strideMeters * scale * (stance - roll) / 2) * swing,
    };
  });
  return { sway, rise, legs };
}
