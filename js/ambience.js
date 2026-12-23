// The city at night, under everything else: wind that swells and dies down, and now and then something
// far away (a siren, a howl, someone else's gunfire). Only while a run is going. It plays through the
// sound effects volume, so the SOUND setting and mute cover it too.
import { choice, rand } from './utils.js';

const WIND = 0.1; // loudest the wind gets on a normal wave
const FAR_EVERY = [14, 32]; // seconds between distant sounds

export class Ambience {
  constructor(sfx) {
    this.sfx = sfx;
    this.ctx = null;
    this.level = 0;
    this.farT = rand(6, 12);
  }

  // Built lazily: the AudioContext only exists after the first user gesture.
  build() {
    const ctx = (this.ctx = this.sfx.ctx);
    // a long loop, faded into itself at the seam so the repeat can't be heard
    const len = ctx.sampleRate * 6, fade = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    const raw = Float32Array.from({ length: len + fade }, () => Math.random() * 2 - 1);
    for (let i = 0; i < len; i++) {
      const k = i / fade;
      d[i] = k < 1 ? raw[i] * Math.sqrt(k) + raw[len + i] * Math.sqrt(1 - k) : raw[i];
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 380;
    band.Q.value = 0.9;
    const gust = ctx.createGain();
    gust.gain.value = 0.65;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    src.connect(band).connect(gust).connect(this.out).connect(this.sfx.fx);
    // two slow waves that never line up: gusts rise and fall, and whistle higher as they do
    for (const [hz, loud, pitch] of [[0.07, 0.22, 90], [0.19, 0.13, 50]]) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = hz;
      for (const [amount, param] of [[loud, gust.gain], [pitch, band.frequency]]) {
        const g = ctx.createGain();
        g.gain.value = amount;
        lfo.connect(g).connect(param);
      }
      lfo.start();
    }
    src.start();
  }

  update(dt, game) {
    if (!this.sfx.ctx || this.sfx.ctx.state !== 'running') return;
    if (!this.ctx) this.build();
    const playing = game.state === 'playing' || game.state === 'dying';
    const special = game.waves.special;
    let level = 0;
    if (playing) level = special === 'fog' || special === 'blackout' ? 1.6 : 1; // the city holds its breath
    else if (game.state === 'upgrade') level = 0.5;
    this.setLevel(level);

    if (game.state !== 'playing') return;
    this.farT -= dt;
    if (this.farT > 0) return;
    this.farT = rand(...FAR_EVERY);
    // no sirens with the power out
    const name = choice(special === 'blackout' ? ['farhowl', 'farcreak', 'farshots'] : ['farsiren', 'farhowl', 'farcreak', 'farshots']);
    this.sfx.play(name, rand(0.6, 1), rand(-0.8, 0.8));
  }

  setLevel(level) {
    if (level === this.level || !this.out) return;
    this.level = level;
    this.out.gain.setTargetAtTime(WIND * level, this.ctx.currentTime, level ? 1.2 : 0.25);
  }

  // The tab went to the background: no more frames will come to fade it, so do it now.
  hush() {
    this.setLevel(0);
  }
}
