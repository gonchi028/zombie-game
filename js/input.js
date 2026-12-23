// Keyboard, mouse and gamepad state, plus per-player "controllers" that turn raw input into intents.
import { VIEW_W, VIEW_H } from './config.js';
import { angleDiff, clamp, dist2 } from './utils.js';
import { settings, boundTo } from './settings.js';

const BLOCK_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Slash', 'Quote']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: VIEW_W / 2, y: VIEW_H / 2, down: false, rdown: false, pressed: false, rpressed: false, wheel: 0, active: false };
    this.pads = []; // connected gamepads by slot; a slot is null while its gamepad is unplugged
    this.padSlots = []; // the browser's index for the gamepad in each slot
    this.prevPadButtons = [];

    window.addEventListener('keydown', (e) => {
      // game keys (rebound ones too) shouldn't scroll the page or open quick find; Ctrl/Cmd shortcuts still work
      const gameKey = BLOCK_DEFAULT.has(e.code) || (!e.ctrlKey && !e.metaKey && boundTo(e.code));
      if (gameKey && !(e.target instanceof HTMLButtonElement && (e.code === 'Space' || e.code === 'Enter'))) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.down = this.mouse.rdown = false;
    });
    window.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * VIEW_W;
      this.mouse.y = ((e.clientY - r.top) / r.height) * VIEW_H;
      this.mouse.active = true;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.mouse.down = true;
        this.mouse.pressed = true;
      } else if (e.button === 2) {
        this.mouse.rdown = true;
        this.mouse.rpressed = true;
      }
      this.mouse.active = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
      else if (e.button === 2) this.mouse.rdown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      this.mouse.wheel += Math.sign(e.deltaY);
      e.preventDefault();
    }, { passive: false });
  }

  down(code) {
    return this.keys.has(code);
  }
  hit(code) {
    return this.pressed.has(code);
  }
  anyHit(...codes) {
    return codes.some((c) => this.pressed.has(c));
  }
  // Rebindable keys (settings.js): is any key bound to this action held / just pressed?
  actionDown(scheme, action) {
    return settings.keys[scheme][action].some((c) => this.keys.has(c));
  }
  actionHit(scheme, action) {
    return settings.keys[scheme][action].some((c) => this.pressed.has(c));
  }

  // Each gamepad keeps its slot, so unplugging one never hands its player's survivor to the other.
  // Its slot waits for it to come back, or goes to the next new gamepad.
  pollGamepads() {
    const raw = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter((p) => p && p.connected);
    const byIndex = new Map(raw.map((p) => [p.index, p]));
    for (const { index } of raw) {
      if (this.padSlots.includes(index)) continue;
      const free = this.padSlots.findIndex((i) => !byIndex.has(i));
      this.padSlots[free < 0 ? this.padSlots.length : free] = index;
    }
    this.pads = this.padSlots.map((i) => byIndex.get(i) || null);
  }
  // A new run: close the gaps left by gamepads that are gone.
  resetPadSlots() {
    this.padSlots = this.pads.filter(Boolean).map((p) => p.index);
    this.pads = this.pads.filter(Boolean);
  }
  pad(i) {
    return this.pads[i] || null;
  }
  padDown(i, b) {
    const p = this.pads[i];
    return !!(p && p.buttons[b] && (p.buttons[b].pressed || p.buttons[b].value > 0.5));
  }
  padHit(i, b) {
    const p = this.pads[i];
    if (!p) return false;
    const prev = this.prevPadButtons[p.index] || [];
    return this.padDown(i, b) && !prev[b];
  }

  // Forget one-shot presses (e.g. the key that confirmed a menu shouldn't also fire in-game).
  flush() {
    this.pressed.clear();
    this.mouse.pressed = this.mouse.rpressed = false;
    this.mouse.down = false;
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.pressed = this.mouse.rpressed = false;
    this.mouse.wheel = 0;
    for (const p of this.pads) if (p) this.prevPadButtons[p.index] = p.buttons.map((b) => b.pressed || b.value > 0.5);
  }
}

// ------------------------------------------------------------------ controllers

function emptyIntent() {
  return { mx: 0, my: 0, aim: null, aimDist: 60, fire: false, reload: false, dash: false, ability: false, flare: false, interact: false, swap: 0, pause: false, useCursor: false };
}

const DEAD = 0.22;
const stick = (x, y) => {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0];
  const k = Math.min(1, (m - DEAD) / (1 - DEAD)) / m;
  return [x * k, y * k];
};

// Keyboard (WASD by default, rebindable in settings.js) + mouse
export class KeyboardMouseController {
  constructor(input) {
    this.input = input;
    this.label = 'KEYBOARD + MOUSE';
  }
  // a click counts as using the keyboard + mouse, even without moving or shooting
  active(o) {
    return isActive(o) || this.input.mouse.pressed;
  }
  read(player, game) {
    const i = this.input;
    const o = emptyIntent();
    const down = (a) => i.actionDown('p1', a), hit = (a) => i.actionHit('p1', a);
    o.mx = (down('right') ? 1 : 0) - (down('left') ? 1 : 0);
    o.my = (down('down') ? 1 : 0) - (down('up') ? 1 : 0);
    const wx = i.mouse.x + game.cam.x;
    const wy = i.mouse.y + game.cam.y;
    o.aim = Math.atan2(wy - (player.y - 3), wx - player.x);
    o.aimDist = Math.hypot(wx - player.x, wy - player.y);
    o.useCursor = true;
    o.fire = i.mouse.down;
    o.reload = hit('reload');
    o.dash = hit('dash');
    o.ability = hit('ability') || i.mouse.rpressed;
    o.flare = hit('flare');
    o.interact = hit('pickup');
    o.swap = i.mouse.wheel !== 0 || hit('swap') ? 1 : i.hit('Digit1') ? -10 : i.hit('Digit2') ? -11 : 0;
    return o;
  }
}

// Arrow keys (by default) with auto-aim: the keyboard fallback for player 2
export class ArrowsController {
  constructor(input) {
    this.input = input;
    this.label = 'ARROWS (AUTO-AIM)';
    this.lastAim = 0;
  }
  read(player, game) {
    const i = this.input;
    const o = emptyIntent();
    const down = (a) => i.actionDown('p2', a), hit = (a) => i.actionHit('p2', a);
    o.mx = (down('right') ? 1 : 0) - (down('left') ? 1 : 0);
    o.my = (down('down') ? 1 : 0) - (down('up') ? 1 : 0);
    if (o.mx || o.my) this.lastAim = Math.atan2(o.my, o.mx);
    const target = nearestTarget(player, game, 190);
    o.aim = target ? Math.atan2(target.y - 4 - (player.y - 3), target.x - player.x) : this.lastAim;
    o.fire = down('fire');
    o.dash = hit('dash');
    o.ability = hit('ability');
    o.flare = hit('flare');
    o.interact = hit('pickup');
    o.reload = hit('reload');
    o.swap = hit('swap') ? 1 : 0;
    return o;
  }
}

export class GamepadController {
  constructor(input, padIndex) {
    this.input = input;
    this.padIndex = padIndex;
    this.label = 'GAMEPAD';
    this.lastAim = 0;
  }
  connected() {
    return !!this.input.pad(this.padIndex);
  }
  read(player, game) {
    const i = this.input;
    const o = emptyIntent();
    const p = i.pad(this.padIndex);
    if (!p) return o;
    const n = this.padIndex;
    [o.mx, o.my] = stick(p.axes[0] || 0, p.axes[1] || 0);
    const [ax, ay] = stick(p.axes[2] || 0, p.axes[3] || 0);
    if (ax || ay) this.lastAim = Math.atan2(ay, ax);
    else if (o.mx || o.my) {
      // no right stick: soft auto-aim toward nearby zombies, else aim where you walk
      const t = nearestTarget(player, game, 150);
      this.lastAim = t ? Math.atan2(t.y - 4 - (player.y - 3), t.x - player.x) : Math.atan2(o.my, o.mx);
    }
    o.aim = this.lastAim;
    o.fire = i.padDown(n, 7) || i.padDown(n, 5);
    o.ability = i.padHit(n, 6) || i.padHit(n, 4);
    o.dash = i.padHit(n, 0) || i.padHit(n, 10);
    o.reload = i.padHit(n, 2);
    o.interact = o.reload; // X picks up a gun when one is in reach, otherwise reloads
    o.flare = i.padHit(n, 1);
    o.swap = i.padHit(n, 3) ? 1 : 0;
    o.pause = i.padHit(n, 9);
    return o;
  }
}

// Phones and tablets: the on-screen sticks and buttons from touch.js. The aim stick also fires, with
// a little aim assist since thumbs are less precise than a mouse. With the thumb off the aim stick, you
// turn to a nearby zombie and (with auto-fire on) shoot it, so the right thumb is free for the buttons.
// That's a safety net, not a replacement for aiming: it only covers what's close, takes a moment to
// react and turn, and isn't very accurate. Throws land on whatever you're aiming at.
const AUTO = {
  range: 100, // how far (game px) it looks for zombies
  react: 0.35, // seconds before it starts shooting at a new target
  turn: 4, // how fast it turns, radians per second
  wobble: 0.24, // how far off (radians) the aim drifts to either side
  burst: [0.6, 0.35], // it shoots for this long, then holds off for this long
  switch: 0.6, // it stays on its target until another zombie is this much closer
};
const ASSIST = { cone: 0.22, range: 200 }; // the aim stick locks on within about 13 degrees

export class TouchController {
  constructor(touch) {
    this.touch = touch;
    this.label = 'TOUCH';
    this.lastAim = 0;
    this.target = null; // the zombie auto-aim is on...
    this.onTarget = 0; // ...for how many seconds
    this.time = 0;
  }
  // Only real touches count as using this device. Auto-aim and auto-fire run on their own, so they must
  // not pull the player away from a keyboard or gamepad.
  active() {
    const t = this.touch;
    return t.move.id !== null || t.aim.id !== null || Object.keys(t.buttons).some((id) => t.hit(id));
  }
  // in touch mode, a run starts on touch (so auto-fire works before the first tap)
  preferred() {
    return this.touch.visible;
  }
  read(player, game) {
    const t = this.touch;
    const o = emptyIntent();
    if (!t.visible) return o; // not in touch mode: no auto-fire for mouse, keyboard or gamepad players
    [o.mx, o.my] = stick(t.move.vx, t.move.vy);
    const aimAt = (z) => {
      this.lastAim = Math.atan2(z.y - 4 - (player.y - 3), z.x - player.x);
      o.aimDist = Math.hypot(z.x - player.x, z.y - player.y);
    };
    const m = t.aim.mag;
    if (m > 0.15) {
      const a = Math.atan2(t.aim.vy, t.aim.vx);
      const z = assistTarget(player, game, a);
      if (z) aimAt(z);
      else {
        this.lastAim = a;
        o.aimDist = 40 + m * 100; // how far a throw flies with nothing to aim at
      }
      o.fire = m > 0.4;
    } else {
      this.autoAim(player, game, o);
    }
    if (m > 0.15) this.target = null; // let go of the stick and it has to find a target again
    this.time = game.time;
    o.aim = this.lastAim;
    o.dash = t.hit('dash');
    o.ability = t.hit('ability');
    o.flare = t.hit('flare');
    o.reload = t.hit('reload');
    o.interact = o.reload; // the reload button turns into TAKE when a gun is in reach
    o.swap = t.hit('swap') ? 1 : 0;
    // ...except the sentry turret, which belongs next to you, not in the middle of the horde
    if (o.ability && player.char.ability === 'turret') o.aimDist = 60;
    return o;
  }

  autoAim(player, game, o) {
    const dt = clamp(game.time - this.time, 0, 0.05);
    const near = nearestTarget(player, game, AUTO.range);
    const cur = this.target;
    const dist = (z) => Math.hypot(z.x - player.x, z.y - player.y);
    const keep = cur && !cur.dead && near && dist(cur) < AUTO.range && dist(near) > dist(cur) * AUTO.switch
      && game.map.clearShot(player.x, player.y - 3, cur.x, cur.y - 4);
    if (!keep) {
      this.target = near;
      this.onTarget = 0;
    }
    const z = this.target;
    if (!z) {
      if (o.mx || o.my) this.lastAim = Math.atan2(o.my, o.mx);
      return;
    }
    this.onTarget += dt;
    o.aimDist = dist(z);
    // two slow waves that never line up, so the aim wanders instead of shaking
    const drift = (Math.sin(game.time * 2.3) * 0.6 + Math.sin(game.time * 5.1 + 1) * 0.4) * AUTO.wobble;
    const off = angleDiff(this.lastAim, Math.atan2(z.y - 4 - (player.y - 3), z.x - player.x) + drift);
    this.lastAim += clamp(off, -AUTO.turn * dt, AUTO.turn * dt);
    const [on, rest] = AUTO.burst;
    const def = player.weapon.def;
    // (a gun that has to spin up would never get going in bursts)
    const bursting = def.spinup || (this.onTarget - AUTO.react) % (on + rest) < on;
    o.fire = this.touch.autoFire && this.onTarget > AUTO.react && bursting && Math.abs(off) < 0.35 && o.aimDist <= def.range;
  }
}

const isActive = (o) => o.mx || o.my || o.fire || o.dash || o.ability || o.flare || o.interact || o.reload || o.swap;

// One player on several devices (keyboard + mouse, touch, gamepad): follows whichever was used last.
export class HybridController {
  constructor(...ctrls) {
    this.ctrls = ctrls;
    this.current = 0;
    this.used = false; // has any device been used yet this run?
  }
  get label() {
    return this.ctrls[this.current].label;
  }
  read(player, game) {
    const intents = this.ctrls.map((c) => c.read(player, game));
    intents.forEach((o, i) => {
      if (this.ctrls[i].active ? this.ctrls[i].active(o) : isActive(o)) {
        this.current = i;
        this.used = true;
      }
    });
    // until a device is used, start on the one the screen is set up for (touch on phones and tablets)
    if (!this.used) {
      const i = this.ctrls.findIndex((c) => c.preferred?.());
      if (i >= 0) this.current = i;
    }
    const o = intents[this.current];
    o.pause = intents.some((x) => x.pause);
    return o;
  }
}

// The zombie closest to where the aim stick points (see ASSIST), if there's a clear shot at it.
function assistTarget(player, game, a) {
  let best = null, bs = Infinity;
  for (const z of game.zombies) {
    if (z.dead) continue;
    const dx = z.x - player.x, dy = z.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > ASSIST.range) continue;
    const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - a), Math.cos(Math.atan2(dy, dx) - a)));
    if (off > ASSIST.cone) continue;
    const score = off * 200 + d; // mostly angle, then distance
    if (score < bs && game.map.clearShot(player.x, player.y - 3, z.x, z.y - 4)) {
      bs = score;
      best = z;
    }
  }
  return best;
}

function nearestTarget(player, game, range) {
  let best = null, bd = range * range;
  for (const z of game.zombies) {
    if (z.dead) continue;
    const d = dist2(player.x, player.y, z.x, z.y);
    if (d < bd && game.map.clearShot(player.x, player.y - 3, z.x, z.y - 4)) {
      bd = d;
      best = z;
    }
  }
  return best;
}
