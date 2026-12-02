// Drawing only: the race state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. Classic pseudo-3D: the road is
// projected segment by segment from the camera behind the player, the harbour skyline
// scrolls by parallax, and the cars are vector sprites drawn into the road's scale.

import {
  CAMERA_DEPTH,
  CAMERA_HEIGHT,
  FIELD,
  FONT,
  LAPS,
  PALETTE,
  PLAYER,
  ROAD_WIDTH,
  SEGMENT_LENGTH,
} from './config.js';
import { DRAW_DISTANCE } from './config.js';
import { findSegment } from './track.js';
import { formatTime } from './race.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CENTER_X = FIELD.width / 2;
const HORIZON = FIELD.height / 2;

/** Fog: how much of the dusk haze a far segment is wrapped in. */
function fogAmount(n) {
  const t = n / DRAW_DISTANCE;
  return t * t * 0.9;
}

function lerpColor(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t);
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t);
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

export function createRenderer(canvas, track) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();
  let skyOffset = 0;

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, baseline = 'alphabetic') {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline;
    context.fillText(value, x, y);
  }

  function polygon(x1, y1, x2, y2, x3, y3, x4, y4, color) {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.lineTo(x3, y3);
    context.lineTo(x4, y4);
    context.closePath();
    context.fill();
  }

  function project(point, cameraX, cameraY, cameraZ) {
    point.camera.x = point.world.x - cameraX;
    point.camera.y = point.world.y - cameraY;
    point.camera.z = point.world.z - cameraZ;
    point.screen.scale = CAMERA_DEPTH / point.camera.z;
    point.screen.x = Math.round(CENTER_X + point.screen.scale * point.camera.x * CENTER_X);
    point.screen.y = Math.round(HORIZON - point.screen.scale * point.camera.y * (FIELD.height / 2));
    point.screen.w = Math.round(point.screen.scale * ROAD_WIDTH * CENTER_X);
  }

  // ---- background: dusk sky, low sun, the sea, and the harbour skyline ----

  function drawSky(playerX, curveSum) {
    const grad = context.createLinearGradient(0, 0, 0, HORIZON);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.skyMid);
    grad.addColorStop(1, PALETTE.skyLow);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, HORIZON);
    // The sun sits low over the water, sliding with the bends.
    const sunX = CENTER_X + (skyOffset % FIELD.width) * 0.12 - playerX * 8;
    const sunY = HORIZON - 118;
    const glow = context.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
    glow.addColorStop(0, PALETTE.sunGlow);
    glow.addColorStop(1, 'rgba(255, 190, 90, 0)');
    context.fillStyle = glow;
    context.fillRect(sunX - 150, sunY - 150, 300, 300);
    context.fillStyle = PALETTE.sun;
    context.beginPath();
    context.arc(sunX, sunY, 42, 0, Math.PI * 2);
    context.fill();
    // Sea band with a glitter path under the sun.
    context.fillStyle = PALETTE.sea;
    context.fillRect(0, HORIZON - 26, FIELD.width, 26);
    context.fillStyle = PALETTE.seaGlint;
    context.fillRect(sunX - 26, HORIZON - 26, 52, 26);
    drawSkyline(curveSum);
  }

  function drawSkyline(curveSum) {
    // Two parallax layers of cranes, stacks and containers, drifting with the road's bends.
    skyOffset = curveSum;
    const layers = [
      { color: PALETTE.skylineFar, base: HORIZON - 26, amp: 0.05, scale: 0.7 },
      { color: PALETTE.skylineNear, base: HORIZON - 26, amp: 0.11, scale: 1 },
    ];
    for (const layer of layers) {
      const offset = ((skyOffset * layer.amp * FIELD.width) % 640 + 640) % 640;
      context.fillStyle = layer.color;
      for (let i = -1; i < 3; i += 1) {
        const x = i * 640 - offset;
        // Container stacks.
        context.fillRect(x + 20, layer.base - 46 * layer.scale, 90, 46 * layer.scale);
        context.fillRect(x + 120, layer.base - 30 * layer.scale, 70, 30 * layer.scale);
        context.fillRect(x + 200, layer.base - 58 * layer.scale, 60, 58 * layer.scale);
        // A gantry crane: legs and a jib.
        context.fillRect(x + 330, layer.base - 120 * layer.scale, 10, 120 * layer.scale);
        context.fillRect(x + 380, layer.base - 120 * layer.scale, 10, 120 * layer.scale);
        context.fillRect(x + 310, layer.base - 128 * layer.scale, 150, 9);
        context.fillRect(x + 440, layer.base - 96 * layer.scale, 6, 96 * layer.scale);
        // Warehouse block.
        context.fillRect(x + 500, layer.base - 38 * layer.scale, 120, 38 * layer.scale);
      }
    }
  }

  // ---- road ----

  function drawRoadSegment(segment, width) {
    const p1 = segment.p1.screen;
    const p2 = segment.p2.screen;
    const fog = segment.fog;
    // Grass / quayside.
    context.fillStyle = lerpColor(segment.color === 'light' ? PALETTE.grassLight : PALETTE.grassDark, PALETTE.skyLow, fog * 0.6);
    context.fillRect(0, p2.y, FIELD.width, p1.y - p2.y);
    polygon(
      p1.x - p1.w * 1.18, p1.y, p1.x - p1.w, p1.y,
      p2.x - p2.w, p2.y, p2.x - p2.w * 1.18, p2.y,
      lerpColor(segment.color === 'light' ? PALETTE.rumbleLight : PALETTE.rumbleDark, PALETTE.skyLow, fog),
    );
    polygon(
      p1.x + p1.w, p1.y, p1.x + p1.w * 1.18, p1.y,
      p2.x + p2.w * 1.18, p2.y, p2.x + p2.w, p2.y,
      lerpColor(segment.color === 'light' ? PALETTE.rumbleLight : PALETTE.rumbleDark, PALETTE.skyLow, fog),
    );
    polygon(
      p1.x - p1.w, p1.y, p1.x + p1.w, p1.y,
      p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
      lerpColor(segment.color === 'light' ? PALETTE.roadLight : PALETTE.roadDark, PALETTE.skyLow, fog),
    );
    // Lane markers.
    if (segment.color === 'light') {
      const laneW1 = p1.w * (2 / 3);
      const laneW2 = p2.w * (2 / 3);
      polygon(
        p1.x - laneW1, p1.y, p1.x - laneW1 + p1.w * 0.02, p1.y,
        p2.x - laneW2 + p2.w * 0.02, p2.y, p2.x - laneW2, p2.y,
        lerpColor(PALETTE.lane, PALETTE.skyLow, fog),
      );
      polygon(
        p1.x + laneW1 - p1.w * 0.02, p1.y, p1.x + laneW1, p1.y,
        p2.x + laneW2, p2.y, p2.x + laneW2 - p2.w * 0.02, p2.y,
        lerpColor(PALETTE.lane, PALETTE.skyLow, fog),
      );
    }
    // Start/finish gantry: a chequered banner across the road.
    if (segment.index === track.startSegment) drawGantry(p1, p2, fog);
  }

  function drawGantry(p1, p2, fog) {
    const top = p2.y - (p2.y - p1.y) * 0.1 - p2.w * 0.28;
    const h = Math.max(8, p2.w * 0.16);
    const x1 = p2.x - p2.w * 1.18;
    const x2 = p2.x + p2.w * 1.18;
    const squares = 14;
    const w = (x2 - x1) / squares;
    for (let i = 0; i < squares; i += 1) {
      context.fillStyle = i % 2 === 0 ? '#111111' : '#f5f0e6';
      context.fillRect(x1 + i * w, top, w + 1, h);
    }
    context.fillStyle = lerpColor('#1d2f57', PALETTE.skyLow, fog);
    context.font = `bold ${Math.max(10, Math.round(h * 0.55))}px ${FONT}`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText('DUSKLIGHT HARBOUR GP', (x1 + x2) / 2, top + h + Math.max(10, h * 0.6));
  }

  // ---- sprites: roadside dressing and cars, drawn far to near ----

  function drawRoadside(sprite, segment) {
    const p = segment.p1.screen;
    const scale = p.scale;
    const x = p.x + scale * sprite.offset * ROAD_WIDTH * CENTER_X;
    const y = p.y;
    const s = scale * CENTER_X;
    if (sprite.kind === 'lamp') {
      context.strokeStyle = '#20242e';
      context.lineWidth = Math.max(1, s * 0.02);
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x, y - s * 0.55);
      context.stroke();
      context.fillStyle = '#ffd166';
      context.beginPath();
      context.arc(x, y - s * 0.55, Math.max(1.5, s * 0.03), 0, Math.PI * 2);
      context.fill();
    } else if (sprite.kind === 'container') {
      const w = s * 0.42;
      const h = s * 0.2;
      context.fillStyle = segment.index % 3 === 0 ? PALETTE.containerA : segment.index % 3 === 1 ? PALETTE.containerB : PALETTE.containerC;
      context.fillRect(x - w / 2, y - h, w, h);
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.fillRect(x - w / 2, y - h, w, h * 0.2);
    } else if (sprite.kind === 'crane') {
      const h = s * 1.1;
      const w = s * 0.5;
      context.fillStyle = PALETTE.crane;
      context.fillRect(x - w * 0.08, y - h, w * 0.16, h);
      context.fillRect(x - w / 2, y - h, w, h * 0.08);
      context.fillRect(x + w * 0.3, y - h * 0.55, w * 0.06, h * 0.55);
    } else if (sprite.kind === 'buoy') {
      context.fillStyle = '#ff6b4a';
      context.beginPath();
      context.arc(x, y - s * 0.03, Math.max(1.5, s * 0.035), 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawCar(x, y, w, color, isPlayer, tilt) {
    const h = w * 0.62;
    context.save();
    context.translate(x, y);
    if (tilt) context.rotate(tilt * 0.06);
    // Shadow.
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.beginPath();
    context.ellipse(0, 0, w * 0.52, h * 0.14, 0, 0, Math.PI * 2);
    context.fill();
    // Body: rear deck, cabin, nose.
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(-w * 0.5, -h * 0.1);
    context.lineTo(-w * 0.42, -h * 0.52);
    context.lineTo(w * 0.42, -h * 0.52);
    context.lineTo(w * 0.5, -h * 0.1);
    context.lineTo(w * 0.46, 0);
    context.lineTo(-w * 0.46, 0);
    context.closePath();
    context.fill();
    // Cabin glass.
    context.fillStyle = 'rgba(20, 24, 40, 0.85)';
    context.beginPath();
    context.moveTo(-w * 0.3, -h * 0.48);
    context.lineTo(w * 0.3, -h * 0.48);
    context.lineTo(w * 0.22, -h * 0.2);
    context.lineTo(-w * 0.22, -h * 0.2);
    context.closePath();
    context.fill();
    // Racing stripe and number for the player.
    context.fillStyle = 'rgba(255,255,255,0.85)';
    context.fillRect(-w * 0.05, -h * 0.52, w * 0.1, h * 0.52);
    if (isPlayer) {
      context.fillStyle = '#1d2f57';
      context.font = `bold ${Math.max(8, Math.round(w * 0.22))}px ${FONT}`;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('7', 0, -h * 0.34);
    }
    // Tail lights.
    context.fillStyle = '#ff2e2e';
    context.fillRect(-w * 0.48, -h * 0.14, w * 0.16, h * 0.1);
    context.fillRect(w * 0.32, -h * 0.14, w * 0.16, h * 0.1);
    // Wheels.
    context.fillStyle = '#14161c';
    context.fillRect(-w * 0.52, -h * 0.32, w * 0.08, h * 0.3);
    context.fillRect(w * 0.44, -h * 0.32, w * 0.08, h * 0.3);
    context.restore();
  }

  // ---- HUD ----

  function drawHud(state, best) {
    const kmh = Math.round((state.speed / PLAYER.maxSpeed) * 320);
    // Lap and position, top left.
    text(`LAP ${Math.min(state.lap, LAPS)}/${LAPS}`, 28, 52, 30, PALETTE.text, 'left');
    const pos = state.position;
    const suffix = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
    text(`${pos}${suffix}`, 28, 104, 52, pos === 1 ? PALETTE.accent : PALETTE.text, 'left');
    text('POSITION', 28, 124, 15, PALETTE.muted, 'left');
    // Times, under the lap (after the finish, the last lap's time).
    const lapShown = state.finished
      ? state.lapTimes[state.lapTimes.length - 1]
      : state.time - state.lapStart;
    text(`LAP  ${formatTime(lapShown)}`, 28, 158, 18, PALETTE.text, 'left');
    text(`BEST ${formatTime(state.bestLap || best)}`, 28, 184, 18, PALETTE.muted, 'left');
    // Speed, big, bottom right.
    text(String(kmh), FIELD.width - 28, FIELD.height - 34, 84, PALETTE.text, 'right');
    text('KM/H', FIELD.width - 28, FIELD.height - 12, 18, PALETTE.muted, 'right');
    // Total time, bottom left.
    text(`TOTAL ${formatTime(state.time)}`, 28, FIELD.height - 24, 18, PALETTE.text, 'left');
    if (state.offRoad) text('OFF ROAD — SLOW!', FIELD.width / 2, 96, 24, PALETTE.danger, 'center');
    if (state.lapFlash > 0) {
      context.globalAlpha = Math.min(1, state.lapFlash);
      text(state.message, FIELD.width / 2, 200, 56, PALETTE.accent, 'center');
      context.globalAlpha = 1;
    }
    drawMinimap(state);
  }

  function drawMinimap(state) {
    const box = { x: FIELD.width - 232, y: 20, w: 204, h: 132 };
    context.fillStyle = 'rgba(10, 6, 24, 0.55)';
    context.fillRect(box.x, box.y, box.w, box.h);
    context.strokeStyle = 'rgba(255,255,255,0.25)';
    context.strokeRect(box.x, box.y, box.w, box.h);
    const pts = track.minimap;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const scale = Math.min((box.w - 20) / (maxX - minX || 1), (box.h - 20) / (maxY - minY || 1));
    const ox = box.x + 10 + ((box.w - 20) - (maxX - minX) * scale) / 2;
    const oy = box.y + 10 + ((box.h - 20) - (maxY - minY) * scale) / 2;
    const map = (p) => [ox + (p.x - minX) * scale, oy + (p.y - minY) * scale];
    context.strokeStyle = '#f5f0e6';
    context.lineWidth = 2;
    context.beginPath();
    for (let i = 0; i < pts.length; i += 1) {
      const [x, y] = map(pts[i]);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.closePath();
    context.stroke();
    // Start line tick.
    const [sx, sy] = map(pts[0]);
    context.strokeStyle = PALETTE.accent;
    context.lineWidth = 3;
    context.beginPath();
    context.moveTo(sx - 5, sy);
    context.lineTo(sx + 5, sy);
    context.stroke();
    // Rivals, then the player on top.
    for (const rival of state.rivals) {
      const idx = Math.floor(rival.z / SEGMENT_LENGTH);
      const [x, y] = map(pts[idx % pts.length]);
      context.fillStyle = rival.color;
      context.beginPath();
      context.arc(x, y, 3, 0, Math.PI * 2);
      context.fill();
    }
    const pIdx = Math.floor(state.z / SEGMENT_LENGTH);
    const [px, py] = map(pts[pIdx % pts.length]);
    context.fillStyle = PALETTE.player;
    context.beginPath();
    context.arc(px, py, 4.5, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#111';
    context.lineWidth = 1;
    context.stroke();
  }

  function drawPanel(title, lines, prompt, accent) {
    const width = 780;
    const height = 150 + lines.length * 34 + 70;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent || PALETTE.accent;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    text(title, FIELD.width / 2, y + 74, 46, PALETTE.text, 'center');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 132 + i * 34, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 36, 22, accent || PALETTE.accent, 'center');
  }

  // ---- the frame ----

  function draw(state, screen, best, steer) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    const baseSegment = findSegment(track, state.z);
    const basePercent = (state.z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const playerSegment = findSegment(track, state.z + SEGMENT_LENGTH);
    const playerY = playerSegment.p1.world.y;
    const playerX = state.x * ROAD_WIDTH;
    // The bends ahead drive the skyline's parallax; total them before painting the sky.
    let curveSum = 0;
    for (let i = 0; i < DRAW_DISTANCE; i += 1) {
      curveSum += track.segments[(baseSegment.index + i) % track.segments.length].curve;
    }
    let maxY = FIELD.height;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);

    drawSky(playerX, curveSum);

    // Project every segment ahead, far to near, clipping against the hills.
    const segments = track.segments;
    const n = segments.length;
    for (let i = 0; i < DRAW_DISTANCE; i += 1) {
      const segment = segments[(baseSegment.index + i) % n];
      const looped = segment.index < baseSegment.index;
      segment.fog = fogAmount(i);
      segment.clip = maxY;
      const zOffset = looped ? track.trackLength : 0;
      project(segment.p1, playerX - x, playerY + CAMERA_HEIGHT, state.z - zOffset);
      project(segment.p2, playerX - x - dx, playerY + CAMERA_HEIGHT, state.z - zOffset);
      x += dx;
      dx += segment.curve;
      if (
        segment.p1.camera.z <= CAMERA_DEPTH ||
        segment.p2.screen.y >= segment.p1.screen.y ||
        segment.p2.screen.y >= maxY
      ) {
        continue;
      }
      drawRoadSegment(segment, FIELD.width);
      maxY = segment.p2.screen.y;
    }

    // Cars and roadside dressing, far to near.
    for (let i = DRAW_DISTANCE - 1; i >= 0; i -= 1) {
      const segment = segments[(baseSegment.index + i) % n];
      if (segment.p1.camera.z <= CAMERA_DEPTH || segment.p2.screen.y >= segment.clip) continue;
      for (const sprite of segment.sprites) drawRoadside(sprite, segment);
      for (const rival of state.rivals) {
        const rIdx = Math.floor(rival.z / SEGMENT_LENGTH) % n;
        if (rIdx !== segment.index) continue;
        const p = segment.p1.screen;
        const scale = p.scale;
        const rx = p.x + scale * rival.offset * ROAD_WIDTH * CENTER_X;
        const rw = Math.max(4, p.w * 0.16);
        drawCar(rx, p.y, rw, rival.color, false, 0);
      }
    }

    // The player's car, bottom centre, leaning into the bend.
    const bounce = state.speed > 0 ? Math.sin(state.time * 31) * 1.5 * (state.speed / PLAYER.maxSpeed) : 0;
    drawCar(CENTER_X, FIELD.height - 66 + bounce, 230, PALETTE.player, true, (steer || 0) + baseSegment.curve * 0.12);

    if (screen === SCREEN_TITLE) {
      drawPanel(
        'DUSKLIGHT HARBOUR GP',
        [
          'A sunset sprint around the container port — 3 laps, 7 rivals.',
          'Steer ← → or A D · Accelerate ↑ or W · Brake ↓ or S.',
          'Stay on the tarmac — the gravel is slow. First to the gantry wins.',
          best > 0 ? `Best total time ${formatTime(best)}` : 'No finish yet — set the first time.',
        ],
        'Press Space or click to race',
      );
      return;
    }
    if (screen === SCREEN_COUNTDOWN) {
      const label = state.countdownStep > 0 ? String(state.countdownStep) : 'GO!';
      text(label, FIELD.width / 2, FIELD.height / 2 - 40, 120, state.countdownStep > 0 ? PALETTE.text : PALETTE.ok, 'center');
      drawHud(state, best);
      return;
    }
    drawHud(state, best);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The harbour waits for you.'], 'Press P to resume', PALETTE.muted);
    } else if (screen === SCREEN_OVER) {
      const lines = [
        `Finished ${state.position === 1 ? '1st' : state.position === 2 ? '2nd' : state.position === 3 ? '3rd' : `${state.position}th`} — total ${formatTime(state.totalTime)}`,
        `Best lap ${formatTime(state.bestLap)}${best > 0 && state.totalTime < best ? ' — new best!' : ''}`,
        ...state.lapTimes.map((t, i) => `Lap ${i + 1}   ${formatTime(t)}`),
      ];
      drawPanel('RACE OVER', lines, 'Press Space or click to race again', state.position === 1 ? PALETTE.ok : PALETTE.accent);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
