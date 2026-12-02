// Race state and physics: title → countdown → racing → lap flash → results.
// The player has a distance along the circuit (z), a lateral position (x, -1..1 across
// the road), a speed, a lap and a clock. Physics per step: throttle and brake, the
// centrifugal push of a bend, steering, off-road drag, and a bump when a rival is hit.

import { LAPS, PLAYER, ROAD_WIDTH, SEGMENT_LENGTH, STEP } from './config.js';
import { findSegment } from './track.js';
import { resetTraffic, stepTraffic } from './traffic.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACING = 'racing';
export const PHASE_PAUSED = 'paused';
export const PHASE_RESULTS = 'results';

export const EVENT_NONE = 0;
export const EVENT_BUMP = 1;
export const EVENT_LAP = 2;
export const EVENT_FINISH = 4;
export const EVENT_COUNT = 8;

export function createRace(track, rivals) {
  const state = {
    phase: PHASE_TITLE,
    countdown: 0,
    countdownStep: -1,
    z: 0,
    x: 0,
    speed: 0,
    lap: 1,
    lapStart: 0,
    time: 0,
    lapTimes: [],
    bestLap: 0,
    totalTime: 0,
    position: 8,
    finished: false,
    offRoad: false,
    skidding: false,
    lapFlash: 0,
    message: '',
    rivals,
  };

  function reset() {
    state.phase = PHASE_TITLE;
    state.countdown = 0;
    state.countdownStep = -1;
    state.z = 0;
    state.x = 0;
    state.speed = 0;
    state.lap = 1;
    state.lapStart = 0;
    state.time = 0;
    state.lapTimes = [];
    state.bestLap = 0;
    state.totalTime = 0;
    state.position = 8;
    state.finished = false;
    state.offRoad = false;
    state.skidding = false;
    state.lapFlash = 0;
    state.message = '';
    resetTraffic(rivals);
  }

  function startCountdown() {
    state.phase = PHASE_COUNTDOWN;
    state.countdown = 3.6;
    state.countdownStep = 3;
    state.time = 0;
    state.lapStart = 0;
  }

  function playerProgress() {
    return (state.lap - 1) * track.trackLength + state.z;
  }

  function updatePosition() {
    const mine = playerProgress();
    let ahead = 0;
    for (const rival of rivals) {
      const theirs = rival.lap * track.trackLength + rival.z;
      if (theirs > mine) ahead += 1;
    }
    state.position = ahead + 1;
  }

  function stepRacing(steer, throttle, brake, dt) {
    const speedRatio = state.speed / PLAYER.maxSpeed;
    const playerSegment = findSegment(track, state.z + (state.speed * dt) / 2);

    // Throttle, brake, coast.
    if (throttle) state.speed += PLAYER.accel * dt;
    else if (brake) state.speed += PLAYER.brake * dt;
    else state.speed += PLAYER.decel * dt;

    // The bend pushes the car outward; steering fights it.
    const dx = dt * PLAYER.steer * speedRatio;
    const startX = state.x;
    state.x += dx * steer;
    state.x -= dx * speedRatio * playerSegment.curve * PLAYER.centrifugal;
    state.skidding = Math.abs(steer) > 0 && speedRatio > 0.55 && Math.abs(playerSegment.curve) > 2;

    // Off the tarmac: drag, and a hard cap on speed.
    state.offRoad = Math.abs(state.x) > 1;
    if (state.offRoad) {
      if (state.speed > PLAYER.offRoadLimit) state.speed += PLAYER.offRoadDecel * dt;
      state.x = Math.max(-1.6, Math.min(1.6, state.x));
    } else {
      state.x = Math.max(-1.35, Math.min(1.35, state.x));
    }
    state.speed = Math.max(0, Math.min(PLAYER.maxSpeed, state.speed));

    state.z += state.speed * dt;
    state.time += dt;
    if (state.lapFlash > 0) state.lapFlash -= dt;

    // Lap line.
    if (state.z >= track.trackLength) {
      state.z -= track.trackLength;
      const lapTime = state.time - state.lapStart;
      state.lapTimes.push(lapTime);
      if (state.bestLap === 0 || lapTime < state.bestLap) state.bestLap = lapTime;
      state.lapStart = state.time;
      if (state.lap >= LAPS) {
        state.finished = true;
        state.totalTime = state.time;
        state.phase = PHASE_RESULTS;
        return EVENT_FINISH;
      }
      state.lap += 1;
      state.lapFlash = 2.2;
      state.message = state.lap === LAPS ? 'FINAL LAP' : `LAP ${state.lap}`;
      return EVENT_LAP;
    }

    // Bump a rival: lose speed, get pushed sideways, hear the thud.
    let event = EVENT_NONE;
    for (const rival of rivals) {
      const dz = rival.z - state.z;
      const wrapped = dz > track.trackLength / 2 ? dz - track.trackLength : dz < -track.trackLength / 2 ? dz + track.trackLength : dz;
      if (Math.abs(wrapped) < SEGMENT_LENGTH * 0.9 && Math.abs(rival.offset - state.x) < 0.32) {
        if (state.speed > rival.speed) {
          state.speed = Math.max(rival.speed * 0.55, state.speed * 0.55);
          state.x = startX + (state.x >= rival.offset ? 0.25 : -0.25);
          event = EVENT_BUMP;
        }
      }
    }

    stepTraffic(track, rivals, playerProgress(), dt, PLAYER.maxSpeed);
    updatePosition();
    return event;
  }

  /**
   * One fixed step. `input` is { steer, throttle, brake, confirm, pause, mute }.
   * Returns an EVENT_* bitmask for sounds and announcements.
   */
  function step(input, dt = STEP) {
    if (state.phase === PHASE_TITLE) {
      // The title screen idles: rivals cruise the circuit behind the panel.
      stepTraffic(track, rivals, 0, dt, PLAYER.maxSpeed * 0.5);
      if (input.confirm) startCountdown();
      return EVENT_NONE;
    }
    if (state.phase === PHASE_COUNTDOWN) {
      const before = Math.ceil(state.countdown);
      state.countdown -= dt;
      const after = Math.ceil(state.countdown);
      if (before !== after && after >= 0) state.countdownStep = after;
      if (state.countdown <= 0) {
        state.phase = PHASE_RACING;
        return EVENT_COUNT;
      }
      if (before !== after) return EVENT_COUNT;
      return EVENT_NONE;
    }
    if (state.phase === PHASE_RACING) {
      return stepRacing(input.steer, input.throttle, input.brake, dt);
    }
    // Paused: the loop never steps a paused race, but never fall through either.
    if (state.phase === PHASE_PAUSED) return EVENT_NONE;
    // Results: the world keeps rolling slowly behind the panel.
    if (input.confirm) reset();
    return EVENT_NONE;
  }

  return { state, reset, step, startCountdown, playerProgress };
}

/** Format seconds as M:SS.mmm. */
export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}
