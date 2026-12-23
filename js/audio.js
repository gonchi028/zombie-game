// Procedural sound effects with the Web Audio API — no audio files needed.
import { storage } from './utils.js';
import { settings } from './settings.js';

const MIN_GAP = {
  pistol: 0.03, rifle: 0.03, smg: 0.025, shotgun: 0.05, minigun: 0.02, hit: 0.03, zdie: 0.04,
  groan: 0.35, buzz: 0.3, fizz: 0.1, flame: 0.09, equip: 0.1, explosion: 0.06, pickup: 0.05, hurt: 0.15, bark: 0.3, zap: 0.05, empty: 0.15, hatch: 0.08, hiss: 0.25, whisper: 0.8, tick: 0.03,
  step: 0.08, stepwood: 0.08, stepgrass: 0.08, heart: 0.3,
};

// Sounds you hear over and over get a slightly different pitch each time, so they don't drill.
const VARIED = new Set([
  'pistol', 'rifle', 'smg', 'minigun', 'shotgun', 'sniper', 'nail', 'thunk', 'rocket', 'explosion', 'hit', 'zdie', 'hurt', 'splat',
  'spit', 'bark', 'reload', 'reloaded', 'dash', 'step', 'stepwood', 'stepgrass',
]);
const VARY = 0.08; // up to 8% lower or higher

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = storage.get('ll_muted', false);
    this.last = {};
    this.pitch = 1; // of the sound being played (see VARIED)
  }

  // Must be called from a user gesture (browser autoplay policy).
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.comp = this.ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 6;
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(this.comp).connect(this.ctx.destination);
    // sound effects go through their own volume; music (music.js) joins at the master
    this.fx = this.ctx.createGain();
    this.fx.gain.value = settings.sfx;
    this.fx.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  toggleMute() {
    this.muted = !this.muted;
    storage.set('ll_muted', this.muted);
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  // Sound effects volume from the Settings screen (0..1).
  setVolume(v) {
    if (this.fx) this.fx.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  // --- building blocks
  _noise(t, dur, vol, type, freq, q = 1, endFreq) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq * this.pitch, t);
    if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq * this.pitch, t + dur);
    f.Q.value = q;
    const gn = c.createGain();
    gn.gain.setValueAtTime(vol, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(gn).connect(this.out);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  _tone(t, dur, vol, type, f0, f1, attack = 0.002) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0 * this.pitch, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1 * this.pitch), t + dur);
    const gn = c.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(vol, t + attack);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // Everything played after this in the same recipe sounds far away.
  _far(freq) {
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    f.connect(this.out);
    this.out = f;
  }

  // vol 0..1, pan -1..1
  play(name, vol = 1, pan = 0) {
    if (!this.ctx || this.muted || vol <= 0.02) return;
    const now = this.ctx.currentTime;
    const gap = MIN_GAP[name] ?? 0.02;
    if (this.last[name] && now - this.last[name] < gap) return;
    this.last[name] = now;

    const panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    const bus = this.ctx.createGain();
    bus.gain.value = vol;
    if (panner) {
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      bus.connect(panner).connect(this.fx);
    } else bus.connect(this.fx);
    this.out = bus;
    const t = now + 0.005;
    const r = Math.random;
    this.pitch = VARIED.has(name) ? 1 + (r() * 2 - 1) * VARY : 1;

    switch (name) {
      case 'pistol':
        this._noise(t, 0.12, 0.7, 'bandpass', 1900, 0.8);
        this._tone(t, 0.08, 0.35, 'square', 190, 60);
        break;
      case 'rifle':
        this._noise(t, 0.1, 0.65, 'bandpass', 1400 + r() * 200, 0.9);
        this._tone(t, 0.07, 0.3, 'square', 150, 50);
        break;
      case 'smg':
        this._noise(t, 0.07, 0.5, 'bandpass', 2300 + r() * 300, 1);
        this._tone(t, 0.05, 0.2, 'square', 210, 80);
        break;
      case 'minigun':
        this._noise(t, 0.06, 0.45, 'bandpass', 1700 + r() * 400, 1);
        break;
      case 'shotgun':
        this._noise(t, 0.32, 1, 'lowpass', 1600, 0.7, 300);
        this._tone(t, 0.2, 0.5, 'sine', 120, 40);
        break;
      case 'rocket':
        this._noise(t, 0.45, 0.6, 'bandpass', 500, 0.8, 1400);
        this._tone(t, 0.3, 0.2, 'sawtooth', 90, 180);
        break;
      case 'explosion':
        this._noise(t, 1.0, 1.2, 'lowpass', 900, 0.6, 120);
        this._tone(t, 0.7, 0.8, 'sine', 90, 28);
        break;
      case 'hit':
        this._noise(t, 0.06, 0.8, 'bandpass', 800 + r() * 400, 1.2);
        break;
      case 'zdie':
        this._noise(t, 0.22, 0.45, 'lowpass', 700, 1, 150);
        this._tone(t, 0.2, 0.15, 'sawtooth', 180 + r() * 60, 60);
        break;
      case 'groan': {
        const f = 70 + r() * 50;
        const c = this.ctx;
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(f, t);
        o.frequency.linearRampToValueAtTime(f * 0.7, t + 0.9);
        const lfo = c.createOscillator();
        lfo.frequency.value = 7 + r() * 5;
        const lg = c.createGain();
        lg.gain.value = 6;
        lfo.connect(lg).connect(o.frequency);
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 420;
        const gn = c.createGain();
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.exponentialRampToValueAtTime(0.18, t + 0.15);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
        o.connect(lp).connect(gn).connect(this.out);
        o.start(t);
        lfo.start(t);
        o.stop(t + 1);
        lfo.stop(t + 1);
        break;
      }
      case 'hurt':
        this._tone(t, 0.18, 0.35, 'square', 320, 110);
        this._noise(t, 0.1, 0.3, 'lowpass', 900);
        break;
      case 'pickup':
        this._tone(t, 0.08, 0.2, 'square', 660);
        this._tone(t + 0.07, 0.12, 0.2, 'square', 990);
        break;
      case 'powerup':
        [523, 659, 784, 1047].forEach((f, i) => this._tone(t + i * 0.06, 0.18, 0.18, 'square', f));
        break;
      case 'reload':
        this._noise(t, 0.03, 0.4, 'highpass', 3000);
        this._noise(t + 0.12, 0.04, 0.45, 'highpass', 2500);
        break;
      case 'reloaded': // the magazine locks in and the bolt snaps home: ready to fire
        this._noise(t, 0.025, 0.8, 'highpass', 2200);
        this._tone(t, 0.04, 0.22, 'square', 900, 520);
        this._noise(t + 0.07, 0.04, 1.1, 'bandpass', 1500, 1.4);
        break;
      case 'step': // asphalt and pavement
        this._noise(t, 0.05, 0.6, 'lowpass', 520, 0.8, 180);
        this._noise(t + 0.01, 0.03, 0.09, 'highpass', 3000);
        break;
      case 'stepwood': // indoors
        this._tone(t, 0.06, 0.14, 'triangle', 170, 90);
        this._noise(t, 0.04, 0.35, 'lowpass', 700, 0.8, 250);
        break;
      case 'stepgrass':
        this._noise(t, 0.09, 0.22, 'bandpass', 2400, 0.6);
        break;
      case 'heart': // nearly dead: lub-dub. The higher tone is there for phones and laptops
        for (const [at, v] of [[0, 1], [0.17, 0.7]]) {
          this._tone(t + at, 0.15, 0.6 * v, 'sine', 82, 46, 0.01);
          this._tone(t + at, 0.09, 0.16 * v, 'triangle', 165, 95, 0.01);
        }
        break;
      // ---- far away in the city (ambience.js)
      case 'farsiren': {
        this._far(900);
        const c = this.ctx, o = c.createOscillator(), lfo = c.createOscillator(), depth = c.createGain(), gn = c.createGain();
        o.type = 'triangle';
        o.frequency.value = 620;
        lfo.frequency.value = 0.28;
        depth.gain.value = 170;
        lfo.connect(depth).connect(o.frequency);
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(0.035, t + 2.5);
        gn.gain.linearRampToValueAtTime(0.0001, t + 7);
        o.connect(gn).connect(this.out);
        for (const n of [o, lfo]) {
          n.start(t);
          n.stop(t + 7.1);
        }
        break;
      }
      case 'farhowl': {
        this._far(1100);
        const c = this.ctx, o = c.createOscillator(), gn = c.createGain();
        const f = 300 + r() * 60;
        o.type = 'triangle';
        o.frequency.setValueAtTime(f, t);
        o.frequency.linearRampToValueAtTime(f * 1.6, t + 0.6);
        o.frequency.linearRampToValueAtTime(f * 1.5, t + 1.5);
        o.frequency.linearRampToValueAtTime(f * 1.05, t + 2.5);
        gn.gain.setValueAtTime(0.0001, t);
        gn.gain.linearRampToValueAtTime(0.05, t + 0.5);
        gn.gain.linearRampToValueAtTime(0.0001, t + 2.6);
        o.connect(gn).connect(this.out);
        o.start(t);
        o.stop(t + 2.7);
        break;
      }
      case 'farcreak': // metal shifting in the wind
        this._far(800);
        this._tone(t, 1.3, 0.05, 'sawtooth', 96, 71, 0.4);
        this._tone(t + 0.9, 0.9, 0.04, 'sawtooth', 118, 84, 0.3);
        break;
      case 'bossdie': // a roar that breaks apart as it falls
        this._tone(t, 1.5, 0.5, 'sawtooth', 92, 34, 0.05);
        this._tone(t, 1.5, 0.3, 'sawtooth', 139, 47, 0.05);
        for (let i = 0; i < 6; i++) this._tone(t + i * 0.22, 0.16, 0.16, 'square', 210 - i * 22, 70);
        this._noise(t, 1.5, 0.55, 'lowpass', 700, 1, 160);
        break;
      case 'hiss': // a Lurker caught in the light
        this._noise(t, 0.45, 0.5, 'bandpass', 3400, 1.2, 1900);
        this._tone(t, 0.3, 0.07, 'sawtooth', 620, 340);
        break;
      case 'whisper': // ...and one right behind you
        for (let i = 0; i < 4; i++) this._noise(t + i * 0.13 + r() * 0.04, 0.12, 0.42, 'bandpass', 1500 + r() * 1300, 3);
        break;
      case 'thunder': // a crack, then a long roll that comes and goes
        this._noise(t, 0.5, 0.9, 'lowpass', 1400, 0.6, 180);
        for (const [at, v] of [[0.12, 0.8], [0.55, 0.6], [1.1, 0.7], [1.8, 0.4]]) {
          this._noise(t + at + r() * 0.15, 0.95, v, 'lowpass', 260 + r() * 120, 0.8, 60);
        }
        this._tone(t, 1.6, 0.35, 'sine', 62, 30, 0.03);
        break;
      case 'farshots': { // someone else is still out there
        this._far(700);
        let at = 0;
        for (let i = 0, n = 2 + Math.floor(r() * 4); i < n; i++) {
          this._noise(t + at, 0.3, 0.22, 'lowpass', 900, 0.7, 200);
          at += 0.16 + r() * 0.35;
        }
        break;
      }
      case 'empty':
        this._noise(t, 0.03, 0.3, 'highpass', 4000);
        break;
      case 'dash':
        this._noise(t, 0.18, 0.35, 'bandpass', 800, 0.7, 2400);
        break;
      case 'throw':
        this._noise(t, 0.2, 0.25, 'bandpass', 600, 1, 1500);
        break;
      case 'glass':
        this._noise(t, 0.3, 0.6, 'highpass', 3500);
        this._tone(t, 0.1, 0.1, 'triangle', 2400, 1800);
        break;
      case 'fire':
        this._noise(t, 0.6, 0.5, 'lowpass', 1200, 0.5, 300);
        break;
      case 'bark':
        this._tone(t, 0.12, 0.3, 'square', 420, 200);
        this._noise(t, 0.08, 0.2, 'bandpass', 1200);
        break;
      case 'spit':
        this._noise(t, 0.18, 0.35, 'bandpass', 1300, 2);
        this._tone(t, 0.12, 0.15, 'sine', 300, 600);
        break;
      case 'splat':
        this._noise(t, 0.2, 0.4, 'lowpass', 600, 1, 200);
        break;
      case 'zap':
        this._tone(t, 0.12, 0.2, 'square', 1200 + r() * 800, 300);
        this._noise(t, 0.1, 0.25, 'highpass', 3000);
        break;
      case 'roar':
        this._tone(t, 1.3, 0.5, 'sawtooth', 70, 38, 0.1);
        this._tone(t, 1.3, 0.3, 'sawtooth', 104, 50, 0.1);
        this._noise(t, 1.2, 0.5, 'lowpass', 500, 1, 150);
        break;
      // ---- the opening cinematic
      case 'static': // radio static, with a few crackles in it
        this._noise(t, 1.1, 0.35, 'bandpass', 1800, 0.7);
        this._noise(t, 0.9, 0.2, 'highpass', 4500);
        for (let i = 0; i < 5; i++) this._noise(t + r() * 0.9, 0.03, 0.4, 'highpass', 2500);
        break;
      case 'tick': // one character of the radio caption
        this._tone(t, 0.025, 0.06, 'square', 1800 + r() * 400, 1200);
        break;
      case 'sting': // eyes open in the dark: a low swell under a sour high note
        this._tone(t, 2.6, 0.35, 'sawtooth', 55, 52, 0.6);
        this._tone(t, 2.6, 0.22, 'sawtooth', 58.3, 55, 0.6);
        this._tone(t + 0.2, 2.2, 0.08, 'sine', 1244, 1180, 0.4);
        this._noise(t, 2.4, 0.18, 'lowpass', 300, 1, 80);
        break;
      case 'click': // a flashlight switching on
        this._noise(t, 0.03, 0.6, 'highpass', 3000);
        this._tone(t, 0.04, 0.25, 'square', 2400, 1600);
        this._noise(t + 0.05, 0.02, 0.3, 'highpass', 5000);
        break;
      case 'shriek': // the Broodmother rears back to fire
        this._tone(t, 0.7, 0.22, 'sawtooth', 520, 1400, 0.05);
        this._tone(t, 0.7, 0.16, 'square', 780, 1900, 0.05);
        this._noise(t, 0.6, 0.3, 'bandpass', 2400, 3, 900);
        break;
      case 'gurgle': // something wet churning inside her
        for (let i = 0; i < 4; i++) this._tone(t + i * 0.07, 0.09, 0.2, 'sine', 140 + r() * 120, 60);
        this._noise(t, 0.4, 0.3, 'lowpass', 500, 4, 150);
        break;
      case 'hatch': // an egg sac splits open
        this._noise(t, 0.25, 0.5, 'lowpass', 900, 1, 200);
        this._tone(t + 0.04, 0.2, 0.18, 'sawtooth', 600, 1100);
        break;
      case 'slam':
        this._noise(t, 0.6, 1, 'lowpass', 400, 0.8, 60);
        this._tone(t, 0.5, 0.7, 'sine', 70, 25);
        break;
      case 'wave':
        this._tone(t, 1.6, 0.25, 'sawtooth', 55, 52, 0.2);
        this._tone(t, 1.6, 0.2, 'sawtooth', 82.5, 78, 0.2);
        this._tone(t + 0.4, 1.2, 0.15, 'square', 110, 104, 0.2);
        break;
      case 'clear':
        [392, 523, 659].forEach((f, i) => this._tone(t + i * 0.12, 0.35, 0.18, 'triangle', f));
        break;
      case 'flare':
        // strike + whoosh of the flare igniting
        this._noise(t, 0.08, 0.4, 'highpass', 3000);
        this._noise(t + 0.05, 0.6, 0.35, 'bandpass', 2400, 0.7, 900);
        break;
      case 'fizz':
        this._noise(t, 0.35, 0.12, 'bandpass', 3800 + r() * 1200, 1.2);
        break;
      case 'flame':
        this._noise(t, 0.16, 0.22, 'lowpass', 900, 0.8, 400);
        break;
      case 'sniper':
        this._noise(t, 0.25, 0.9, 'bandpass', 1400, 0.6);
        this._tone(t, 0.3, 0.5, 'square', 110, 35);
        this._noise(t + 0.05, 0.6, 0.2, 'lowpass', 500);
        break;
      case 'thunk':
        this._tone(t, 0.12, 0.45, 'sine', 160, 60);
        this._noise(t, 0.08, 0.3, 'lowpass', 700);
        break;
      case 'wdrop':
        [330, 440, 554].forEach((f, i) => this._tone(t + i * 0.07, 0.16, 0.14, 'square', f));
        break;
      case 'equip':
        this._noise(t, 0.05, 0.4, 'highpass', 2500);
        this._tone(t + 0.06, 0.08, 0.2, 'square', 520, 780);
        break;
      case 'nail':
        this._tone(t, 0.05, 0.25, 'square', 900, 300);
        this._noise(t, 0.05, 0.25, 'highpass', 3500);
        break;
      case 'heal':
        [523, 784, 1047].forEach((f, i) => this._tone(t + i * 0.06, 0.25, 0.14, 'sine', f));
        break;
      case 'deploy':
        this._noise(t, 0.1, 0.35, 'lowpass', 900);
        [392, 523].forEach((f, i) => this._tone(t + 0.08 + i * 0.07, 0.1, 0.16, 'square', f));
        break;
      case 'powerdown':
        // the city's power dying: a hum that sags and cuts out
        this._tone(t, 1.4, 0.3, 'sawtooth', 120, 30, 0.02);
        this._tone(t, 1.4, 0.2, 'square', 60, 18, 0.02);
        this._noise(t + 0.9, 0.25, 0.4, 'bandpass', 2500, 1.5);
        break;
      case 'ping':
        this._tone(t, 0.25, 0.12, 'sine', 1180, 1150);
        break;
      case 'pingclose':
        this._tone(t, 0.12, 0.14, 'sine', 1560, 1520);
        this._tone(t + 0.13, 0.12, 0.14, 'sine', 1560, 1520);
        break;
      case 'select':
        this._tone(t, 0.06, 0.15, 'square', 880);
        break;
      case 'buzz': // title screen power dip: mains hum sputtering, with a crackle
        for (let i = 0; i < 3; i++) this._tone(t + i * 0.07, 0.05, 0.08, 'sawtooth', 120);
        this._noise(t, 0.08, 0.12, 'highpass', 5000);
        break;
      case 'power': // breaker thrown, then the lamps hum up
        this._tone(t, 0.25, 0.5, 'sine', 90, 40);
        this._noise(t, 0.12, 0.3, 'lowpass', 600);
        this._tone(t + 0.1, 0.9, 0.05, 'sawtooth', 50, 120, 0.4);
        break;
      case 'revive':
        [440, 554, 659, 880].forEach((f, i) => this._tone(t + i * 0.08, 0.2, 0.18, 'triangle', f));
        break;
      case 'down':
        this._tone(t, 0.8, 0.3, 'triangle', 440, 110);
        break;
      case 'gameover':
        [392, 330, 262, 196].forEach((f, i) => this._tone(t + i * 0.25, 0.5, 0.22, 'triangle', f));
        break;
    }
  }
}
