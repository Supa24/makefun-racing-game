// The circuit: a closed loop of road segments around Dusklight Harbour, built from
// sections of [segments, curve, climb per segment]. The climbs sum to zero, so the
// start/finish straight sits at sea level again after one lap. Curves are in the
// classic pseudo-3D range (-6..6); a section's curve bends the road the renderer
// projects, and the same sections drive the minimap's shape.

import { RUMBLE_LENGTH, SEGMENT_LENGTH } from './config.js';

// Doubled from the first sketch so a lap takes ~25 s at race pace, not ~12.
const SECTIONS = [
  [120, 0, 0], // start/finish straight along the quay
  [80, 2, 0], // gentle right past the fish market
  [60, 0, 2], // climb up to the container yard
  [120, -3, 2], // long left sweeper between the stacks
  [50, 0, -2], // drop back toward the water
  [60, 5, 0], // hairpin right around the old lighthouse
  [80, 0, 0], // back straight, cranes overhead
  [100, -2, -1], // left kink along the marina
  [40, 0, 0.5], // short rise (climbs sum to zero over the lap)
  [60, 3, 0], // right kink past the ferry terminal
  [90, 0, -2], // descent to the harbour mouth
  [80, -4, 0], // fast left onto the promenade
  [60, 0, 0], // promenade straight home
];

/** Roadside dressing, placed by segment index so it never moves between runs. */
const DRESSING = [
  { every: 14, offset: -1.6, kind: 'lamp' },
  { every: 14, offset: 1.6, kind: 'lamp' },
  { every: 23, offset: -2.4, kind: 'container' },
  { every: 31, offset: 2.6, kind: 'container' },
  { every: 47, offset: -3.1, kind: 'crane' },
  { every: 53, offset: 3.2, kind: 'crane' },
  { every: 19, offset: 2.2, kind: 'buoy' },
  { every: 29, offset: -2.2, kind: 'buoy' },
];

function addSegment(segments, index, curve, y) {
  const z = index * SEGMENT_LENGTH;
  segments.push({
    index,
    curve,
    p1: { world: { x: 0, y, z }, camera: { x: 0, y: 0, z: 0 }, screen: { x: 0, y: 0, w: 0 } },
    p2: { world: { x: 0, y, z: z + SEGMENT_LENGTH }, camera: { x: 0, y: 0, z: 0 }, screen: { x: 0, y: 0, w: 0 } },
    sprites: [],
    color: Math.floor(index / RUMBLE_LENGTH) % 2 === 0 ? 'light' : 'dark',
    fog: 0,
    clip: 0,
  });
}

function addRoad(segments, enter, hold, leave, curve, dy) {
  const startY = segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n += 1) {
    addSegment(segments, segments.length, (curve * n) / enter, startY + (dy * n) / total);
  }
  for (let n = 0; n < hold; n += 1) {
    addSegment(segments, segments.length, curve, startY + (dy * (enter + n)) / total);
  }
  for (let n = 0; n < leave; n += 1) {
    addSegment(segments, segments.length, curve - (curve * n) / leave, startY + (dy * (enter + hold + n)) / total);
  }
}

/** Walk the sections, integrating heading, then close the loop so the minimap is a ring. */
function buildMinimap(segments) {
  const totalCurve = segments.reduce((sum, s) => sum + s.curve, 0);
  const turn = totalCurve === 0 ? 0 : (Math.PI * 2) / Math.abs(totalCurve);
  const sign = totalCurve >= 0 ? 1 : -1;
  let heading = 0;
  let x = 0;
  let y = 0;
  const raw = [{ x: 0, y: 0 }];
  for (const s of segments) {
    heading += s.curve * turn * sign;
    x += Math.sin(heading) * SEGMENT_LENGTH;
    y += Math.cos(heading) * SEGMENT_LENGTH;
    raw.push({ x, y });
  }
  // Distribute the closure error evenly, so the last point meets the first.
  const ex = raw[raw.length - 1].x;
  const ey = raw[raw.length - 1].y;
  const points = raw.map((p, i) => ({
    x: p.x - (ex * i) / (raw.length - 1),
    y: p.y - (ey * i) / (raw.length - 1),
  }));
  return points;
}

export function buildTrack(random) {
  const segments = [];
  for (const [count, curve, dy] of SECTIONS) {
    addRoad(segments, 6, count - 12, 6, curve, dy * count);
  }
  // Roadside dressing: deterministic by index, jittered by the seeded random.
  for (const rule of DRESSING) {
    for (let i = rule.every; i < segments.length; i += rule.every) {
      const jitter = (random() - 0.5) * 0.4;
      segments[i].sprites.push({ offset: rule.offset + jitter, kind: rule.kind });
    }
  }
  const trackLength = segments.length * SEGMENT_LENGTH;
  return {
    segments,
    trackLength,
    minimap: buildMinimap(segments),
    /** The segment the start/finish gantry stands on. */
    startSegment: 0,
  };
}

/** The segment a distance z along the circuit lives in (the track wraps). */
export function findSegment(track, z) {
  const index = Math.floor(z / SEGMENT_LENGTH) % track.segments.length;
  return track.segments[(index + track.segments.length) % track.segments.length];
}
