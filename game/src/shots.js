// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh race for a fixed time, steered by a simple autopilot (full
// throttle, steer toward the road centre, brake for sharp bends), so the frame is what
// a short game really looks like and the same seed always gives the same frame.

import { PLAYER, SEGMENT_LENGTH, STEP } from './config.js';
import { findSegment } from './track.js';
import { PHASE_COUNTDOWN, PHASE_RACING, PHASE_RESULTS } from './race.js';
import { SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 38;
const END_LIMIT_SECONDS = 900;

/** Steer toward the centre of the road ahead, braking for sharp bends. */
function autopilot(race, track) {
  const state = race.state;
  const ahead = findSegment(track, state.z + SEGMENT_LENGTH * 6);
  const want = -ahead.curve * 0.18;
  const target = Math.max(-0.7, Math.min(0.7, want));
  const steer = target > state.x + 0.05 ? 1 : target < state.x - 0.05 ? -1 : 0;
  const brake = Math.abs(ahead.curve) > 4 && state.speed > PLAYER.maxSpeed * 0.55;
  return { steer, throttle: !brake, brake, confirm: false, pause: false, mute: false };
}

/** Run the race forward until the countdown ends and the race is really running. */
function runCountdown(race) {
  let guard = 0;
  while (race.state.phase === PHASE_COUNTDOWN && guard < 600) {
    race.step({ steer: 0, throttle: false, brake: false, confirm: false, pause: false, mute: false });
    guard += 1;
  }
}

function driveFor(race, track, seconds) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.state.phase !== PHASE_RACING) break;
    race.step(autopilot(race, track));
  }
}

/**
 * Set `race` to the named scene (start, play or end; any other name is start) and
 * return the screen to draw over it and the best total time to show.
 */
export function stageShot(name, race, track) {
  race.reset();
  if (name !== 'play' && name !== 'end') {
    // Title over the start line: the grid ahead, the gantry overhead, dusk behind.
    for (let i = 0; i < START_SECONDS / STEP; i += 1) {
      race.step({ steer: 0, throttle: false, brake: false, confirm: false, pause: false, mute: false });
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }
  race.startCountdown();
  runCountdown(race);
  if (name === 'play') {
    driveFor(race, track, PLAY_SECONDS);
    return { screen: race.state.phase === PHASE_RACING ? SCREEN_PLAY : SCREEN_OVER, best: 0 };
  }
  // End: drive the whole race. The autopilot is quick enough to finish all 3 laps.
  let guard = 0;
  while (race.state.phase === PHASE_RACING && guard < END_LIMIT_SECONDS / STEP) {
    race.step(autopilot(race, track));
    guard += 1;
  }
  const over = race.state.phase === PHASE_RESULTS;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: race.state.totalTime || 0 };
}

export { SCREEN_COUNTDOWN };
