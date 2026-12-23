// Rain: some waves are wet ones. Falling rain and splashes, puddles that mirror the lamps, neon and
// sirens around them, and lightning that shows the whole horde for a moment. It only looks and sounds
// different (ambience.js has the sound); nothing plays differently.
import { VIEW_W, VIEW_H, TILE } from './config.js';
import { settings } from './settings.js';
import { glowSprite } from './lighting.js';
import { makeCanvas, mulberry32, chance, clamp, rand } from './utils.js';

const DROPS = 280;
const SPLASHES = 70;
const PUDDLES = 110; // across the whole city, about ten on screen
const REFLECT_R = 85; // how far (px) a light can be from a puddle and still show up in it
const STORM_EVERY = [9, 22]; // seconds between lightning strikes
const mod = (v, n) => ((v % n) + n) % n;

export class Weather {
  constructor(map) {
    this.map = map;
    this.forced = null; // the sandbox can turn rain on or off
    const r = mulberry32(31);
    this.drops = Array.from({ length: DROPS }, (_, i) => ({ x: r(), y: r(), near: i % 3 === 0, v: 0.85 + r() * 0.3 }));
    this.splashes = Array.from({ length: SPLASHES }, () => ({ x: 0, y: 0, t: 1, life: 0 }));
    this.shapes = Array.from({ length: 6 }, () => puddleShape(r));
    this.tints = new Map();
    this.puddles = [];
    const lamps = map.lights.filter((l) => !l.broken);
    for (let tries = 0; this.puddles.length < PUDDLES && tries < 4000; tries++) {
      // half of them near a light, where there's something to reflect
      const l = tries % 2 ? lamps[Math.floor(r() * lamps.length)] : null;
      const x = Math.round(l ? l.x + (r() - 0.5) * 110 : r() * map.pw), y = Math.round(l ? l.y + (r() - 0.3) * 90 : r() * map.ph);
      const shape = Math.floor(r() * this.shapes.length);
      if (this.fits(x, y, this.shapes[shape])) this.puddles.push({ x, y, shape });
    }
    this.reset();
  }

  // Is there room for a puddle here? Only on hard ground, clear of cars, walls and other puddles.
  fits(x, y, s) {
    const { map } = this;
    for (const dx of [-0.5, -0.25, 0, 0.25, 0.5]) for (const dy of [-0.5, 0, 0.5]) {
      const px = x + dx * s.w, py = y + dy * s.h;
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      if (!map.inBounds(tx, ty) || !map.holdsWater(map.idx(tx, ty)) || map.propAt(px, py)) return false;
    }
    return !this.puddles.some((p) => Math.abs(p.x - x) < 44 && Math.abs(p.y - y) < 20);
  }

  reset() {
    this.raining = false;
    this.left = 0; // more wet waves to come after this one
    this.seen = false; // has it rained yet this run?
    this.amount = 0; // how hard it's raining right now, 0..1
    this.wet = 0; // how wet the streets are: slower to change than the rain
    this.t = 0;
    this.strikeT = rand(...STORM_EVERY);
    this.flashT = 1; // seconds since the last strike
    this.thunderT = -1;
  }

  // Called as each wave starts. Rain comes in spells of one or two waves, more often when a boss is
  // due, and never on top of fog.
  nextWave(n, special, boss) {
    if (special === 'fog') {
      this.raining = false;
      this.left = 0;
    } else if (this.left > 0) {
      this.left--;
      this.raining = true;
    } else {
      this.raining = n >= 2 && (chance(boss ? 0.5 : 0.22) || (n >= 4 && !this.seen));
      this.left = this.raining && chance(0.5) ? 1 : 0;
    }
    if (this.raining) this.seen = true;
  }

  update(dt, game) {
    const on = settings.rain && (this.forced ?? this.raining);
    this.t += dt;
    this.amount = clamp(this.amount + (on ? 0.25 : -0.2) * dt, 0, 1);
    this.wet = clamp(this.wet + (this.amount > 0.3 ? 0.14 : -0.05) * dt, 0, 1);
    this.flashT += dt;
    if (this.amount > 0.8) {
      this.strikeT -= dt;
      if (this.strikeT <= 0) {
        this.strikeT = rand(...STORM_EVERY);
        this.flashT = 0;
        this.thunderT = rand(0.4, 1.8); // the sound takes a moment to get here
      }
    }
    if (this.thunderT > 0 && (this.thunderT -= dt) <= 0) game.sfx.play('thunder', rand(0.35, 0.65), rand(-0.5, 0.5));
    if (this.amount > 0) {
      for (const s of this.splashes) {
        s.t += dt;
        if (s.t < s.life) continue;
        s.t = 0;
        s.life = rand(0.14, 0.34);
        s.x = game.cam.x + Math.random() * VIEW_W;
        s.y = game.cam.y + Math.random() * VIEW_H;
        s.hide = this.map.isIndoors(s.x, s.y) || Math.random() > this.amount;
      }
    }
  }

  // How bright the sky is right now, 0..1: a double flicker that dies away.
  get flash() {
    const t = this.flashT;
    if (!settings.lightning || t > 0.55) return 0;
    return t < 0.07 ? 1 : t < 0.14 ? 0.25 : 0.85 * (1 - (t - 0.14) / 0.41);
  }

  // Puddles and the shine of the lights on the wet street. Drawn on the ground, under everyone's feet.
  // lights: [{ x, y, color, k }] on screen, from Game.cityLights.
  drawGround(g, cx, cy, lights) {
    if (this.wet <= 0) return;
    const M = REFLECT_R;
    lights = lights.filter((l) => !l.indoors && l.x > -M && l.y > -M && l.x < VIEW_W + M && l.y < VIEW_H + M);
    for (const p of this.puddles) {
      const s = this.shapes[p.shape];
      const x = Math.round(p.x - cx - s.w / 2), y = Math.round(p.y - cy - s.h / 2);
      if (x < -s.w || y < -s.h || x > VIEW_W || y > VIEW_H) continue;
      g.globalAlpha = 0.75 * this.wet;
      g.drawImage(s.water, x, y);
      g.globalCompositeOperation = 'lighter';
      const ripple = Math.floor(this.t * 6 + p.x) % 2;
      for (const l of lights) {
        const d = Math.hypot(l.x - (p.x - cx), l.y - (p.y - cy));
        if (d > REFLECT_R || l.k <= 0) continue;
        g.globalAlpha = Math.min(1, (1 - d / REFLECT_R) * 0.9 * l.k * this.wet);
        g.drawImage(this.tinted(p.shape, ripple, l.color), x, y);
      }
      g.globalCompositeOperation = 'source-over';
    }
    // each light also smears down the wet ground toward you
    g.globalCompositeOperation = 'lighter';
    g.imageSmoothingEnabled = true;
    for (const l of lights) {
      g.globalAlpha = Math.min(1, 0.3 * l.k * this.wet);
      g.drawImage(glowSprite(l.color), l.x - 12, l.y - 10, 24, 70);
    }
    g.imageSmoothingEnabled = false;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
  }

  tinted(shape, ripple, color) {
    const key = `${shape}${ripple}${color}`;
    let c = this.tints.get(key);
    if (!c) {
      const s = this.shapes[shape];
      const [canvas, t] = makeCanvas(s.w, s.h);
      t.drawImage(s.shine[ripple], 0, 0);
      t.globalCompositeOperation = 'source-in';
      t.fillStyle = color;
      t.fillRect(0, 0, s.w, s.h);
      this.tints.set(key, (c = canvas));
    }
    return c;
  }

  // Drawn before the darkness, so the rain shows up in the light and fades out between the lamps.
  drawRain(g, cx, cy) {
    if (this.amount <= 0) return;
    const { t, map } = this;
    g.fillStyle = '#a9bcd8';
    g.globalAlpha = 0.75;
    for (const s of this.splashes) {
      if (s.hide) continue;
      const x = Math.round(s.x - cx), y = Math.round(s.y - cy), k = s.t / s.life;
      if (k < 0.35) g.fillRect(x, y - 1, 1, 2);
      else {
        const w = k < 0.7 ? 1 : 2;
        g.fillRect(x - w, y, 1, 1);
        g.fillRect(x + w, y, 1, 1);
      }
    }
    const n = Math.round(DROPS * this.amount);
    const W = VIEW_W + 40, H = VIEW_H + 40;
    for (const near of [false, true]) {
      g.globalAlpha = near ? 0.8 : 0.5;
      const speed = near ? 430 : 330, len = near ? 5 : 3, depth = near ? 1.15 : 1;
      for (let i = 0; i < n; i++) {
        const d = this.drops[i];
        if (d.near !== near) continue;
        const x = Math.round(mod(d.x * W - t * speed * 0.2 * d.v - cx * depth, W) - 20);
        const y = Math.round(mod(d.y * H + t * speed * d.v - cy * depth, H) - 20);
        if (map.isIndoors(x + cx, y + cy)) continue;
        // slanted: the lower half sits one pixel to the left
        g.fillRect(x + 1, y, 1, len);
        g.fillRect(x, y + len, 1, len);
      }
    }
    g.globalAlpha = 1;
  }

  // The cold light of a strike, over everything.
  drawFlash(g) {
    const k = this.flash;
    if (k <= 0) return;
    g.fillStyle = `rgba(150,175,255,${0.16 * k})`;
    g.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

// A puddle: one big oval with smaller ones running into it. `water` is the dark pool with a pale rim;
// `shine` is what a light looks like in it: a soft tint and a few bright dashes, in two versions that
// swap so reflections shimmer.
function puddleShape(r) {
  const w = 26 + Math.floor(r() * 18), h = 13 + Math.floor(r() * 5);
  const [mask, m] = makeCanvas(w, h);
  const blob = (x, y, rx, ry) => {
    m.beginPath();
    m.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    m.fill();
  };
  m.fillStyle = '#fff';
  blob(w * 0.5, h * 0.5, w * 0.34, h * 0.36);
  blob(w * (0.24 + r() * 0.08), h * (0.4 + r() * 0.2), w * 0.2, h * 0.26);
  blob(w * (0.68 + r() * 0.08), h * (0.4 + r() * 0.2), w * 0.2, h * 0.28);
  // hard pixel edges: canvas ovals come out smoothed
  const px = m.getImageData(0, 0, w, h);
  for (let i = 3; i < px.data.length; i += 4) px.data[i] = px.data[i] > 127 ? 255 : 0;
  m.putImageData(px, 0, 0);

  const paint = (fn) => {
    const [c, g] = makeCanvas(w, h);
    g.drawImage(mask, 0, 0);
    g.globalCompositeOperation = 'source-atop'; // only ever inside the puddle
    fn(g);
    return c;
  };
  const water = paint((g) => {
    g.fillStyle = '#3f4f6e';
    g.fillRect(0, 0, w, h);
    // the same shape one pixel lower, darker: what's left of the first is the rim along the top
    const [dark, d] = makeCanvas(w, h);
    d.drawImage(mask, 0, 1);
    d.globalCompositeOperation = 'source-in';
    d.fillStyle = '#141d30';
    d.fillRect(0, 0, w, h);
    g.drawImage(dark, 0, 0);
  });
  const shine = [0, 1].map(() => {
    const [c, g] = makeCanvas(w, h);
    g.globalAlpha = 0.4;
    g.drawImage(mask, 0, 0);
    g.globalAlpha = 1;
    const [dashes, d] = makeCanvas(w, h);
    d.fillStyle = '#fff';
    for (let i = 0; i < 5; i++) d.fillRect(Math.floor(w * (0.2 + r() * 0.4)), 2 + Math.floor(r() * (h - 4)), 3 + Math.floor(r() * 6), 1);
    d.globalCompositeOperation = 'destination-in';
    d.drawImage(mask, 0, 0);
    g.drawImage(dashes, 0, 0);
    return c;
  });
  return { w, h, water, shine };
}
