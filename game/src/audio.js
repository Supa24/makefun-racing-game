// All sound is synthesized with WebAudio: no audio files. An engine hum whose pitch
// follows speed, a tiny bass loop for the harbour-night drive, and one-shot beeps,
// skids and thuds. Created lazily on the first user gesture (browsers block audio
// before that) and silent in screenshot mode.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let bassTimer = null;
  let muted = false;
  let skidNode = null;

  const BASS_LINE = [55, 0, 55, 65.41, 55, 0, 49, 58.27]; // A1 C2 G1 Bb1, one bar
  const BEAT = 0.21; // seconds per bass step, ~140 bpm in eighths

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      return true;
    } catch {
      return false;
    }
  }

  function tone(freq, seconds, type, volume, when = 0) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + seconds + 0.02);
  }

  function startBass() {
    if (bassTimer !== null || !ctx) return;
    let step = 0;
    const tick = () => {
      if (muted) return;
      const freq = BASS_LINE[step % BASS_LINE.length];
      if (freq > 0) tone(freq, BEAT * 0.95, 'triangle', 0.16);
      step += 1;
    };
    tick();
    bassTimer = window.setInterval(tick, BEAT * 1000);
  }

  function startSkid() {
    if (!ctx || skidNode || muted) return;
    const length = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 800;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start();
    skidNode = { source, gain };
  }

  function stopSkid() {
    if (!skidNode) return;
    try {
      skidNode.source.stop();
    } catch {
      // Already stopped.
    }
    skidNode = null;
  }

  return {
    /** Call from a user gesture; starts the engine hum and the bass loop. */
    unlock() {
      if (!ensure()) return;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      startBass();
    },
    /** Engine pitch and loudness follow the speed ratio 0..1. */
    setSpeed(ratio, racing) {
      if (!ctx || muted) return;
      const target = racing ? 0.05 + ratio * 0.06 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
      engineOsc.frequency.setTargetAtTime(55 + ratio * 165, ctx.currentTime, 0.08);
    },
    beep(final) {
      if (!ensure()) return;
      tone(final ? 880 : 440, final ? 0.5 : 0.18, 'sine', 0.25);
    },
    thud() {
      if (!ensure()) return;
      tone(70, 0.25, 'sine', 0.4);
      tone(45, 0.3, 'triangle', 0.3, 0.02);
    },
    lapJingle() {
      if (!ensure()) return;
      tone(523.25, 0.12, 'sine', 0.2);
      tone(659.25, 0.12, 'sine', 0.2, 0.12);
      tone(783.99, 0.25, 'sine', 0.22, 0.24);
    },
    setSkid(on) {
      if (!ctx) return;
      if (on) startSkid();
      else stopSkid();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      if (muted) stopSkid();
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
