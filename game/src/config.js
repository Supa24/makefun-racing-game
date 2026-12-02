// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Laps in a race. */
export const LAPS = 3;

/** One road segment is 200 world units long; the road is 2000 wide, three lanes. */
export const SEGMENT_LENGTH = 200;
export const ROAD_WIDTH = 2000;
export const RUMBLE_LENGTH = 3;
export const LANES = 3;

/** How far ahead the camera looks, in segments. */
export const DRAW_DISTANCE = 180;

/** Camera height above the road, and the depth that sets the field of view. */
export const CAMERA_HEIGHT = 1050;
export const CAMERA_DEPTH = 0.84;

/** Player physics, in world units per second. */
export const PLAYER = {
  /** Top speed: one segment per step, about 320 km/h on the HUD. */
  maxSpeed: SEGMENT_LENGTH / STEP,
  accel: SEGMENT_LENGTH / STEP / 4.2,
  brake: -SEGMENT_LENGTH / STEP / 1.1,
  decel: -SEGMENT_LENGTH / STEP / 6,
  offRoadDecel: -SEGMENT_LENGTH / STEP / 1.4,
  offRoadLimit: SEGMENT_LENGTH / STEP / 3.4,
  /** Centrifugal push at full speed, in lateral units per second. */
  centrifugal: 0.31,
  /** Steering rate at speed, in lateral units per second. */
  steer: 2.6,
};

/** The starting grid: 8 cars, two columns, the player last. */
export const FIELD_SIZE = 8;

export const PALETTE = {
  backdrop: '#1a1030',
  // Dusk sky: deep violet at the top, burning orange at the horizon.
  skyTop: '#2b1055',
  skyMid: '#7b2d8b',
  skyLow: '#ff7e3d',
  sun: '#ffd166',
  sunGlow: 'rgba(255, 190, 90, 0.35)',
  sea: '#1d2f57',
  seaGlint: '#e8833a',
  // Harbour skyline silhouettes.
  skylineFar: '#3a1c5e',
  skylineNear: '#241040',
  crane: '#170a2e',
  containerA: '#c94f3d',
  containerB: '#3d7ea6',
  containerC: '#d9a441',
  // Road.
  roadLight: '#4a4a58',
  roadDark: '#43434f',
  grassLight: '#2e4a3a',
  grassDark: '#2a4436',
  rumbleLight: '#e8e4da',
  rumbleDark: '#b3372e',
  lane: '#e8e4da',
  edge: '#f5f0e6',
  // Cars.
  player: '#ffcf3d',
  playerDark: '#e0a800',
  text: '#fff6e8',
  muted: '#cbb8e8',
  panel: 'rgba(24, 10, 46, 0.88)',
  accent: '#ffd166',
  danger: '#ff5a4e',
  ok: '#7ee787',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'dusklight-harbour-gp.best';
