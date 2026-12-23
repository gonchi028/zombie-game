// World simulation + rendering. main.js drives it; ui.js shows menus/HUD around it.
import { VIEW_W, VIEW_H, AMBIENT_DARK, FLASHLIGHT, PLAYER_COLORS, TILE } from './config.js';
import { WEAPONS, PICKUP_WEAPONS } from './data.js';
import { CityMap } from './map.js';
import { Lighting, buildCone } from './lighting.js';
import { Decals, Particles } from './particles.js';
import { Player, MAX_FLARES } from './player.js';
import { Zombie, EGG_RUNNERS } from './zombie.js';
import { WaveManager, SPECIALS } from './waves.js';
import { rollChoices } from './upgrades.js';
import { SPR } from './sprites.js';
import { drawText } from './font.js';
import { MotionTracker } from './tracker.js';
import { recordRun } from './records.js';
import { Cinematic } from './cinematic.js';
import { Weather } from './weather.js';
import { settings, shakeScale, actionKey } from './settings.js';
import { angleDiff, clamp, dist, dist2, rand, chance, choice, TAU, pixCircle, pixEllipse, pixRing, storage, weightedPick, makeCanvas } from './utils.js';

const G = 420; // gravity for thrown things
// Road flare: a held item that pulls nearby zombies off the players, then pops.
const FLARE_TIME = 6.5; // seconds it burns (including the throw)
const LURE_R = 170; // zombies this close (with line of sight) chase the flare instead
const FIRE_TICK = 0.25; // seconds between damage ticks of a Molotov's burning pool
// Weapon drops: guns that appear around the city over time.
const DROP_EVERY = [18, 30]; // seconds between drops (random in range)
const FIRST_DROP = 7; // the first one comes early so players learn about it
const MAX_DROPS = 2; // fresh drops on the map at once (guns players drop don't count)
const DROP_LIFE = 45;
const DROP_REACH = 11;
// Zombies are looked up by their feet but hit on the body. This is as far apart as those get (the
// top of the biggest boss), plus a bullet's own size.
const HIT_REACH = 28;
const ACID_FLAT = 0.6; // acid pools are ovals: this tall for their width, both drawn and to stand in
const LAMP = '#ff9a3c'; // the glow of a street lamp
const BOSS_RIM = { boss: '#ff6a4a', brood: '#a8e04a' };
const BOSS_FALL = 1.5; // seconds a dying boss staggers before it bursts
const STOP_GAP = 0.4; // at least this long between two freezes, or a busy fight would stutter
const LOW_HP = 0.3; // below this share of health, you hear your heartbeat
const OUTLINE_SIZE = 72; // scratch canvas for the survivors' outlines: fits any pose plus the longest gun
const ACID = ['#3f6a14', '#5a8a1a', '#2e4a10', '#6f9a24'];
const ACID_BLOOD = new Set(['spitter', 'bloater', 'brood', 'egg']); // zombies that bleed acid
// Title screen power dips: times (s) at which the grid toggles off, on, off, on... Always ends lit.
const DIPS = [[0, 0.07, 0.13, 0.2], [0, 0.05, 0.1, 0.16, 0.42, 0.6], [0, 0.3], [0, 0.04, 0.09, 0.5, 0.56, 0.64]];
const WAVE_FLAVOR = [
  'THEY SMELL YOU', 'STAY IN THE LIGHT', 'NO ONE IS COMING', 'KEEP MOVING', 'AIM FOR THE HEAD',
  'THE NIGHT IS LONG', 'HOLD THE LINE', 'DONT GET CORNERED',
];

// When a light dies as the power goes, 0..1.
const lampFuse = (l) => ((l.x * 7 + l.y * 13) % 97) / 97;

class SpatialGrid {
  constructor(w, h, cell) {
    this.cell = cell;
    this.cols = Math.ceil(w / cell);
    this.rows = Math.ceil(h / cell);
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }
  clear() {
    for (const c of this.cells) c.length = 0;
  }
  insert(e) {
    const cx = clamp(Math.floor(e.x / this.cell), 0, this.cols - 1);
    const cy = clamp(Math.floor(e.y / this.cell), 0, this.rows - 1);
    this.cells[cy * this.cols + cx].push(e);
  }
  query(x, y, r, out) {
    out.length = 0;
    const x0 = clamp(Math.floor((x - r) / this.cell), 0, this.cols - 1), x1 = clamp(Math.floor((x + r) / this.cell), 0, this.cols - 1);
    const y0 = clamp(Math.floor((y - r) / this.cell), 0, this.rows - 1), y1 = clamp(Math.floor((y + r) / this.cell), 0, this.rows - 1);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) for (const e of this.cells[cy * this.cols + cx]) out.push(e);
    return out;
  }
}

export class Game {
  constructor({ canvas, ui, sfx, input }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.tracker = new MotionTracker();
    this.ui = ui;
    this.sfx = sfx;
    this.input = input;
    this.map = new CityMap(7);
    this.lighting = new Lighting();
    this.weather = new Weather(this.map);
    this.decals = new Decals(this.map.pw, this.map.ph);
    this.particles = new Particles(this.decals);
    this.grid = new SpatialGrid(this.map.pw, this.map.ph, 32);
    this._sepQ = [];
    this._hitQ = [];
    [this.maskBuf, this.maskCtx] = makeCanvas(OUTLINE_SIZE, OUTLINE_SIZE);
    [this.outlineBuf, this.outlineCtx] = makeCanvas(OUTLINE_SIZE, OUTLINE_SIZE);
    this.cam = { x: this.map.spawn.x - VIEW_W / 2, y: this.map.spawn.y - VIEW_H / 2, shake: 0 };
    this.time = 0;
    this.hurtFlash = 0;
    this.slowmo = 1;
    this.best = storage.get('ll_best', { wave: 0, score: 0 });
    this.titleAsleep = true; // the "press any key" splash, until main.js calls powerOn()
    this.resetEntities();
    this.startAttract();
  }

  resetEntities() {
    this.lightsOut = 0; // blackout progress, 0..1
    this.gridDown = false; // title screen power dip
    this.fog = 0; // fog density, 0..1
    this.weather.reset();
    this.players = [];
    this.cast = []; // survivors in the opening cinematic: drawn and lit, but nobody controls them
    this.cinematic = null;
    this.zombies = [];
    this.bullets = [];
    this.enemyShots = [];
    this.throwables = [];
    this.weaponDrops = [];
    this.turrets = [];
    this.dropT = FIRST_DROP;
    this.pools = [];
    this.pickups = [];
    this.flashes = [];
    this.bolts = [];
    this.particles.list.length = 0;
    this.decals.clear();
    this.waves = new WaveManager(this);
    this.stats = { kills: 0, score: 0, time: 0, bosses: 0 };
    this.bossRef = null;
    this.falling = []; // bosses in the middle of their death scene: { z, t, next, reward }
    this.stopT = 0; // freeze left (see hitStop)
    this.stopGap = 0;
    this.slowT = 0; // slow motion left
    this.lastDowned = null;
    this.hurtFlash = 0;
    this.heartT = 0;
    this.slowmo = 1;
  }

  // ------------------------------------------------------------------ modes
  startAttract() {
    this.resetEntities();
    this.state = 'title';
    const types = ['walker', 'walker', 'walker', 'walker', 'runner', 'brute', 'dog', 'spitter'];
    for (let i = 0; i < 70; i++) {
      const idx = choice(this.map.walkable);
      this.spawnZombie(choice(types), (idx % this.map.w) * 16 + 8, Math.floor(idx / this.map.w) * 16 + 8);
    }
    for (let i = 0; i < 60; i++) {
      const idx = choice(this.map.walkable);
      this.decals.blood((idx % this.map.w) * 16 + 8, Math.floor(idx / this.map.w) * 16 + 8, rand(4, 10));
    }
    for (const z of this.zombies) z.spawnT = 0;
    this.attractT = 0;
    this.dip = null;
    this.dipT = rand(2, 4);
    if (this.titleAsleep) this.lightsOut = 1;
  }

  // Leave the "press any key" splash: the city's lights stutter back on (see updateLightAnim).
  powerOn() {
    this.titleAsleep = false;
    this.dipT = rand(4, 6);
    this.sfx.play('power', 0.7);
  }

  // The opening cinematic, then onDone (which starts the run, or goes back to the title).
  playIntro(heroes, onDone) {
    this.resetEntities();
    this.titleAsleep = false;
    this.state = 'cinematic';
    this.cinematic = new Cinematic(this, heroes, onDone);
  }

  newRun(mode, charIds, controllers) {
    this.resetEntities();
    this.mode = mode;
    this.charIds = charIds;
    this.controllers = controllers;
    this.players = charIds.map((c, i) => new Player(this, i, c, controllers[i]));
    this.state = 'playing';
    this.flowT = 0;
    this.map.computeFlow(this.players);
    this.updateCamera(0, true);
    this.waves.start(1);
    this.announceWave();
    this.ui.showHUD(this);
    this.input.flush();
  }

  restart() {
    this.newRun(this.mode, this.charIds, this.controllers);
  }

  announceWave() {
    const n = this.waves.wave;
    const boss = this.waves.isBossWave;
    const sp = SPECIALS[this.waves.special];
    if (sp) this.ui.banner(`WAVE ${n} · ${sp.name}`, sp.sub, sp.color);
    else this.ui.banner(`WAVE ${n}`, boss ? 'SOMETHING BIG IS COMING' : choice(WAVE_FLAVOR), boss ? '#ff4a3a' : '#f3e6c8');
    this.sfx.play('wave', 0.9);
    if (this.waves.special === 'blackout') this.sfx.play('powerdown', 0.9);
  }

  onWaveCleared() {
    const n = this.waves.wave;
    // special waves pay double
    const special = !!this.waves.special;
    const bonus = 100 * n * (special ? 2 : 1);
    this.stats.score += bonus;
    this.ui.banner(`WAVE ${n} CLEARED`, `+${bonus} SURVIVAL BONUS${special ? ' (x2)' : ''}`, '#8aff8a');
    this.sfx.play('clear', 0.9);
    for (const pk of this.pickups) pk.magnet = true;
  }

  openUpgrades() {
    this.state = 'upgrade';
    this.upgradeQueue = [...this.players];
    this.nextUpgradePick();
  }

  nextUpgradePick() {
    const p = this.upgradeQueue.shift();
    if (!p) {
      this.ui.hideUpgrade();
      this.startNextWave();
      return;
    }
    let rerolls = 1;
    const show = () => {
      const choices = rollChoices(p, this.waves.wave);
      const next = this.waves.preview(this.waves.wave + 1);
      this.ui.showUpgrade(p, choices, this.waves.wave, next, rerolls, (u) => {
        p.upgrades[u.id] = (p.upgrades[u.id] || 0) + 1;
        u.apply(p);
        this.sfx.play('powerup', 0.8);
        this.nextUpgradePick();
      }, () => {
        if (rerolls <= 0) return;
        rerolls--;
        this.sfx.play('select');
        show();
      });
    };
    show();
  }

  startNextWave() {
    // Fallen teammates get back up next to a survivor; everyone gets a small resupply.
    const anchor = this.players.find((p) => p.alive) || this.players[0];
    for (const p of this.players) {
      if (p.state !== 'alive') {
        p.reviveNow(0.5);
        p.x = anchor.x + rand(-10, 10);
        p.y = anchor.y + rand(-10, 10);
        this.map.resolveCircle(p);
      }
      p.addAmmo(0.35);
      p.heal(10);
    }
    this.state = 'playing';
    this.input.flush();
    this.waves.start(this.waves.wave + 1);
    this.announceWave();
  }

  playerDown(p) {
    p.goDown();
    this.lastDowned = p; // the run ends on whatever put the last survivor down
    this.sfx.play('down', 0.8);
    this.particles.text(p.x, p.y - 20, 'DOWN!', '#ff5a4e', 1.2);
    if (!this.players.some((o) => o.alive)) this.gameOver();
  }

  playerDied(p) {
    p.state = 'dead';
    if (!this.players.some((o) => o.alive)) this.gameOver();
  }

  gameOver() {
    if (this.state === 'dying' || this.state === 'gameover') return;
    this.state = 'dying';
    this.dyingT = 2.2;
    this.slowmo = 0.3;
    this.sfx.play('gameover', 0.9);
    this.ui.hideBanner();
  }

  finishGameOver() {
    this.state = 'gameover';
    const wave = this.waves.wave;
    const score = Math.floor(this.stats.score);
    const newBest = score > this.best.score;
    const cause = this.lastDowned?.downedBy || null;
    if (newBest || wave > this.best.wave) {
      this.best = { wave: Math.max(wave, this.best.wave), score: Math.max(score, this.best.score) };
      storage.set('ll_best', this.best);
    }
    recordRun({
      wave, kills: this.stats.kills, time: this.stats.time, bosses: this.stats.bosses, cause: cause?.type,
      players: this.players.map((p) => ({ id: p.char.id, kills: p.kills })),
    });
    this.ui.showGameOver({
      wave, score, kills: this.stats.kills, time: this.stats.time, best: this.best, newBest, cause,
      players: this.players,
    });
  }

  // ------------------------------------------------------------------ helpers used by entities
  sound(name, x, y, vol = 1) {
    const cx = this.cam.x + VIEW_W / 2, cy = this.cam.y + VIEW_H / 2;
    const d = dist(x, y, cx, cy);
    let v = vol * clamp(1.25 - d / 340, 0, 1);
    if (this.state === 'title') v *= 0.35;
    this.sfx.play(name, v, clamp((x - cx) / 260, -0.8, 0.8));
  }

  shake(n) {
    n *= shakeScale(); // Settings: full, low or off
    this.cam.shake = Math.min(8, Math.max(this.cam.shake, n));
  }

  // Freeze the action for a split second so a big hit lands. Follows the screen shake setting.
  hitStop(seconds, force = false) {
    if (!force && this.stopGap > 0) return;
    this.stopT = Math.max(this.stopT, seconds * shakeScale());
    this.stopGap = STOP_GAP;
  }

  // How much of a frame the world gets: nearly none in a freeze, a third in slow motion.
  worldTime(dt) {
    this.stopGap = Math.max(0, this.stopGap - dt);
    if (this.stopT > 0) {
      this.stopT -= dt;
      return dt * 0.05;
    }
    if (this.slowT > 0) {
      this.slowT -= dt;
      return dt * 0.35;
    }
    return dt;
  }

  // Phones that can: a short buzz.
  buzz(pattern) {
    if (this.ui.touch && settings.vibration) navigator.vibrate?.(pattern);
  }

  addFlash(x, y, r, life, color) {
    this.flashes.push({ x, y, r, t: life, life, color });
  }

  // `ok`: optionally, only consider players that pass this test.
  nearestPlayer(x, y, ok = null) {
    let best = null, bd = Infinity;
    for (const p of this.players) {
      if (!p.alive || (ok && !ok(p))) continue;
      const d = dist2(x, y, p.x, p.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  zombiesNear(x, y, r) {
    return this.grid.query(x, y, r, []);
  }

  spawnZombie(type, x, y, scale) {
    const z = new Zombie(this, type, x, y, scale);
    this.map.resolveCircle(z);
    this.zombies.push(z);
    const boss = z.def.boss;
    if (boss && this.state !== 'title') {
      this.bossRef = z;
      this.ui.banner(z.def.name, boss.arrives, z.type === 'brood' ? '#c8f05a' : '#ff4a3a', true);
      this.sfx.play('roar', 1);
      this.shake(5);
    }
    return z;
  }

  summonAround(boss, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      this.spawnZombie('walker', boss.x + Math.cos(a) * 22, boss.y + Math.sin(a) * 22, this.waves.scale);
    }
    this.particles.ring(boss.x, boss.y, 30, '#8aff6a');
    this.sound('roar', boss.x, boss.y, 0.6);
  }

  addBullet(o) {
    this.bullets.push({
      ...o, vx: Math.cos(o.a) * o.speed, vy: Math.sin(o.a) * o.speed, traveled: 0, hit: new Set(), dead: false,
    });
  }

  // Lob something toward where the player is aiming (or a fixed distance, if given).
  lob(p, kind, fuse, dist = null) {
    const range = dist ?? clamp(p.aimDist || 90, 30, 140);
    const tx = p.x + Math.cos(p.aim) * range, ty = p.y + Math.sin(p.aim) * range;
    const T = 0.55, z0 = 8;
    const t = {
      kind, x: p.x, y: p.y, z: z0, vx: (tx - p.x) / T, vy: (ty - p.y) / T,
      vz: (0.5 * G * T * T - z0) / T, fuse, owner: p, spin: 0, dead: false,
    };
    this.throwables.push(t);
    this.sound('throw', p.x, p.y);
    return t;
  }

  useAbility(p) {
    // the med station drops at your feet so it heals you straight away; everything else is thrown
    this.lob(p, p.char.ability, 1.15, p.char.ability === 'medstation' ? 10 : null);
  }

  throwFlare(p) {
    const t = this.lob(p, 'flare', FLARE_TIME);
    t.alive = true; // so zombies can target it like a player
    t.lure = true;
    t.hissT = 0;
    this.sound('flare', p.x, p.y);
  }

  // ------------------------------------------------------------------ weapon drops
  // Stronger guns get likelier as the waves go on.
  pickDropWeapon() {
    const wave = Math.max(1, this.waves.wave);
    const weight = (id) => {
      const tier = WEAPONS[id].tier;
      if (tier === 1) return 3;
      if (tier === 2) return wave >= 3 ? 1 + wave * 0.2 : 0.3;
      return wave >= 5 ? 0.4 + wave * 0.15 : 0;
    };
    return weightedPick(PICKUP_WEAPONS, weight);
  }

  // Somewhere walkable, a short walk (5-14 tiles) from the nearest player.
  dropSpot() {
    const { map } = this;
    for (let tries = 0; tries < 80; tries++) {
      const i = map.walkable[Math.floor(Math.random() * map.walkable.length)];
      const d = map.dist[i];
      if (!(d >= 5 && d <= 14)) continue;
      const x = (i % map.w) * TILE + 8, y = Math.floor(i / map.w) * TILE + 8;
      if (this.weaponDrops.some((w) => dist2(w.x, w.y, x, y) < 48 * 48)) continue;
      return { x, y };
    }
    return null;
  }

  spawnWeaponDrop(id, x, y, ammo = null, life = DROP_LIFE) {
    const drop = { id, x, y, ammo, t: 0, life, fresh: !ammo };
    this.weaponDrops.push(drop);
    return drop;
  }

  updateWeaponDrops(dt) {
    if (this.state === 'playing' && this.waves.state === 'fight') {
      this.dropT -= dt;
      const fresh = this.weaponDrops.filter((w) => w.fresh).length;
      if (this.dropT <= 0 && fresh < MAX_DROPS) {
        this.dropT = rand(...DROP_EVERY);
        const at = this.dropSpot();
        if (at) {
          this.spawnWeaponDrop(this.pickDropWeapon(), at.x, at.y);
          this.particles.ring(at.x, at.y, 26, '#ffb84a', 0.5);
          this.addFlash(at.x, at.y, 60, 0.4, '#ffb84a');
          this.sfx.play('wdrop', 0.6);
        }
      }
    }
    for (const p of this.players) p.nearDrop = null;
    for (const w of this.weaponDrops) {
      w.t += dt;
      if (w.t >= w.life) w.dead = true;
      if (w.dead) continue;
      for (const p of this.players) {
        if (!p.alive || dist2(p.x, p.y, w.x, w.y) > DROP_REACH * DROP_REACH) continue;
        const cur = p.weapons[1];
        // empty slot or the same gun: just grab it. A different gun waits for a button press.
        if (!cur || cur.id === w.id) this.takeDrop(p, w);
        else if (!p.nearDrop || dist2(p.x, p.y, w.x, w.y) < dist2(p.x, p.y, p.nearDrop.x, p.nearDrop.y)) p.nearDrop = w;
        if (w.dead) break;
      }
    }
    this.weaponDrops = this.weaponDrops.filter((w) => !w.dead);
  }

  takeDrop(p, w) {
    if (w.dead) return;
    w.dead = true;
    const old = p.takeWeapon(w.id, w.ammo);
    // leave the gun you swapped out on the ground (unless it's empty) so you can change your mind
    if (old && old.ammo + old.reserve > 0) {
      this.spawnWeaponDrop(old.id, p.x + rand(-4, 4), p.y + 6, { ammo: old.ammo, reserve: old.reserve }, 25);
    }
    p.nearDrop = null;
    this.sound('equip', p.x, p.y);
  }

  // ------------------------------------------------------------------ special guns
  // Tesla gun: arcs to the nearest zombie in front of the muzzle, then jumps to up to 3 more
  // (over cars, but not through walls).
  teslaShot(owner, x, y, a, dmg, range) {
    let best = null, bd = range * range;
    for (const z of this.zombiesNear(x, y, range)) {
      if (z.dead) continue;
      const dx = z.x - x, dy = z.y - z.bodyOff - y;
      const d = dx * dx + dy * dy;
      if (d >= bd) continue;
      let da = Math.atan2(dy, dx) - a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > 0.6 || !this.map.clearShot(x, y, z.x, z.aimY)) continue;
      bd = d;
      best = z;
    }
    const pts = [{ x, y }];
    if (!best) {
      // nothing to hit: a short crackle in the air
      pts.push({ x: x + Math.cos(a) * 30 + rand(-5, 5), y: y + Math.sin(a) * 30 + rand(-5, 5) });
      this.bolts.push({ pts, t: 0.08 });
      return;
    }
    const hit = new Set();
    let cur = best;
    for (let i = 0; i < 4 && cur; i++) {
      hit.add(cur.id);
      pts.push({ x: cur.x + rand(-1, 1), y: cur.y - cur.bodyOff + rand(-1, 1) });
      const from = pts[pts.length - 2];
      const dx = cur.x - from.x, dy = cur.y - from.y, dd = Math.hypot(dx, dy) || 1;
      this.damageZombie(cur, dmg * (i ? 0.7 : 1), { owner, ax: dx / dd, ay: dy / dd, knock: 30, noProc: i > 0 });
      let next = null, nd = 60 * 60;
      for (const o of this.zombiesNear(cur.x, cur.y, 60)) {
        if (o.dead || hit.has(o.id)) continue;
        const d = dist2(cur.x, cur.y, o.x, o.y);
        if (d < nd && this.map.los(cur.x, cur.y, o.x, o.y)) {
          nd = d;
          next = o;
        }
      }
      cur = next;
    }
    this.bolts.push({ pts, t: 0.12 });
    this.addFlash(best.x, best.y, 40, 0.1, '#7fd8ff');
  }

  // Grenade launcher: a lobbed shell that bounces, and blows up on a zombie or when its fuse runs out.
  launchGrenade(owner, x, y, a, def) {
    const range = clamp(owner.aimDist || 100, 40, def.range);
    const T = 0.45, z0 = 6;
    const vx = (Math.cos(a) * range) / T, vy = (Math.sin(a) * range) / T;
    this.throwables.push({
      kind: 'shell', x, y: y + 3, z: z0, vx, vy, vz: (0.5 * G * T * T - z0) / T, fuse: 0.9, owner, spin: 0, dead: false,
      boomR: def.splashR, boomDmg: def.dmg * owner.dmgMul(),
    });
  }

  // The flare a zombie should chase instead of a player, if any. Bosses can't be fooled.
  lureFor(z) {
    if (z.def.boss || z.type === 'lurker') return null; // ...and Lurkers hate the light
    let best = null, bd = LURE_R * LURE_R;
    for (const t of this.throwables) {
      if (!t.lure || t.dead) continue;
      const d = dist2(z.x, z.y, t.x, t.y);
      if (d < bd && this.map.los(z.x, z.y, t.x, t.y)) {
        bd = d;
        best = t;
      }
    }
    return best;
  }

  // Lob something from a zombie so it lands on (tx, ty) after T seconds. Acid splashes into a pool;
  // an egg turns into an egg sac where it lands.
  lobShot(z, tx, ty, T, o) {
    const z0 = o.z0 ?? 8;
    const s = {
      kind: 'acid', x: z.x, y: z.y, z: z0, vx: (tx - z.x) / T, vy: (ty - z.y) / T, vz: (0.5 * G * T * T - z0) / T,
      tx, ty, t: 0, T, poolR: 14, poolT: 3.5, dmg: 0, dead: false, from: z.type, ox: z.x, oy: z.y, ...o,
    };
    this.enemyShots.push(s);
    return s;
  }

  spitAcid(z, tgt) {
    this.lobShot(z, tgt.x + tgt.vx * 0.3, tgt.y + tgt.vy * 0.3, 0.75, { dmg: 10 * (this.waves.scale?.dmg || 1) });
    z.onSpit();
    this.sound('spit', z.x, z.y);
  }

  // One glob of a Broodmother barrage: the first goes where you're heading, the rest scatter around
  // you. They fly slowly and their landing spots are marked, so you can get out of the way.
  broodGlob(b, tgt, aimed) {
    let tx = tgt.x + tgt.vx * 0.6, ty = tgt.y + tgt.vy * 0.6;
    if (!aimed) {
      const a = rand(0, TAU), d = rand(16, 52);
      tx = tgt.x + Math.cos(a) * d;
      ty = tgt.y + Math.sin(a) * d;
    }
    this.lobShot(b, tx, ty, rand(0.95, 1.15), { z0: 20, dmg: 13 * (this.waves.scale?.dmg || 1), poolR: 12, poolT: 2.6, mark: true, big: true });
    b.onSpit();
    this.sound('spit', b.x, b.y, 0.8);
  }

  // Cornered: acid sprays out all around her and shoves everyone back.
  broodBurst(b, r) {
    b.onSlam();
    for (const p of this.players) {
      if (p.alive && dist2(b.x, b.y, p.x, p.y) < (r + p.r) ** 2) {
        p.hurt(b.dmg * 0.6, b);
        const a = Math.atan2(p.y - b.y, p.x - b.x);
        p.vx += Math.cos(a) * 230;
        p.vy += Math.sin(a) * 230;
      }
    }
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.15, 0.15), d = rand(44, 72);
      this.lobShot(b, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, rand(0.45, 0.6), { z0: 16, dmg: 10 * (this.waves.scale?.dmg || 1), poolR: 11, poolT: 2.2 });
    }
    this.particles.ring(b.x, b.y, r, '#b4ff4a', 0.4);
    this.particles.gibs(b.x, b.y - 10, 12, ACID);
    this.addFlash(b.x, b.y, 80, 0.25, '#9aff4a');
    this.shake(5);
    this.sound('splat', b.x, b.y);
    this.sound('spit', b.x, b.y);
  }

  // Lob a clutch of eggs around the Broodmother, out toward whoever she's after.
  layEggs(b, tgt, n) {
    const toward = tgt ? Math.atan2(tgt.y - b.y, tgt.x - b.x) : rand(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = toward + rand(-1.3, 1.3), d = rand(26, 60);
      this.lobShot(b, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, rand(0.5, 0.7), { kind: 'egg', z0: 18 });
    }
    b.onSlam();
    this.sound('splat', b.x, b.y, 0.7);
  }

  hatchEgg(egg) {
    egg.dead = true;
    for (let i = 0; i < EGG_RUNNERS; i++) {
      const r = this.spawnZombie('runner', egg.x + rand(-4, 4), egg.y + rand(-4, 4), this.waves.scale);
      r.spawnT = 0.2;
    }
    this.particles.gibs(egg.x, egg.y - 4, 10, ACID);
    this.decals.blood(egg.x, egg.y, 8, ACID);
    this.sound('hatch', egg.x, egg.y);
  }

  // ------------------------------------------------------------------ damage
  damageZombie(z, amount, o = {}) {
    if (z.dead) return;
    z.hp -= amount;
    z.flash = 0.06;
    z.onHit(o.ax || 0, o.ay || 0, amount);
    const kn = (o.knock || 0) * (1 - z.knockResist);
    if (kn) {
      z.kx += (o.ax || 0) * kn;
      z.ky += (o.ay || 0) * kn;
    }
    const pal = ACID_BLOOD.has(z.type) ? ACID : undefined;
    this.particles.blood(z.x, z.y - z.bodyOff, Math.atan2(o.ay || 0, o.ax || 0), o.crit ? 8 : 4, pal, 70);
    if (o.crit) this.particles.text(z.x, z.y - z.bodyOff - 10, String(Math.round(amount)), '#ffd24a', 0.6);
    this.sound('hit', z.x, z.y, 0.5);
    const owner = o.owner;
    if (owner && !o.noProc) {
      const st = owner.stats;
      if (st.ignite && chance(st.ignite)) this.ignite(z, 3, 14 * owner.dmgMul(), owner);
      if (st.frost) z.slow = 1.2 + st.frost * 0.8;
      if (st.explosive && chance(st.explosive)) this.explode(z.x, z.y - 2, 30, 26 * owner.dmgMul(), owner, { small: true });
      if (st.chain && chance(st.chain)) this.chainLightning(z, owner);
    }
    if (z.hp <= 0) this.killZombie(z, owner);
  }

  ignite(z, t, dps, owner) {
    z.burn = Math.max(z.burn, t);
    z.burnDps = Math.max(z.burnDps, dps);
    z.burnOwner = owner;
  }

  chainLightning(z, owner) {
    const pts = [{ x: z.x, y: z.y - z.bodyOff }];
    const hit = new Set([z.id]);
    let cur = z;
    for (let i = 0; i < 3; i++) {
      let best = null, bd = 75 * 75;
      for (const o of this.zombiesNear(cur.x, cur.y, 75)) {
        if (o.dead || hit.has(o.id)) continue;
        const d = dist2(cur.x, cur.y, o.x, o.y);
        if (d < bd && this.map.los(cur.x, cur.y, o.x, o.y)) {
          bd = d;
          best = o;
        }
      }
      if (!best) break;
      hit.add(best.id);
      pts.push({ x: best.x, y: best.y - best.bodyOff });
      this.damageZombie(best, 18 * owner.dmgMul(), { owner, noProc: true });
      this.ignite(best, 0, 0, owner);
      cur = best;
    }
    if (pts.length > 1) {
      this.bolts.push({ pts, t: 0.16 });
      this.addFlash(z.x, z.y, 50, 0.12, '#7fd8ff');
      this.sound('zap', z.x, z.y);
    }
  }

  // `selfDestruct`: a bloater that blew itself up next to you. It still explodes, but nobody killed
  // it, so it pays no score and drops nothing.
  killZombie(z, owner, selfDestruct = false) {
    if (z.dead) return;
    z.dead = true;
    const wave = Math.max(1, this.waves.wave);
    const counts = this.state !== 'title' && !selfDestruct;
    if (counts) {
      this.waves.killed++;
      this.stats.kills++;
      this.stats.score += z.def.score * (1 + wave * 0.1);
    }
    if (owner) {
      owner.kills++;
      if (owner.stats.lifesteal) owner.heal(owner.stats.lifesteal);
    }
    const pal = ACID_BLOOD.has(z.type) ? ACID : undefined;
    if (z.type === 'egg') {
      // popped before it hatched: just a wet burst, no body
      this.particles.gibs(z.x, z.y - 4, 8, ACID);
      this.decals.blood(z.x, z.y, 7, ACID);
      this.sound('splat', z.x, z.y, 0.7);
      return;
    }
    const boss = z.def.boss;
    this.particles.gibs(z.x, z.y - z.bodyOff, boss ? 24 : 5, pal);
    this.particles.blood(z.x, z.y - z.bodyOff, rand(0, TAU), 10, pal, 90);
    if (!boss) {
      this.decals.blood(z.x, z.y, z.r + 3, pal);
      z.ragdoll(this.particles);
      this.sound('zdie', z.x, z.y, 0.8);
      if (z.type === 'brute') this.hitStop(0.045);
    }

    if (z.type === 'bloater') {
      this.explode(z.x, z.y - 4, 44, 40 * (this.waves.scale?.dmg || 1), null, { hurtPlayers: true, acid: true, from: z.type });
    }
    if (boss) {
      // the HUD bar moves on to the next boss still standing, if any
      if (this.bossRef === z) this.bossRef = this.zombies.find((o) => o.def.boss && !o.dead) || null;
      if (this.state !== 'title') this.stats.bosses++;
      // it doesn't just drop: see updateFalling
      this.falling.push({ z, t: 0, next: 0, reward: Math.round(z.def.score * (1 + wave * 0.1)) });
      this.shake(5);
      this.hitStop(0.12, true);
      this.sound('bossdie', z.x, z.y);
      // with no Broodmother left, her unhatched eggs burst, and so do any still in the air
      if (z.type === 'brood' && !this.zombies.some((o) => o.type === 'brood' && !o.dead)) {
        for (const e of this.zombies) if (e.type === 'egg') this.killZombie(e, owner);
        for (const s of this.enemyShots) {
          if (s.kind !== 'egg' || s.dead) continue;
          s.dead = true;
          this.particles.gibs(s.x, s.y - s.z, 8, ACID);
        }
      }
      return;
    }
    if (counts) this.rollDrop(z);
  }

  // A boss's last moments: it staggers and swells while light breaks out of it, then bursts, lights up
  // the whole street and leaves its loot.
  updateFalling(dt) {
    for (const f of this.falling) {
      const { z } = f;
      f.t += dt;
      const k = Math.min(1, f.t / BOSS_FALL);
      const pal = ACID_BLOOD.has(z.type) ? ACID : undefined;
      z.flash = Math.sin(f.t * f.t * 26) > 0.4 ? 1 : 0; // blinks faster and faster
      Object.assign(z.pose, {
        ox: rand(-1, 1) * (1 + k * 2.5), oy: -k * 2, rot: Math.sin(f.t * 9) * 0.13, sx: 1 + k * 0.22 + rand(-0.03, 0.03), sy: 1 + k * 0.12 - Math.abs(Math.sin(f.t * 5)) * 0.08,
      });
      f.next -= dt;
      if (f.next <= 0 && k < 1) {
        // spurts from all over, closer and closer together
        f.next = 0.2 - k * 0.13;
        const x = z.x + rand(-z.r, z.r), y = z.y - rand(0, z.bodyOff * 2);
        this.particles.gibs(x, y, 3, pal);
        this.particles.blood(x, y, rand(0, TAU), 6, pal, 110);
        this.addFlash(x, y, 34 + k * 40, 0.14, BOSS_RIM[z.type]);
        this.shake(1.5 + k * 2.5);
        this.sound('splat', x, y, 0.5);
      }
      if (k < 1) continue;
      f.done = true;
      this.burstBoss(z, f.reward, pal);
    }
    this.falling = this.falling.filter((f) => !f.done);
  }

  burstBoss(z, reward, pal) {
    const y = z.y - z.bodyOff;
    this.explode(z.x, z.y - 8, 64, 0, null, { visualOnly: true });
    this.particles.gibs(z.x, y, 40, pal, 2);
    this.particles.blood(z.x, y, 0, 30, pal, 160);
    for (let i = 0; i < 5; i++) this.decals.blood(z.x + rand(-26, 26), z.y + rand(-16, 16), rand(8, 18), pal);
    this.particles.ring(z.x, z.y, 120, BOSS_RIM[z.type], 0.6);
    this.particles.ring(z.x, z.y, 80, '#ffffff', 0.4);
    this.addFlash(z.x, y, 300, 0.9, BOSS_RIM[z.type]);
    this.addFlash(z.x, y, 120, 0.25, '#ffe6c0');
    z.hitAx = z.facing > 0 ? -1 : 1;
    z.ragdoll(this.particles);
    this.shake(8);
    this.hitStop(0.14, true);
    if (shakeScale() > 0) this.slowT = 0.7;
    this.buzz([60, 40, 140]);
    this.sound('slam', z.x, z.y);
    this.ui.banner(z.def.boss.slain, `+${reward}`, '#ffd24a', true);
    this.spawnPickup('maxammo', z.x, z.y);
    this.spawnPickup('health', z.x + 8, z.y);
    this.spawnPickup('health', z.x - 8, z.y);
  }

  rollDrop(z) {
    const m = Math.max(1, ...this.players.map((p) => p.stats.dropMul));
    if (chance(this.flareDropChance() * m)) {
      this.spawnPickup('flare', z.x, z.y);
      return;
    }
    const r = Math.random();
    let acc = 0;
    const ammo = this.players.some((p) => p.weapons[1]) ? 0.08 : 0;
    for (const [type, p] of [['ammo', ammo], ['health', 0.03], ['rage', 0.006], ['maxammo', 0.005]]) {
      acc += p * m;
      if (r < acc) {
        this.spawnPickup(type, z.x, z.y);
        return;
      }
    }
  }

  // Flares almost never drop when things are calm and get likelier the more zombies crowd a player.
  flareDropChance() {
    if (this.pickups.some((pk) => pk.type === 'flare' && !pk.dead)) return 0;
    if (this.players.every((p) => p.flares >= MAX_FLARES)) return 0;
    let crowd = 0;
    for (const p of this.players) if (p.alive) crowd = Math.max(crowd, this.zombiesNear(p.x, p.y, 90).length);
    return Math.min(0.06, 0.002 + Math.max(0, crowd - 6) * 0.003);
  }

  spawnPickup(type, x, y) {
    this.pickups.push({ type, x, y, vx: rand(-40, 40), vy: rand(-40, 40), t: 0, life: 22, magnet: false });
  }

  explode(x, y, r, dmg, owner, o = {}) {
    const kills = this.stats.kills;
    if (!o.visualOnly) {
      for (const z of this.zombiesNear(x, y, r + 16)) {
        if (z.dead) continue;
        const dx = z.x - x, dy = z.y - z.bodyOff * 0.5 - y;
        const d = Math.hypot(dx, dy) || 1;
        if (d > r + z.r) continue;
        const f = 1 - 0.5 * Math.min(1, d / r);
        this.damageZombie(z, dmg * f, { owner, ax: dx / d, ay: dy / d, knock: 260 * f, noProc: true });
      }
      if (o.hurtPlayers) {
        for (const p of this.players) {
          if (p.alive && dist2(x, y, p.x, p.y) < (r + p.r) ** 2) p.hurt(dmg * 0.6, { x, y, from: o.from, how: 'blast' });
        }
      }
    }
    if (o.acid) {
      for (let i = 0; i < 12; i++) {
        const a = rand(0, TAU), d = rand(0, r * 0.6);
        this.particles.add({
          type: 'smoke', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: Math.cos(a) * 14, vy: Math.sin(a) * 14 - 6, drag: 1.5,
          life: rand(0.8, 1.6), size: rand(3, 5), grow: rand(6, 10), color: '#4a7a1a',
        });
      }
      this.particles.gibs(x, y, 10, ACID);
      this.particles.ring(x, y, r, '#b4ff4a');
      this.decals.blood(x, y + 4, 14, ACID);
      this.addFlash(x, y, r * 2.2, 0.3, '#9aff4a');
    } else {
      this.particles.explosion(x, y, r, !!o.small);
      this.decals.scorch(x, y + 3, r * 0.8);
      this.addFlash(x, y, r * 2.6, 0.3, '#ffa04a');
    }
    this.shake(o.small ? 2 : 6);
    // the more it takes with it, the harder it lands
    const took = this.stats.kills - kills;
    if (took >= 3) this.hitStop(Math.min(0.09, 0.03 + took * 0.01));
    else if (took && !o.small) this.hitStop(0.035);
    if (!o.small && !o.visualOnly) this.buzz(25);
    this.sound('explosion', x, y, o.small ? 0.45 : 1);
  }

  shockwave(x, y, r, dmg, owner, color = '#ffffff') {
    for (const z of this.zombiesNear(x, y, r + 12)) {
      if (z.dead) continue;
      const dx = z.x - x, dy = z.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > r + z.r) continue;
      this.damageZombie(z, dmg, { owner, ax: dx / d, ay: dy / d, knock: 280, noProc: true });
    }
    this.particles.ring(x, y, r, color, 0.35);
    this.particles.ring(x, y, r * 0.7, color, 0.25);
    this.addFlash(x, y, r * 1.8, 0.2, color);
    this.shake(3);
  }

  bossSlam(b) {
    const r = 62;
    b.onSlam();
    for (const p of this.players) {
      if (p.alive && dist2(b.x, b.y, p.x, p.y) < r * r) {
        p.hurt(b.dmg, b);
        const a = Math.atan2(p.y - b.y, p.x - b.x);
        p.vx += Math.cos(a) * 220;
        p.vy += Math.sin(a) * 220;
      }
    }
    this.particles.ring(b.x, b.y, r, '#d8c8a8', 0.4);
    this.particles.ring(b.x, b.y, r * 0.6, '#d8c8a8', 0.3);
    this.particles.smoke(b.x, b.y, 10);
    this.decals.scorch(b.x, b.y + 4, 22);
    this.shake(8);
    this.buzz(60);
    this.sound('slam', b.x, b.y);
  }

  // ------------------------------------------------------------------ main update
  update(dt) {
    this.time += dt;
    this.updateLightAnim(dt);
    switch (this.state) {
      case 'title':
        this.updateAttract(dt);
        break;
      case 'cinematic':
        this.updateCinematic(dt);
        break;
      case 'playing':
        this.updateWorld(this.worldTime(dt));
        break;
      case 'dying':
        this.dyingT -= dt;
        this.updateWorld(dt * this.slowmo);
        if (this.dyingT <= 0) this.finishGameOver();
        break;
      case 'gameover':
        this.updateWorld(dt * 0.15, true);
        break;
      case 'upgrade':
      case 'paused':
        break;
    }
    this.ui.updateHUD(this);
  }

  updateAttract(dt) {
    this.attractT += dt;
    this.updateTitlePower(dt);
    const t = this.attractT * 0.05;
    const mx = this.map.pw - VIEW_W, my = this.map.ph - VIEW_H;
    this.cam.x = mx * (0.5 + 0.42 * Math.sin(t));
    this.cam.y = my * (0.5 + 0.4 * Math.sin(t * 1.7 + 1));
    for (const z of this.zombies) z.update(dt);
    this.rebuildGrid();
    this.separate();
    this.updateFires(dt);
    this.particles.update(dt);
    this.updateFlashes(dt);
  }

  // The cinematic runs the camera and the lights; the zombies just keep shambling around it.
  updateCinematic(dt) {
    this.cinematic.update(dt);
    if (this.state !== 'cinematic') return; // it just ended and handed over
    for (const z of this.zombies) if (!z.dead) z.update(dt);
    this.zombies = this.zombies.filter((z) => !z.dead);
    this.rebuildGrid();
    this.separate();
    this.updateFires(dt);
    this.particles.update(dt);
    this.updateFlashes(dt);
  }

  // The logo and the city share one power grid: every few seconds it sputters, and the LIGHT in
  // the logo cuts out together with every lamp and neon sign while the wires buzz.
  updateTitlePower(dt) {
    let lit = !this.titleAsleep;
    if (lit) {
      if (this.dip) {
        this.dip.t += dt;
        const toggles = this.dip.times.filter((x) => x <= this.dip.t).length;
        if (toggles >= this.dip.times.length) this.dip = null;
        else lit = toggles % 2 === 0;
      } else if (this.lightsOut <= 0 && (this.dipT -= dt) <= 0) {
        this.dip = { times: choice(DIPS), t: 0 };
        this.dipT = rand(4, 9);
        this.sfx.play('buzz', 0.6);
        lit = false;
      }
      // while the lights are still coming on, the logo stutters with them
      if (this.lightsOut > 0.75 || (this.lightsOut > 0.45 && Math.random() < 0.5)) lit = false;
    }
    this.gridDown = !lit && !this.titleAsleep && this.lightsOut <= 0;
    this.ui.setLogoLit(lit);
  }

  updateWorld(dt, frozen = false) {
    if (!frozen) this.stats.time += this.state === 'playing' ? dt : 0;
    this.flowT -= dt;
    if (this.flowT <= 0) {
      this.flowT = 0.25;
      const targets = this.players.filter((p) => p.alive);
      if (targets.length) this.map.computeFlow(targets);
    }
    if (!frozen) {
      for (const p of this.players) p.update(dt);
      this.leash();
      this.updateRevives(dt);
      if (this.state === 'playing') {
        this.waves.update(dt);
        this.updateHeartbeat(dt);
      }
    }
    for (const z of this.zombies) if (!z.dead) z.update(dt);
    this.zombies = this.zombies.filter((z) => !z.dead);
    this.rebuildGrid();
    this.separate();
    this.collidePlayers();
    for (const p of this.players) this.map.keepOut(p);
    this.updateBullets(dt);
    this.updateEnemyShots(dt);
    this.updateThrowables(dt);
    this.updateTurrets(dt);
    this.updatePools(dt);
    this.updatePickups(dt);
    this.updateWeaponDrops(dt);
    this.updateFires(dt);
    this.updateFalling(dt);
    this.particles.update(dt);
    this.updateFlashes(dt);
    this.updateCamera(dt);
    this.weather.update(dt, this);
    this.tracker.update(dt, this);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
  }

  updateLightAnim(dt) {
    // blackout: lights flicker out over ~2s and come back once the wave is cleared; fog rolls in slower
    const w = this.waves;
    const live = this.state !== 'title' && (w.state === 'intro' || w.state === 'fight');
    const toward = (v, target, rate) => (v < target ? Math.min(target, v + rate * dt) : Math.max(target, v - rate * dt));
    const dark = (live && w.special === 'blackout') || (this.state === 'title' && this.titleAsleep) || !!this.cinematic?.dark;
    this.lightsOut = toward(this.lightsOut || 0, dark ? 1 : 0, 0.5);
    this.fog = toward(this.fog || 0, live && w.special === 'fog' ? 1 : 0, 0.35);
    for (const l of this.map.lights) {
      if (!l.flicker) continue;
      l.fT = (l.fT ?? rand(0, 2)) - dt;
      if (l.fT <= 0) {
        l.off = !l.off && Math.random() < 0.6;
        l.fT = l.off ? rand(0.03, 0.14) : rand(0.2, 3);
      }
    }
  }

  updateFlashes(dt) {
    for (const f of this.flashes) f.t -= dt;
    this.flashes = this.flashes.filter((f) => f.t > 0);
    for (const b of this.bolts) b.t -= dt;
    this.bolts = this.bolts.filter((b) => b.t > 0);
    this.cam.shake = Math.max(0, this.cam.shake - dt * 22);
  }

  rebuildGrid() {
    this.grid.clear();
    for (const z of this.zombies) if (!z.dead) this.grid.insert(z);
  }

  separate() {
    const q = this._sepQ;
    for (const z of this.zombies) {
      if (z.dead) continue;
      this.grid.query(z.x, z.y, z.r + 14, q);
      for (const o of q) {
        if (o.id <= z.id || o.dead) continue;
        const dx = o.x - z.x, dy = o.y - z.y;
        const rr = z.r + o.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = (rr - d) / d;
        const tm = z.mass + o.mass;
        z.x -= dx * push * (o.mass / tm);
        z.y -= dy * push * (o.mass / tm);
        o.x += dx * push * (z.mass / tm);
        o.y += dy * push * (z.mass / tm);
      }
    }
    for (const z of this.zombies) {
      this.map.resolveCircle(z);
      this.map.keepOut(z);
      if (!Number.isFinite(z.x + z.y)) z.dead = true; // never let a NaN poison the horde
    }
  }

  collidePlayers() {
    for (const p of this.players) {
      if (!p.alive) continue;
      for (const z of this.zombiesNear(p.x, p.y, 24)) {
        if (z.dead) continue;
        const dx = z.x - p.x, dy = z.y - p.y;
        const rr = p.r + z.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = (rr - d) / d;
        const zShare = z.mass >= 30 ? 0.1 : p.dashT > 0 ? 1 : 0.75; // bosses and egg sacs barely budge
        z.x += dx * push * zShare;
        z.y += dy * push * zShare;
        p.x -= dx * push * (1 - zShare);
        p.y -= dy * push * (1 - zShare);
      }
      this.map.resolveCircle(p);
    }
  }

  // Keep co-op players on the same screen.
  leash() {
    const ps = this.players.filter((p) => p.state !== 'dead');
    if (ps.length < 2) return;
    const [a, b] = ps;
    const lim = [VIEW_W - 60, VIEW_H - 56];
    for (const axis of ['x', 'y']) {
      const L = axis === 'x' ? lim[0] : lim[1];
      const d = b[axis] - a[axis];
      if (Math.abs(d) > L) {
        const e = ((Math.abs(d) - L) / 2) * Math.sign(d);
        a[axis] += e;
        b[axis] -= e;
      }
    }
    this.map.resolveCircle(a);
    this.map.resolveCircle(b);
  }

  // A heartbeat while a survivor is close to going down: faster and louder the worse it gets.
  updateHeartbeat(dt) {
    let low = 1;
    for (const p of this.players) if (p.alive) low = Math.min(low, p.hp / p.maxHp / LOW_HP);
    this.heartT = low < 1 ? this.heartT - dt : 0;
    if (low >= 1 || this.heartT > 0) return;
    this.heartT = 0.6 + low * 0.5;
    this.sfx.play('heart', 1 - low * 0.5);
  }

  updateRevives(dt) {
    for (const p of this.players) {
      if (p.state !== 'downed') continue;
      const helper = this.players.find((o) => o.alive && dist2(o.x, o.y, p.x, p.y) < 22 * 22);
      if (helper) {
        p.revive += (dt / 2.2) * helper.stats.reviveMul;
        if (p.revive >= 1) {
          p.reviveNow(0.4);
          this.particles.text(p.x, p.y - 20, 'REVIVED!', '#8aff8a', 1.2);
          this.particles.ring(p.x, p.y, 26, '#8aff8a');
          this.sfx.play('revive', 0.8);
        }
      } else p.revive = Math.max(0, p.revive - dt * 0.5);
    }
  }

  updateBullets(dt) {
    const map = this.map;
    for (const b of this.bullets) {
      const total = Math.hypot(b.vx, b.vy) * dt;
      const steps = Math.max(1, Math.ceil(total / 4));
      for (let s = 0; s < steps && !b.dead; s++) {
        const nx = b.x + (b.vx * dt) / steps, ny = b.y + (b.vy * dt) / steps;
        if (map.bulletBlocked(nx, ny)) {
          if (b.kind === 'flame') {
            b.dead = true;
            break;
          }
          if (b.kind === 'rocket') {
            this.rocketBoom(b);
            break;
          }
          if (b.ricochet > 0) {
            b.ricochet--;
            const bx = map.bulletBlocked(nx, b.y), by = map.bulletBlocked(b.x, ny);
            if (bx) b.vx = -b.vx;
            if (by) b.vy = -b.vy;
            if (!bx && !by) {
              b.vx = -b.vx;
              b.vy = -b.vy;
            }
            b.hit.clear();
            this.particles.sparks(b.x, b.y, Math.atan2(b.vy, b.vx), 3);
            continue;
          }
          this.particles.sparks(b.x, b.y, Math.atan2(-b.vy, -b.vx), 4);
          b.dead = true;
          break;
        }
        b.x = nx;
        b.y = ny;
        for (const z of this.grid.query(b.x, b.y, HIT_REACH, this._hitQ)) {
          if (z.dead || b.hit.has(z.id)) continue;
          if (dist2(b.x, b.y, z.x, z.y - z.bodyOff) < (z.r + 2.5) ** 2) {
            this.bulletHit(b, z);
            if (b.dead) break;
          }
        }
      }
      if (b.kind === 'rocket' && !b.dead) {
        this.particles.smoke(b.x, b.y, 1);
        this.particles.fire(b.x, b.y, 1, 5);
      }
      if (b.kind === 'flame' && !b.dead) {
        // flames slow down and spread out as they burn
        const k = Math.exp(-1.5 * dt);
        b.vx *= k;
        b.vy *= k;
        if (Math.random() < dt * 12) this.particles.fire(b.x, b.y, 2, 14);
        if (b.vx * b.vx + b.vy * b.vy < 25 * 25) b.dead = true;
      }
      b.traveled += total;
      if (!b.dead && b.traveled > b.range) {
        if (b.kind === 'rocket') this.rocketBoom(b);
        b.dead = true;
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  rocketBoom(b) {
    b.dead = true;
    this.explode(b.x, b.y, b.splashR, b.splash, b.owner, {});
  }

  bulletHit(b, z) {
    b.hit.add(z.id);
    if (b.kind === 'rocket') {
      this.damageZombie(z, b.dmg, { owner: b.owner, noProc: true });
      this.rocketBoom(b);
      return;
    }
    if (b.kind === 'flame') this.ignite(z, 2.5, 16 * (b.owner ? b.owner.dmgMul() : 1), b.owner);
    let dmg = b.dmg;
    let crit = false;
    if (b.owner && !b.noProc && chance(b.owner.stats.crit)) {
      dmg *= 2.5;
      crit = true;
    }
    const sp = Math.hypot(b.vx, b.vy) || 1;
    this.damageZombie(z, dmg, { owner: b.owner, ax: b.vx / sp, ay: b.vy / sp, knock: b.knock, crit, noProc: b.noProc });
    if (b.pierce > 0) {
      b.pierce--;
      if (b.kind !== 'flame') b.dmg *= 0.8;
    } else b.dead = true;
  }

  updateEnemyShots(dt) {
    for (const s of this.enemyShots) {
      if (s.dead) continue;
      s.vz -= G * dt;
      s.z += s.vz * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.t += dt;
      if (Math.random() < dt * 30) this.particles.add({ type: 'drop', x: s.x, y: s.y, z: s.z, vz: 0, gravity: 200, life: 1, color: ACID[1], stamp: true });
      let splash = s.z <= 0 || this.map.bulletBlocked(s.x, s.y);
      if (!splash && s.z < 12 && s.kind === 'acid') {
        for (const p of this.players) {
          if (p.alive && dist2(p.x, p.y, s.x, s.y) < 7 * 7) splash = true;
        }
      }
      if (!splash) continue;
      s.dead = true;
      if (s.kind === 'egg') {
        const egg = this.spawnZombie('egg', s.x, s.y, this.waves.scale);
        egg.spawnT = 0;
        this.particles.gibs(s.x, s.y, 4, ACID);
        this.sound('splat', s.x, s.y, 0.5);
        continue;
      }
      for (const p of this.players) if (p.alive && dist2(p.x, p.y, s.x, s.y) < 12 * 12) p.hurt(s.dmg, s);
      this.pools.push({ kind: 'acid', x: s.x, y: s.y, r: s.poolR, t: s.poolT, life: s.poolT, dps: s.dmg, from: s.from });
      this.particles.gibs(s.x, s.y, 6, ACID);
      this.sound('splat', s.x, s.y);
    }
    this.enemyShots = this.enemyShots.filter((s) => !s.dead);
  }

  updateThrowables(dt) {
    const map = this.map;
    for (const t of this.throwables) {
      if (t.kind !== 'flare' || t.z > 0) t.spin += dt * 14;
      t.fuse -= dt;
      t.vz -= G * dt;
      t.z += t.vz * dt;
      let nx = t.x + t.vx * dt, ny = t.y + t.vy * dt;
      let hitWall = false;
      if (map.bulletBlocked(nx, t.y)) {
        t.vx = -t.vx * 0.5;
        nx = t.x;
        hitWall = true;
      }
      if (map.bulletBlocked(t.x, ny)) {
        t.vy = -t.vy * 0.5;
        ny = t.y;
        hitWall = true;
      }
      t.x = nx;
      t.y = ny;
      if (t.kind === 'molotov') {
        if (Math.random() < dt * 40) this.particles.fire(t.x, t.y - t.z, 1, 10);
        if (t.z <= 0 || hitWall) this.shatterMolotov(t);
      } else if (t.kind === 'medstation' || t.kind === 'turret') {
        if (t.z <= 0) this.deploy(t);
      } else {
        if (t.z <= 0) {
          t.z = 0;
          t.vz = Math.abs(t.vz) > 30 ? -t.vz * 0.35 : 0;
          t.vx *= 0.55;
          t.vy *= 0.55;
        }
        if (t.kind === 'flare') this.updateFlare(t, dt);
        if (t.kind === 'shell') {
          // detonates on any zombie it touches, at any point of the arc below the top of its head
          for (const z of this.zombiesNear(t.x, t.y, 16)) {
            if (!z.dead && t.z < z.bodyOff * 2 + 6 && dist2(t.x, t.y, z.x, z.y) < (z.r + 3) ** 2) t.fuse = 0;
          }
        }
        if (t.fuse <= 0) {
          t.dead = true;
          if (t.kind === 'flare') {
            t.alive = false;
            this.explode(t.x, t.y, 46, 90 * t.owner.dmgMul(), t.owner, {});
          } else if (t.kind === 'shell') {
            this.explode(t.x, t.y, t.boomR, t.boomDmg, t.owner, { small: true });
          } else {
            const st = t.owner.stats;
            this.explode(t.x, t.y, 54 * st.abilityRadius, 120 * t.owner.dmgMul(), t.owner, {});
          }
        }
      }
    }
    this.throwables = this.throwables.filter((t) => !t.dead);
  }

  updateFlare(t, dt) {
    const tipY = t.y - t.z - 1;
    if (!t.landed && t.z === 0 && t.vz === 0) {
      t.landed = true;
      // show how far the lure reaches
      this.particles.ring(t.x, t.y, LURE_R, '#ff5a3a', 0.6);
      this.particles.ring(t.x, t.y, LURE_R * 0.6, '#ff5a3a', 0.45);
    }
    // sputter harder in the last second, as a warning before it pops
    const ending = t.fuse < 1;
    if (Math.random() < dt * (ending ? 70 : 34)) {
      this.particles.add({
        type: 'spark', x: t.x + rand(-1, 1), y: tipY, vx: rand(-35, 35), vy: rand(-70, -20), drag: 3,
        life: rand(0.15, 0.4), color: choice(['#ff5a3a', '#ff9a4a', '#fff0c8']), add: true,
      });
    }
    if (Math.random() < dt * 5) {
      this.particles.add({
        type: 'smoke', x: t.x + rand(-1, 1), y: tipY - 2, vx: rand(-5, 5), vy: rand(-16, -8), drag: 1,
        life: rand(0.8, 1.4), size: 1, grow: rand(4, 7), color: '#5a2a2e',
      });
    }
    t.hissT -= dt;
    if (t.hissT <= 0) {
      t.hissT = ending ? 0.25 : 0.7;
      this.sound('fizz', t.x, t.y, ending ? 0.8 : 0.5);
    }
  }

  // Mara's med station and Ivy's turret set up where they land.
  deploy(t) {
    t.dead = true;
    const o = t.owner;
    if (t.kind === 'medstation') {
      const r = Math.round(30 * o.stats.abilityRadius);
      this.pools.push({ kind: 'heal', x: t.x, y: t.y, r, t: 7, life: 7, hps: 12, owner: o });
      this.particles.ring(t.x, t.y, r, '#5ee0b0', 0.5);
      this.addFlash(t.x, t.y, r * 2, 0.3, '#5ee0b0');
      this.sound('heal', t.x, t.y);
    } else {
      this.turrets.push({
        x: t.x, y: t.y, t: 0, life: 10, cd: 0.4, aim: o.aim, kick: 0, range: 150 * o.stats.abilityRadius, owner: o,
      });
      this.particles.dust(t.x, t.y + 2, 6, 6);
      this.sound('deploy', t.x, t.y);
    }
  }

  // Sentry turrets: shoot the nearest zombie they can see, then fold up when their time runs out.
  updateTurrets(dt) {
    for (const tu of this.turrets) {
      tu.t += dt;
      tu.cd -= dt;
      tu.kick = Math.max(0, tu.kick - dt * 30);
      if (tu.t >= tu.life) {
        tu.dead = true;
        this.particles.smoke(tu.x, tu.y - 4, 4);
        this.sound('reload', tu.x, tu.y, 0.6);
        continue;
      }
      if (tu.cd > 0) continue;
      const gx = tu.x, gy = tu.y - 6;
      let best = null, bd = tu.range * tu.range;
      for (const z of this.zombiesNear(gx, gy, tu.range)) {
        if (z.dead) continue;
        const d = dist2(gx, gy, z.x, z.y - z.bodyOff);
        if (d < bd && this.map.clearShot(gx, gy, z.x, z.aimY)) {
          bd = d;
          best = z;
        }
      }
      if (!best) {
        tu.cd = 0.15;
        continue;
      }
      tu.aim = Math.atan2(best.aimY - gy, best.x - gx);
      const mx = gx + Math.cos(tu.aim) * 7, my = gy + Math.sin(tu.aim) * 7;
      this.addBullet({
        x: mx, y: my, a: tu.aim + rand(-0.05, 0.05), speed: 440, dmg: 9 * tu.owner.dmgMul(), range: tu.range + 20,
        pierce: 0, ricochet: 0, knock: 25, owner: tu.owner, kind: 'bullet', noProc: true,
      });
      this.particles.muzzle(mx, my, tu.aim, 0.6);
      this.addFlash(mx, my, 34, 0.05, '#ffc86a');
      this.sound('smg', tu.x, tu.y, 0.3);
      tu.kick = 2;
      tu.cd = 0.16;
    }
    this.turrets = this.turrets.filter((tu) => !tu.dead);
  }

  drawTurrets(g, cx, cy) {
    for (const tu of this.turrets) {
      if (tu.life - tu.t < 2 && Math.floor(tu.t * 8) % 2 === 0) continue; // blink before folding up
      const x = Math.round(tu.x - cx), y = Math.round(tu.y - cy);
      pixEllipse(g, x, y + 1, 5, 2, 'rgba(0,0,0,0.45)');
      g.drawImage(SPR.turretBase, x - 4, y - 4);
      g.save();
      g.translate(x, y - 6);
      g.rotate(tu.aim);
      if (Math.cos(tu.aim) < 0) g.scale(1, -1);
      g.drawImage(SPR.turretGun, -3 - Math.round(tu.kick), -2);
      g.restore();
    }
  }

  shatterMolotov(t) {
    t.dead = true;
    const st = t.owner.stats;
    const r = Math.round(34 * st.abilityRadius);
    this.pools.push({ kind: 'fire', x: t.x, y: t.y, r, t: 5.5, life: 5.5, dps: 34 * t.owner.dmgMul(), owner: t.owner });
    this.sound('glass', t.x, t.y);
    this.sound('fire', t.x, t.y);
    for (let i = 0; i < 30; i++) this.particles.fire(t.x, t.y, r * 0.6, 40);
    this.decals.scorch(t.x, t.y, r * 0.9);
    this.addFlash(t.x, t.y, r * 3, 0.3, '#ff8a2a');
  }

  updatePools(dt) {
    for (const pool of this.pools) {
      pool.t -= dt;
      if (pool.kind === 'heal') {
        if (Math.random() < dt * 10) {
          this.particles.add({
            type: 'spark', x: pool.x + rand(-pool.r, pool.r) * 0.7, y: pool.y + rand(-pool.r, pool.r) * 0.4, vy: -18, drag: 1,
            life: 0.7, color: '#8affc8', add: true,
          });
        }
        for (const p of this.players) {
          if (p.alive && dist2(p.x, p.y, pool.x, pool.y) < pool.r * pool.r) p.heal(pool.hps * dt);
        }
      } else if (pool.kind === 'fire') {
        const n = pool.r * dt * 1.6;
        for (let i = 0; i < n; i++) {
          const a = rand(0, TAU), d = Math.sqrt(Math.random()) * pool.r;
          this.particles.fire(pool.x + Math.cos(a) * d, pool.y + Math.sin(a) * d * 0.7, 1, 30);
        }
        // burns in ticks, so zombies standing in it flash and flinch like any other hit
        pool.tickT = (pool.tickT ?? 0) - dt;
        if (pool.tickT > 0) continue;
        pool.tickT += FIRE_TICK;
        for (const z of this.zombiesNear(pool.x, pool.y, pool.r + 10)) {
          if (z.dead) continue;
          const dx = z.x - pool.x, dy = z.y - pool.y;
          if (dx * dx + dy * dy < (pool.r + z.r) ** 2) {
            const d = Math.hypot(dx, dy) || 1;
            this.ignite(z, 1.5, pool.dps * 0.35, pool.owner);
            this.damageZombie(z, pool.dps * FIRE_TICK, { owner: pool.owner, ax: dx / d, ay: dy / d, noProc: true });
          }
        }
      } else {
        if (Math.random() < dt * 8) this.particles.add({ type: 'spark', x: pool.x + rand(-pool.r, pool.r) * 0.7, y: pool.y + rand(-4, 4), vy: -8, life: 0.5, color: '#9aff4a', add: true });
        for (const p of this.players) {
          // what counts is where your feet are, and only the oval you can see
          if (p.alive && dist2(p.x, (p.y + 2) / ACID_FLAT, pool.x, pool.y / ACID_FLAT) < pool.r * pool.r) p.hurt(pool.dps * 0.6, pool);
        }
      }
    }
    this.pools = this.pools.filter((p) => p.t > 0);
  }

  // Would this pickup do anything for p? If not, it's left for a teammate, or for later.
  canUse(p, type) {
    if (type === 'flare') return p.flares < MAX_FLARES;
    if (type === 'health') return p.hp < p.maxHp - 1;
    if (type === 'ammo') return !!p.weapons[1] && p.weapons[1].reserve < p.weapons[1].maxReserve();
    return true;
  }

  updatePickups(dt) {
    for (const pk of this.pickups) {
      pk.t += dt;
      const k = Math.exp(-6 * dt);
      pk.vx *= k;
      pk.vy *= k;
      const p = this.nearestPlayer(pk.x, pk.y, (o) => this.canUse(o, pk.type));
      if (p) {
        const dx = p.x - pk.x, dy = p.y - pk.y;
        const d = Math.hypot(dx, dy) || 1;
        if (pk.magnet || d < p.stats.pickupRadius * 1.8) {
          const s = pk.magnet ? 260 : 150;
          pk.vx = (dx / d) * s;
          pk.vy = (dy / d) * s;
        }
        if (d < 9) {
          this.collect(pk, p);
          continue;
        }
      }
      pk.x += pk.vx * dt;
      pk.y += pk.vy * dt;
    }
    this.pickups = this.pickups.filter((pk) => !pk.dead && pk.t < pk.life);
  }

  collect(pk, p) {
    pk.dead = true;
    const ty = p.y - 20;
    switch (pk.type) {
      case 'ammo':
        p.addAmmo(0.3);
        this.particles.text(p.x, ty, '+AMMO', '#e8c24a');
        break;
      case 'health':
        p.heal(30);
        this.particles.text(p.x, ty, '+30 HP', '#8aff8a');
        break;
      case 'rage':
        p.rage = 10;
        this.particles.text(p.x, ty, 'RAGE! x2 DMG', '#ff4a3a', 1.4);
        this.sfx.play('powerup', 0.8);
        break;
      case 'flare':
        p.flares++;
        this.particles.text(p.x, ty, '+ROAD FLARE', '#ff6a4a', 1.2);
        break;
      case 'maxammo':
        for (const o of this.players) o.refillAmmo();
        this.particles.text(p.x, ty, 'MAX AMMO!', '#ffe07a', 1.4);
        this.sfx.play('powerup', 0.8);
        break;
    }
    this.sound('pickup', p.x, p.y);
  }

  updateFires(dt) {
    for (const f of this.map.fires) {
      if (f.x < this.cam.x - 40 || f.x > this.cam.x + VIEW_W + 40 || f.y < this.cam.y - 40 || f.y > this.cam.y + VIEW_H + 40) continue;
      if (Math.random() < dt * 16) this.particles.fire(f.x, f.y, 2, 24);
      if (Math.random() < dt * 1.5) this.particles.smoke(f.x, f.y - 6, 1, true);
    }
  }

  updateCamera(dt, snap = false) {
    let ps = this.players.filter((p) => p.state !== 'dead');
    if (!ps.length) ps = this.players;
    if (!ps.length) return;
    let tx = 0, ty = 0;
    for (const p of ps) {
      tx += p.x;
      ty += p.y;
    }
    tx /= ps.length;
    ty /= ps.length;
    if (ps.length === 1 && ps[0].alive && ps[0].intent) {
      const p = ps[0];
      const look = p.intent.useCursor ? Math.min(p.aimDist, 200) * 0.2 : 20;
      const a = p.light ?? p.aim;
      tx += Math.cos(a) * look;
      ty += Math.sin(a) * look * 0.8;
    }
    const gx = clamp(tx - VIEW_W / 2, 0, this.map.pw - VIEW_W);
    const gy = clamp(ty - VIEW_H / 2, 0, this.map.ph - VIEW_H);
    if (snap) {
      this.cam.x = gx;
      this.cam.y = gy;
    } else {
      const k = Math.min(1, dt * 6);
      this.cam.x += (gx - this.cam.x) * k;
      this.cam.y += (gy - this.cam.y) * k;
    }
  }

  // ------------------------------------------------------------------ rendering
  render() {
    const g = this.ctx;
    const map = this.map;
    const sh = this.state === 'paused' || this.state === 'upgrade' ? 0 : this.cam.shake; // the shake only fades while the game runs
    const cx = Math.round(clamp(this.cam.x + (sh ? rand(-sh, sh) : 0), 0, map.pw - VIEW_W));
    const cy = Math.round(clamp(this.cam.y + (sh ? rand(-sh, sh) : 0), 0, map.ph - VIEW_H));
    this.rcx = cx;
    this.rcy = cy;

    g.drawImage(map.canvas, cx, cy, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
    g.drawImage(this.decals.canvas, cx, cy, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
    const lit = this.cityLights(cx, cy);
    this.weather.drawGround(g, cx, cy, [...lit, ...this.map.fires.map((f) => ({ x: f.x - cx, y: f.y - cy, color: '#ff7a2a', k: 0.8 }))]);
    this.drawPools(g, cx, cy);
    this.drawPickups(g, cx, cy);
    this.drawWeaponDrops(g, cx, cy);

    // shadows + co-op rings
    for (const z of this.zombies) pixEllipse(g, z.x - cx, z.y - cy + 2, z.r + 1, Math.max(2, z.r >> 1), 'rgba(0,0,0,0.35)');
    for (const p of this.players) {
      if (p.state === 'dead') continue;
      pixEllipse(g, p.x - cx, p.y - cy + 2, 6, 2, 'rgba(0,0,0,0.4)');
      if (this.players.length > 1) {
        g.globalAlpha = 0.6;
        pixEllipse(g, p.x - cx, p.y - cy + 3, 7, 2, PLAYER_COLORS[p.index]);
        pixEllipse(g, p.x - cx, p.y - cy + 3, 5, 1, 'rgba(0,0,0,0.6)');
        g.globalAlpha = 1;
      }
    }

    for (const p of this.cast) pixEllipse(g, p.x - cx, p.y - cy + 2, 6, 2, 'rgba(0,0,0,0.4)');

    const ents = [...this.zombies, ...this.falling.map((f) => f.z), ...this.players, ...this.cast];
    ents.sort((a, b) => a.y - b.y);
    for (const e of ents) e.draw(g, cx, cy);

    this.drawCompanions(g, cx, cy);
    this.drawTurrets(g, cx, cy);
    this.drawThrowables(g, cx, cy);
    this.particles.draw(g, cx, cy);

    this.weather.drawRain(g, cx, cy);

    this.drawLighting(g, cx, cy, lit);
    if (this.fog > 0) this.drawFog(g, cx, cy);
    this.weather.drawFlash(g);
    this.particles.drawAdditive(g, cx, cy);
    this.drawBullets(g, cx, cy);
    this.drawBolts(g, cx, cy);
    this.drawShotMarkers(g, cx, cy);
    for (const z of this.zombies) z.drawEyes(g, cx, cy);
    this.drawOutlines(g, cx, cy);
    this.particles.drawOverlay(g, cx, cy);
    if (this.state !== 'title' && this.state !== 'cinematic') this.drawWorldUI(g, cx, cy);
    this.lighting.drawVignette(g);
    if (this.hurtFlash > 0 && settings.flash) {
      g.fillStyle = `rgba(150,0,0,${this.hurtFlash * 0.7})`;
      g.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    if (this.state === 'playing') this.drawCrosshairs(g, cx, cy);
  }

  // A thin outline around each survivor, over the horde and the darkness, so you never lose yourself in
  // a crowd. Faint when nobody's near, bright when they're all over you.
  drawOutlines(g, cx, cy) {
    const half = OUTLINE_SIZE / 2;
    // bosses get a dim one in their own color, like light catching their edges
    for (const z of this.zombies) {
      if (z.def.boss) this.outline(g, z.x - cx, z.y - cy, BOSS_RIM[z.type], 0.4, (m) => z.draw(m, z.x - half, z.y - half));
    }
    for (const p of this.players) {
      if (p.state === 'dead') continue;
      const color = this.players.length > 1 ? PLAYER_COLORS[p.index] : '#fff3d0';
      this.outline(g, p.x - cx, p.y - cy, color, clamp(0.3 + p.crowd * 0.15, 0, 0.95), (m) => p.drawBody(m, half, half));
    }
  }

  // One-pixel outline of whatever `draw` paints in the middle of a scratch canvas, put at (x, y).
  outline(g, x, y, color, alpha, draw) {
    const S = OUTLINE_SIZE, half = S / 2;
    x = Math.round(x);
    y = Math.round(y);
    if (x < -half || y < -half || x > VIEW_W + half || y > VIEW_H + half) return;
    const { maskBuf, maskCtx: m, outlineBuf, outlineCtx: o } = this;
    m.clearRect(0, 0, S, S);
    draw(m);
    o.globalCompositeOperation = 'source-over';
    o.clearRect(0, 0, S, S);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) o.drawImage(maskBuf, dx, dy);
    o.globalCompositeOperation = 'source-in';
    o.fillStyle = color;
    o.fillRect(0, 0, S, S);
    o.globalCompositeOperation = 'destination-out';
    o.drawImage(maskBuf, 0, 0);
    g.globalAlpha = alpha;
    g.drawImage(outlineBuf, x - half, y - half);
    g.globalAlpha = 1;
  }

  drawPools(g, cx, cy) {
    for (const p of this.pools) {
      const fade = Math.min(1, p.t / 0.8);
      const x = p.x - cx, y = p.y - cy;
      if (p.kind === 'fire') {
        g.globalAlpha = 0.5 * fade;
        pixEllipse(g, x, y, p.r, Math.round(p.r * 0.7), '#2a0e04');
        g.globalAlpha = 1;
      } else if (p.kind === 'heal') {
        // a pulsing ring around the med station
        g.globalAlpha = 0.18 * fade;
        pixEllipse(g, x, y, p.r, Math.round(p.r * 0.6), '#5ee0b0');
        g.globalAlpha = (0.45 + 0.25 * Math.sin(this.time * 5)) * fade;
        pixRing(g, x, y, p.r, '#8affc8');
        g.globalAlpha = 1;
        g.drawImage(SPR.medstation, Math.round(x) - 4, Math.round(y) - 5);
      } else {
        g.globalAlpha = 0.6 * fade;
        pixEllipse(g, x, y, p.r, Math.round(p.r * ACID_FLAT), '#3f6a14');
        pixEllipse(g, x - 2, y - 1, p.r - 5, Math.round(p.r * 0.3), '#6f9a24');
        g.globalAlpha = 1;
      }
    }
  }

  drawPickups(g, cx, cy) {
    for (const pk of this.pickups) {
      if (pk.life - pk.t < 4 && Math.floor(pk.t * 8) % 2 === 0) continue;
      const img = SPR.pickups[pk.type];
      const bob = Math.round(Math.sin(pk.t * 5) * 1.5);
      const x = Math.round(pk.x - cx - img.width / 2), y = Math.round(pk.y - cy - img.height + bob);
      pixEllipse(g, pk.x - cx, pk.y - cy + 2, 4, 1, 'rgba(0,0,0,0.4)');
      g.drawImage(img, x, y - 2);
    }
  }

  // Two layers of drifting fog that stay put in the world, with a clearer pocket around each survivor.
  drawFog(g, cx, cy) {
    if (!this.fogTex) {
      const [tex, t] = makeCanvas(240, 135);
      for (let i = 0; i < 70; i++) {
        const x = rand(0, 240), y = rand(0, 135), r = rand(10, 34);
        for (const ox of [-240, 0, 240]) for (const oy of [-135, 0, 135]) {
          const grad = t.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          grad.addColorStop(0, 'rgba(112,122,134,0.5)');
          grad.addColorStop(1, 'rgba(112,122,134,0)');
          t.fillStyle = grad;
          t.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
      this.fogTex = tex;
      [this.fogBuf, this.fogCtx] = makeCanvas(VIEW_W, VIEW_H);
    }
    const f = this.fogCtx;
    f.globalCompositeOperation = 'source-over';
    f.clearRect(0, 0, VIEW_W, VIEW_H);
    f.fillStyle = 'rgba(52,58,68,0.5)';
    f.fillRect(0, 0, VIEW_W, VIEW_H);
    // texture is drawn at 2x, so it tiles every 480x270 screen pixels
    for (const [speed, alpha, par] of [[7, 0.75, 1], [-4, 0.5, 0.7]]) {
      const ox = -(((cx * par + this.time * speed) % 480) + 480) % 480;
      const oy = -(((cy * par + this.time * speed * 0.3) % 270) + 270) % 270;
      f.globalAlpha = alpha;
      for (let x = ox; x < VIEW_W; x += 480) for (let y = oy; y < VIEW_H; y += 270) f.drawImage(this.fogTex, x, y, 480, 270);
    }
    f.globalAlpha = 1;
    f.globalCompositeOperation = 'destination-out';
    for (const p of this.players) {
      if (p.state === 'dead') continue;
      const x = p.x - cx, y = p.y - cy - 4;
      const grad = f.createRadialGradient(x, y, 8, x, y, 64);
      grad.addColorStop(0, 'rgba(0,0,0,0.85)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      f.fillStyle = grad;
      f.fillRect(x - 64, y - 64, 128, 128);
    }
    g.globalAlpha = this.fog;
    g.drawImage(this.fogBuf, 0, 0);
    g.globalAlpha = 1;
  }

  drawWeaponDrops(g, cx, cy) {
    for (const w of this.weaponDrops) {
      // blink when about to vanish
      if (w.life - w.t < 5 && Math.floor(w.t * 8) % 2 === 0) continue;
      const img = SPR.guns[w.id].img;
      const x = Math.round(w.x - cx), y = Math.round(w.y - cy);
      const bob = Math.round(Math.sin(w.t * 3.5 + w.x) * 1.5);
      pixEllipse(g, x, y + 3, Math.ceil(img.width / 2) + 1, 2, 'rgba(0,0,0,0.45)');
      if (w.fresh) {
        g.globalAlpha = 0.35 + 0.25 * Math.sin(w.t * 5);
        pixEllipse(g, x, y + 3, Math.ceil(img.width / 2) + 3, 3, '#ffb84a');
        g.globalAlpha = 1;
      }
      g.drawImage(img, x - (img.width >> 1), y - img.height - 1 + bob);
    }
  }

  drawCompanions(g, cx, cy) {
    for (const p of this.players) {
      if (!p.alive) continue;
      const n = p.stats.saws;
      for (let i = 0; i < n; i++) {
        const a = p.sawAngle + (i / n) * TAU;
        const sx = p.x + Math.cos(a) * 26 - cx, sy = p.y - 2 + Math.sin(a) * 20 - cy;
        g.save();
        g.translate(Math.round(sx), Math.round(sy));
        g.rotate(Math.floor(this.time * 20) * 0.5);
        g.drawImage(SPR.saw, -3, -3);
        g.restore();
      }
      for (const d of p.drones) {
        const y = d.y + Math.sin(this.time * 6 + d.bob) * 1.5;
        pixEllipse(g, d.x - cx, d.y - cy + 14, 3, 1, 'rgba(0,0,0,0.35)');
        g.drawImage(SPR.drone, Math.round(d.x - cx - 3), Math.round(y - cy - 2));
      }
    }
  }

  drawThrowables(g, cx, cy) {
    for (const t of this.throwables) {
      pixEllipse(g, t.x - cx, t.y - cy + 1, 2, 1, 'rgba(0,0,0,0.4)');
      const img = { molotov: SPR.molotov, flare: SPR.flare, shell: SPR.shell, medstation: SPR.medstation, turret: SPR.turretBase }[t.kind] || SPR.grenade;
      g.save();
      g.translate(Math.round(t.x - cx), Math.round(t.y - t.z - cy));
      g.rotate(Math.floor(t.spin) * 0.8);
      g.drawImage(img, -Math.floor(img.width / 2), -Math.floor(img.height / 2));
      g.restore();
      if (t.kind === 'grenade' && Math.floor(t.fuse * 8) % 2 === 0) {
        g.fillStyle = '#ff3a2a';
        g.fillRect(Math.round(t.x - cx), Math.round(t.y - t.z - cy - 3), 1, 1);
      }
    }
    for (const s of this.enemyShots) {
      pixEllipse(g, s.x - cx, s.y - cy + 1, s.big ? 3 : 2, 1, 'rgba(0,0,0,0.4)');
      if (s.kind === 'egg') {
        const img = SPR.egg[0].frames[0];
        g.drawImage(img, Math.round(s.x - cx - img.width / 2), Math.round(s.y - s.z - cy - img.height / 2));
        continue;
      }
      pixCircle(g, s.x - cx, s.y - s.z - cy, s.big ? 3 : 2, '#6f9a24');
      g.fillStyle = '#c8ff6a';
      g.fillRect(Math.round(s.x - cx - 1), Math.round(s.y - s.z - cy - 1), 1, 1);
    }
  }

  // Where each Broodmother glob will land: a ring that closes in as it falls. Drawn over the
  // darkness so it reads even in a blackout.
  drawShotMarkers(g, cx, cy) {
    for (const s of this.enemyShots) {
      if (!s.mark) continue;
      const k = clamp(s.t / s.T, 0, 1);
      const x = s.tx - cx, y = s.ty - cy;
      g.globalAlpha = 0.35 + 0.5 * k;
      pixRing(g, x, y, Math.round(s.poolR * (1.6 - 0.6 * k)), '#c8f05a');
      g.fillStyle = '#c8f05a';
      g.fillRect(Math.round(x), Math.round(y), 1, 1);
      g.globalAlpha = 1;
    }
  }

  drawBullets(g, cx, cy) {
    for (const b of this.bullets) {
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const ux = b.vx / sp, uy = b.vy / sp;
      const x = b.x - cx, y = b.y - cy;
      if (b.kind === 'rocket') {
        g.save();
        g.translate(Math.round(x), Math.round(y));
        g.rotate(Math.atan2(uy, ux));
        g.drawImage(SPR.rocket, -3, -1);
        g.restore();
        continue;
      }
      if (b.kind === 'flame') {
        // a ball of fire that grows and cools from white to dark red
        const k = Math.min(1, b.traveled / b.range);
        g.globalAlpha = 0.9 - k * 0.5;
        pixCircle(g, x, y, Math.round(1 + k * 3), k < 0.25 ? '#fff3b0' : k < 0.55 ? '#ffb02a' : k < 0.8 ? '#ff5a1a' : '#a8200a');
        g.globalAlpha = 1;
        continue;
      }
      if (b.kind === 'nail') {
        g.fillStyle = '#8a93a3';
        for (let i = 1; i <= 3; i++) g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1);
        g.fillStyle = '#e8eef0';
        g.fillRect(Math.round(x), Math.round(y), 1, 1);
        continue;
      }
      if (b.kind === 'sniper') {
        g.fillStyle = 'rgba(255,255,255,0.35)';
        for (let i = 2; i <= 16; i++) g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1);
        g.fillStyle = '#ffffff';
        for (let i = 0; i <= 3; i++) g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1);
        continue;
      }
      const drone = b.kind === 'drone';
      g.fillStyle = drone ? '#4fb2ff' : '#ff9a2a';
      for (let i = 2; i <= 5; i++) g.fillRect(Math.round(x - ux * i), Math.round(y - uy * i), 1, 1);
      g.fillStyle = drone ? '#c8ecff' : '#fff3b0';
      g.fillRect(Math.round(x), Math.round(y), 1, 1);
      g.fillRect(Math.round(x - ux), Math.round(y - uy), 1, 1);
    }
  }

  drawBolts(g, cx, cy) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const b of this.bolts) {
      for (let i = 0; i < b.pts.length - 1; i++) {
        const a = b.pts[i], c = b.pts[i + 1];
        const steps = Math.ceil(dist(a.x, a.y, c.x, c.y) / 3);
        let jx = 0, jy = 0;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          jx = clamp(jx + rand(-1.5, 1.5), -3, 3);
          jy = clamp(jy + rand(-1.5, 1.5), -3, 3);
          g.fillStyle = s % 2 ? '#7fd8ff' : '#e8f8ff';
          g.fillRect(Math.round(a.x + (c.x - a.x) * t + jx - cx), Math.round(a.y + (c.y - a.y) * t + jy - cy), 1, 1);
        }
      }
    }
    g.restore();
  }

  // The survivor whose flashlight is on (x, y), if any.
  torchOn(x, y) {
    const range = this.lightRange();
    for (const p of this.players) {
      if (!p.alive) continue;
      const px = p.x, py = p.y - 3, d = Math.hypot(x - px, y - py);
      if (d > range) continue;
      const a = Math.atan2(y - py, x - px);
      if (Math.abs(angleDiff(p.light ?? p.aim, a)) > FLASHLIGHT.spread * 1.1) continue;
      if (this.map.rayLength(px, py, a, range, this.map.tallNear(px, py, range)) >= d) return p;
    }
    return null;
  }

  // How bright the lamps, signs and fires make it at (x, y), 0..1. Flashlights don't count.
  glowAt(x, y) {
    let k = 0;
    const add = (lx, ly, r, strength) => {
      const d2 = dist2(x, y, lx, ly);
      if (d2 < r * r) k = Math.max(k, (1 - Math.sqrt(d2) / r) * strength);
    };
    for (const l of this.map.lights) if (this.lampOn(l)) add(l.x, l.y, l.r, l.intensity * 1.2);
    for (const f of this.map.fires) add(f.x, f.y, 60, 1);
    for (const p of this.pools) if (p.kind === 'fire') add(p.x, p.y, p.r * 2.3, 1);
    for (const t of this.throwables) if (t.kind === 'flare') add(t.x, t.y, 92, 1);
    return k;
  }
  // Each light has its own moment to die in a blackout.
  lampOn(l) {
    return !l.broken && !(l.flicker && l.off) && !this.gridDown && !(this.lightsOut > lampFuse(l));
  }

  // How far flashlights reach right now.
  lightRange() {
    return FLASHLIGHT.range - this.fog * FLASHLIGHT.fogLoss;
  }

  // The city's own lights near the screen, as they are this frame (flickering, dying in a blackout...):
  // [{ x, y, r, intensity, color, alpha, k }], k being how lit it is from 0 to 1.
  cityLights(cx, cy) {
    const out = [];
    const t = this.time;
    for (const l of this.map.lights) {
      const x = l.x - cx, y = l.y - cy;
      if (l.broken || x < -l.r || y < -l.r || x > VIEW_W + l.r || y > VIEW_H + l.r) continue;
      if (this.lightsOut > 0) {
        // each light has its own moment to die, and stutters just before it goes
        const h = lampFuse(l);
        if (this.lightsOut > h + 0.12) continue;
        if (this.lightsOut > h && Math.random() < 0.6) continue;
      }
      let intensity = l.intensity;
      let color = l.color;
      if (l.flicker && l.off) intensity *= 0.12;
      if (this.gridDown) intensity *= 0.3;
      if (l.type === 'siren') {
        color = Math.floor(t * 3.5) % 2 ? l.alt : l.color;
        intensity *= 0.7 + 0.3 * Math.abs(Math.sin(t * 11));
      }
      const k = (l.flicker && l.off) || this.gridDown ? 0.1 : 1;
      // street lamps: a wide pool of warm sodium light
      out.push({ x, y, r: l.r, intensity, color: l.lamp ? LAMP : color, alpha: (l.type === 'siren' ? 0.5 : 0.3) * k, k, wide: l.lamp, indoors: l.indoors ??= this.map.isIndoors(l.x, l.y) });
    }
    return out;
  }

  drawLighting(g, cx, cy, lit) {
    const lights = [], glows = [], cones = [];
    const t = this.time;
    const inView = (x, y, m = 80) => x > -m && y > -m && x < VIEW_W + m && y < VIEW_H + m;

    for (const l of lit) {
      lights.push(l);
      glows.push({ x: l.x, y: l.y, r: l.r * (l.wide ? 1.1 : 0.9), color: l.color, alpha: l.alpha });
    }
    for (const f of this.map.fires) {
      const x = f.x - cx, y = f.y - cy;
      if (!inView(x, y)) continue;
      const k = 0.85 + 0.1 * Math.sin(t * 13 + f.x) + rand(-0.05, 0.05);
      lights.push({ x, y, r: 56 * k, intensity: 0.8 });
      glows.push({ x, y, r: 42 * k, color: '#ff7a2a', alpha: 0.32 * k });
    }
    for (const p of [...this.players, ...this.cast]) {
      if (p.state === 'dead') continue;
      const x = p.x - cx, y = p.y - cy;
      lights.push({ x, y: y - 2, r: 44 - this.fog * 8, intensity: 0.6 });
      if (p.alive && p.flashlight !== false) cones.push(buildCone(this.map, p.x, p.y - 3, p.light ?? p.aim, FLASHLIGHT.spread, this.lightRange(), cx, cy));
      if (p.rage > 0) glows.push({ x, y: y - 6, r: 22, color: '#ff2a2a', alpha: 0.35 });
      for (const d of p.drones) glows.push({ x: d.x - cx, y: d.y - cy, r: 10, color: '#4fb2ff', alpha: 0.4 });
    }
    for (const f of this.flashes) {
      const x = f.x - cx, y = f.y - cy;
      const k = f.t / f.life;
      lights.push({ x, y, r: f.r, intensity: Math.min(1, k * 1.3) });
      glows.push({ x, y, r: f.r * 0.7, color: f.color, alpha: 0.45 * k });
    }
    for (const pool of this.pools) {
      const x = pool.x - cx, y = pool.y - cy;
      if (!inView(x, y)) continue;
      const k = Math.min(1, pool.t / 0.8);
      if (pool.kind === 'fire') {
        const fl = 0.85 + rand(-0.08, 0.08);
        lights.push({ x, y, r: pool.r * 2.3 * fl, intensity: 0.85 * k });
        glows.push({ x, y, r: pool.r * 1.7 * fl, color: '#ff7a2a', alpha: 0.35 * k });
      } else if (pool.kind === 'heal') {
        lights.push({ x, y, r: pool.r * 1.8, intensity: 0.6 * k });
        glows.push({ x, y, r: pool.r * 1.2, color: '#5ee0b0', alpha: 0.25 * k });
      } else glows.push({ x, y, r: pool.r * 1.4, color: '#8aff4a', alpha: 0.18 * k });
    }
    for (const z of this.zombies) {
      // bosses never disappear in the dark
      if (z.def.boss) lights.push({ x: z.x - cx, y: z.y - z.bodyOff - cy, r: 38, intensity: 0.5 });
      if (z.burn > 0) {
        const x = z.x - cx, y = z.y - z.bodyOff - cy;
        lights.push({ x, y, r: 24, intensity: 0.5 });
        glows.push({ x, y, r: 16, color: '#ff8a2a', alpha: 0.3 });
      }
    }
    for (const f of this.falling) {
      // light breaking out of a dying boss, brighter as it goes
      const k = Math.min(1, f.t / BOSS_FALL), fl = 0.85 + rand(-0.15, 0.15);
      const x = f.z.x - cx, y = f.z.y - f.z.bodyOff - cy;
      lights.push({ x, y, r: (40 + k * 70) * fl, intensity: 0.6 + k * 0.4 });
      glows.push({ x, y, r: (26 + k * 60) * fl, color: BOSS_RIM[f.z.type], alpha: (0.25 + k * 0.5) * fl });
    }
    for (const b of this.bullets) {
      if (b.kind === 'rocket') {
        lights.push({ x: b.x - cx, y: b.y - cy, r: 36, intensity: 0.7 });
        glows.push({ x: b.x - cx, y: b.y - cy, r: 18, color: '#ff9a3a', alpha: 0.4 });
      }
    }
    for (const t2 of this.throwables) {
      if (t2.kind === 'molotov') glows.push({ x: t2.x - cx, y: t2.y - t2.z - cy, r: 14, color: '#ff8a2a', alpha: 0.4 });
      if (t2.kind === 'flare') {
        const x = t2.x - cx, y = t2.y - t2.z - cy;
        const fl = 0.85 + 0.15 * Math.sin(t * 23 + t2.x) + rand(-0.06, 0.06);
        lights.push({ x, y, r: 92 * fl, intensity: 0.95 });
        glows.push({ x, y, r: 56 * fl, color: '#ff3a2a', alpha: 0.5 * fl });
      }
    }
    for (const w of this.weaponDrops) {
      const x = w.x - cx, y = w.y - cy;
      if (!inView(x, y)) continue;
      lights.push({ x, y, r: 26, intensity: 0.7 });
      glows.push({ x, y: y - 3, r: 16, color: '#ffb84a', alpha: 0.3 + 0.1 * Math.sin(t * 5 + w.x) });
    }
    for (const p of this.players) {
      if (p.alive && p.firing && p.weapon.def.projectile === 'flame' && p.weapon.ammo > 0) {
        const m = p.muzzle();
        const x = m.x - cx + Math.cos(p.aim) * 24, y = m.y - cy + Math.sin(p.aim) * 24;
        const fl = 0.85 + rand(-0.1, 0.1);
        lights.push({ x, y, r: 70 * fl, intensity: 0.85 });
        glows.push({ x, y, r: 36 * fl, color: '#ff7a2a', alpha: 0.35 });
      }
    }
    for (const pk of this.pickups) {
      const x = pk.x - cx, y = pk.y - cy;
      const col = pk.type === 'health' ? '#ff6a6a' : pk.type === 'rage' || pk.type === 'flare' ? '#ff2a2a' : '#ffd24a';
      lights.push({ x, y, r: 16, intensity: 0.55 });
      glows.push({ x, y: y - 3, r: 12, color: col, alpha: 0.3 + 0.1 * Math.sin(t * 6) });
    }
    // lightning lifts the dark off the whole street for a moment
    this.lighting.render(g, (AMBIENT_DARK + this.lightsOut * 0.12) * (1 - this.weather.flash * 0.7), lights, cones, glows);
  }

  drawWorldUI(g, cx, cy) {
    const coop = this.players.length > 1;
    for (const p of this.players) {
      const x = Math.round(p.x - cx), y = Math.round(p.y - cy);
      if (p.state === 'downed') {
        const blink = Math.floor(this.time * 3) % 2 === 0;
        if (blink) drawText(g, 'HELP!', x, y - 22, '#ff5a4e', 'center');
        // revive progress bar
        g.fillStyle = '#000';
        g.fillRect(x - 9, y - 15, 18, 4);
        g.fillStyle = '#3a1010';
        g.fillRect(x - 8, y - 14, 16, 2);
        g.fillStyle = p.revive > 0 ? '#8aff8a' : '#ff5a4e';
        g.fillRect(x - 8, y - 14, Math.round(16 * (p.revive > 0 ? p.revive : p.bleed / 30)), 2);
        continue;
      }
      if (!p.alive) continue;
      this.drawHitMarks(g, p, x, y);
      const w = p.weapon;
      if (w.reloadT > 0) {
        const k = 1 - w.reloadT / w.reloadTime();
        g.fillStyle = '#000';
        g.fillRect(x - 9, y - 21, 18, 4);
        g.fillStyle = '#e8e0c8';
        g.fillRect(x - 8, y - 20, Math.round(16 * k), 2);
      } else if (w.ammo === 0 && !w.def.infinite && w.reserve === 0) {
        drawText(g, 'NO AMMO', x, y - 24, '#ff5a4e', 'center');
      } else if (coop) {
        drawText(g, `P${p.index + 1}`, x, y - 24, PLAYER_COLORS[p.index], 'center');
      }
      if (w.def.spinup && w.spin > 0 && w.spin < 1) {
        g.fillStyle = '#ffb84a';
        g.fillRect(x - 8, y - 18, Math.round(16 * w.spin), 1);
      }
    }
    // weapon drops: name when someone's close, swap prompt when it needs a button press
    for (const w of this.weaponDrops) {
      const x = Math.round(w.x - cx), y = Math.round(w.y - cy);
      const near = this.players.find((p) => p.nearDrop === w);
      if (near) {
        const label = near.ctrl.label || '';
        const key = { GAMEPAD: 'X', TOUCH: 'TAKE' }[label] || actionKey(label.startsWith('ARROWS') ? 'p2' : 'p1', 'pickup');
        drawText(g, `${key}: ${WEAPONS[w.id].short}`, x, y - 20, '#ffd24a', 'center');
      } else if (this.players.some((p) => p.alive && dist2(p.x, p.y, w.x, w.y) < 60 * 60)) {
        drawText(g, WEAPONS[w.id].short, x, y - 20, '#ffb84a', 'center');
      }
      // fresh drops off screen get an orange arrow at the edge
      if (!w.fresh || (x > -4 && x < VIEW_W + 4 && y > -4 && y < VIEW_H + 4)) continue;
      const ax = clamp(x, 8, VIEW_W - 8), ay = clamp(y, 8, VIEW_H - 8);
      const a = Math.atan2(y - ay, x - ax);
      g.fillStyle = '#ffb84a';
      for (let i = 0; i < 4; i++) {
        const w2 = 3 - i;
        const px = Math.round(ax + Math.cos(a) * i), py = Math.round(ay + Math.sin(a) * i);
        g.fillRect(px - (w2 >> 1), py - (w2 >> 1), Math.max(1, w2), Math.max(1, w2));
      }
    }
    // off-screen threat arrows: bosses always, stragglers at the end of a wave
    const showAll = this.waves.state === 'fight' && this.waves.queue.length === 0 && this.zombies.length <= 6;
    for (const z of this.zombies) {
      if (!(showAll || z.def.boss)) continue;
      const x = z.x - cx, y = z.y - cy;
      if (x > -4 && x < VIEW_W + 4 && y > -4 && y < VIEW_H + 4) continue;
      const ax = clamp(x, 8, VIEW_W - 8), ay = clamp(y, 8, VIEW_H - 8);
      const a = Math.atan2(y - ay, x - ax);
      g.fillStyle = z.def.boss ? '#ff3020' : '#ff8a5a';
      for (let i = 0; i < 4; i++) {
        const w2 = 3 - i;
        const px = Math.round(ax + Math.cos(a) * i), py = Math.round(ay + Math.sin(a) * i);
        g.fillRect(px - (w2 >> 1), py - (w2 >> 1), Math.max(1, w2), Math.max(1, w2));
      }
    }
    this.tracker.draw(g, this);
  }

  // Red arcs around a survivor that point at whatever just hurt them (a spitter in the fog, a dog
  // from behind). They fade out over HIT_MARK_TIME (player.js).
  drawHitMarks(g, p, x, y) {
    for (const m of p.hitMarks) {
      g.globalAlpha = Math.min(1, m.t * 2.5);
      for (const [r, color] of [[15, '#5a0a08'], [13, '#ff3a2a'], [14, '#ff3a2a']]) {
        g.fillStyle = color;
        const span = r === 15 ? 0.6 : 0.5;
        for (let a = -span; a <= span; a += 0.8 / r) {
          g.fillRect(Math.round(x + Math.cos(m.a + a) * r), Math.round(y - 4 + Math.sin(m.a + a) * r * 0.85), 1, 1);
        }
      }
    }
    g.globalAlpha = 1;
  }

  drawCrosshairs(g, cx, cy) {
    const coop = this.players.length > 1;
    for (const p of this.players) {
      if (!p.alive || !p.intent) continue;
      let x, y;
      if (p.intent.useCursor) {
        x = Math.round(this.input.mouse.x);
        y = Math.round(this.input.mouse.y);
      } else {
        x = Math.round(p.x - cx + Math.cos(p.aim) * 44);
        y = Math.round(p.y - 3 - cy + Math.sin(p.aim) * 44);
      }
      const col = coop ? PLAYER_COLORS[p.index] : '#ffffff';
      const gap = 2 + Math.round(p.weapon.def.spread * p.stats.spreadMul * 12);
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.fillRect(x - gap - 3, y, 3, 2);
      g.fillRect(x + gap + 1, y, 3, 2);
      g.fillRect(x, y - gap - 3, 2, 3);
      g.fillRect(x, y + gap + 1, 2, 3);
      g.fillStyle = col;
      g.fillRect(x - gap - 3, y, 3, 1);
      g.fillRect(x + gap + 1, y, 3, 1);
      g.fillRect(x, y - gap - 3, 1, 3);
      g.fillRect(x, y + gap + 1, 1, 3);
      g.fillRect(x, y, 1, 1);
    }
  }
}
