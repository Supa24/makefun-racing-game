// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The race moves between title, countdown, racing, paused and results.
//
// ?seed=N fixes the track dressing and the rivals. ?shot=start|play|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, PLAYER, STEP } from './config.js';
import { createRandom } from './random.js';
import { buildTrack } from './track.js';
import { createTraffic } from './traffic.js';
import { createRace, EVENT_BUMP, EVENT_COUNT, EVENT_FINISH, EVENT_LAP, PHASE_COUNTDOWN, PHASE_PAUSED, PHASE_RACING, PHASE_RESULTS, PHASE_TITLE } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const track = buildTrack(random);
const rivals = createTraffic(track, random);
const race = createRace(track, rivals);
const renderer = createRenderer(canvas, track);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function screenFor(phase) {
  if (phase === PHASE_TITLE) return SCREEN_TITLE;
  if (phase === PHASE_COUNTDOWN) return SCREEN_COUNTDOWN;
  if (phase === PHASE_RESULTS) return SCREEN_OVER;
  if (phase === PHASE_PAUSED) return SCREEN_PAUSED;
  return SCREEN_PLAY;
}

function runShot(name) {
  const scene = stageShot(name, race, track);
  let painted = 0;
  function paint() {
    renderer.draw(race.state, scene.screen, scene.best, 0);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotInfo = { screen: scene.screen, lap: race.state.lap, position: race.state.position, speed: Math.round(race.state.speed) };
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let paused = false;
  let lastCountdownStep = -1;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function handleEvents(events) {
    if (events & EVENT_BUMP) audio.thud();
    if (events & EVENT_LAP) {
      audio.lapJingle();
      announce(`Lap ${race.state.lap}.`);
    }
    if (events & EVENT_FINISH) {
      audio.lapJingle();
      if (race.state.totalTime < best || best === 0) {
        best = race.state.totalTime;
        saveBest(best);
      }
      announce(`Finished ${race.state.position}. Total time ${race.state.totalTime.toFixed(1)} seconds.`);
    }
    if (events & EVENT_COUNT) {
      audio.beep(race.state.phase === PHASE_RACING);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) audio.unlock();
    if (actions & ACTION_PAUSE && (race.state.phase === PHASE_RACING || race.state.phase === PHASE_PAUSED)) {
      paused = !paused;
      race.state.phase = paused ? PHASE_PAUSED : PHASE_RACING;
      announce(paused ? 'Paused.' : 'Racing.');
    }

    const control = {
      steer: input.steer(),
      throttle: input.throttle(),
      brake: input.brake(),
      confirm: Boolean(actions & ACTION_CONFIRM),
      pause: false,
      mute: false,
    };

    if (race.state.phase === PHASE_COUNTDOWN && race.state.countdownStep !== lastCountdownStep) {
      lastCountdownStep = race.state.countdownStep;
      if (lastCountdownStep > 0) audio.beep(false);
    }

    let events = 0;
    if (!paused) {
      while (accumulator >= STEP) {
        events |= race.step(control, STEP);
        accumulator -= STEP;
        control.confirm = false;
      }
    } else {
      accumulator = 0;
    }
    handleEvents(events);

    audio.setSpeed(race.state.speed / PLAYER.maxSpeed, race.state.phase === PHASE_RACING);
    audio.setSkid(race.state.skidding && race.state.phase === PHASE_RACING);
    renderer.draw(race.state, screenFor(race.state.phase), best, control.steer);
  }

  // Leaving the tab pauses a running race rather than letting it run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && race.state.phase === PHASE_RACING) {
      paused = true;
      race.state.phase = PHASE_PAUSED;
      announce('Paused.');
    }
  });

  announce('Dusklight Harbour GP. Press Space or click to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
