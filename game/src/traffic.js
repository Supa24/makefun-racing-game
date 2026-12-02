// The seven AI rivals. Each holds a lane offset, a top speed and a little personality
// (how early it brakes for a bend, how much it weaves). Rubber-banding-lite keeps the
// pack honest: a rival far behind the player gains speed, one far ahead loses a little,
// so the race stays a race without ever teleporting anyone.

import { ROAD_WIDTH, SEGMENT_LENGTH } from './config.js';
import { findSegment } from './track.js';

const RIVAL_COLORS = ['#e84a5f', '#4fc3f7', '#9b7ede', '#7ee787', '#ff8c42', '#f2f2f2', '#ff6fb5'];
const RIVAL_NAMES = ['MIRA', 'KOBO', 'SABLE', 'JUNO', 'RAFI', 'LENA', 'OTTO'];

/** How far ahead of the player a rival may sit at the start, in segments. */
const GRID_GAP = 2;

export function createTraffic(track, random) {
  const rivals = [];
  for (let i = 0; i < RIVAL_COLORS.length; i += 1) {
    const row = Math.floor(i / 2);
    const side = i % 2 === 0 ? -0.45 : 0.45;
    rivals.push({
      name: RIVAL_NAMES[i],
      color: RIVAL_COLORS[i],
      // Grid: rows ahead of the player, alternating sides.
      z: (row + 1) * GRID_GAP * SEGMENT_LENGTH,
      offset: side,
      lane: side,
      speed: 0,
      lap: 0,
      topSpeed: 0.86 + random() * 0.1,
      brakeEarly: 0.5 + random() * 0.5,
      weave: random() * Math.PI * 2,
      width: ROAD_WIDTH * 0.16,
    });
  }
  return rivals;
}

/**
 * Advance the rivals one step. `playerProgress` is the player's total distance along
 * the circuit (lap * trackLength + z); each rival's progress is its lap count plus z.
 * Returns nothing; the race module reads the rivals back out.
 */
export function stepTraffic(track, rivals, playerProgress, dt, maxSpeed) {
  for (const rival of rivals) {
    const segment = findSegment(track, rival.z);
    // Brake for bends: the sharper the curve ahead, the earlier this rival lifts.
    const ahead = findSegment(track, rival.z + SEGMENT_LENGTH * 12);
    const bend = Math.abs(ahead.curve);
    let target = maxSpeed * rival.topSpeed;
    if (bend > 2) target *= 1 - (bend - 2) * 0.09 * rival.brakeEarly;
    // Rubber-banding-lite, capped so it never looks like cheating.
    const gap = playerProgress - ((rival.lap ?? 0) * track.trackLength + rival.z);
    if (gap > 8000) target *= 1.06;
    else if (gap < -8000) target *= 0.94;
    const accel = maxSpeed / 5;
    if (rival.speed < target) rival.speed = Math.min(target, rival.speed + accel * dt);
    else rival.speed = Math.max(target, rival.speed - accel * 1.4 * dt);
    rival.z += rival.speed * dt;
    if (rival.z >= track.trackLength) {
      rival.z -= track.trackLength;
      rival.lap = (rival.lap ?? 0) + 1;
    }
    // Weave gently toward its lane, never off the road.
    rival.weave += dt * 0.7;
    const wander = Math.sin(rival.weave) * 0.12;
    rival.offset += (rival.lane + wander - rival.offset) * Math.min(1, dt * 1.5);
    rival.offset = Math.max(-0.85, Math.min(0.85, rival.offset));
  }
}

/** Reset the grid for a new race. */
export function resetTraffic(rivals) {
  for (let i = 0; i < rivals.length; i += 1) {
    const row = Math.floor(i / 2);
    rivals[i].z = (row + 1) * GRID_GAP * SEGMENT_LENGTH;
    rivals[i].offset = i % 2 === 0 ? -0.45 : 0.45;
    rivals[i].lane = rivals[i].offset;
    rivals[i].speed = 0;
    rivals[i].lap = 0;
  }
}
