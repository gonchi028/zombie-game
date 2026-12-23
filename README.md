# Last Light

**A top-down pixel-art zombie survival game for the browser.** Hold out in a dark city against waves
of the undead, scavenge guns from the streets, and after every wave pick an upgrade card to build
your run. Play solo or local co-op, with keyboard, mouse or gamepads.

All the art, animation, sound and music are generated in code: no image files, no audio files and
no dependencies. Open it in a browser and play.

### [▶ Play it in your browser](https://gonchi028.github.io/zombie-game/)

![Red holding off a wave with a flamethrower while a road flare pulls zombies away](docs/screenshots/gameplay.png)

<table>
  <tr>
    <td><img src="docs/screenshots/title.png" alt="Title screen" /></td>
    <td><img src="docs/screenshots/select.png" alt="Character select with four survivors" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Title screen</sub></td>
    <td align="center"><sub>Four survivors to choose from</sub></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/upgrades.png" alt="Upgrade cards between waves" /></td>
    <td><img src="docs/screenshots/guide.png" alt="The in-game How to Play guide" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Pick an upgrade after each wave</sub></td>
    <td align="center"><sub>Built-in How to Play guide</sub></td>
  </tr>
</table>

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [How to play](#how-to-play)
  - [Survivors](#survivors) · [Weapons](#weapons) · [Zombies](#zombies) · [Waves](#waves) ·
    [Pickups](#pickups) · [Upgrades](#upgrades) · [Co-op](#co-op)
- [Controls](#controls)
- [Under the hood](#under-the-hood)
- [Project layout](#project-layout)
- [Tweaking and modding](#tweaking-and-modding)
- [Sandbox](#sandbox)

## Features

- **Four survivors, four playstyles.** A scout, a brawler, a medic and an engineer. Each has a
  signature gun that never runs out of ammo, a unique ability and a passive perk.
- **Guns spawn around the city.** Find 9 weapons, from SMGs and shotguns to a flamethrower, Tesla
  gun and minigun. Stronger guns turn up in later waves.
- **Waves that escalate.** Six zombie types and two bosses, one every 5th wave: the Abomination,
  which charges, slams and summons, and the Broodmother, which shells you with acid from afar and
  lays eggs that hatch into runners.
- **Special waves** twist the rules every 3rd wave: a city-wide blackout, creeping fog, a rush of
  runners and dogs, or a wave of brutes and bloaters. Survive one for a double bonus.
- **33 upgrade cards** to build your run, color-coded by what they boost: stat powerups,
  trade-off modifiers and build-defining epics like orbiting buzzsaws and combat drones.
- **Road flares** turn up when you're swarmed. Throw one and nearby zombies chase it instead of you.
- **Night-time lighting.** Flashlights that throw shadows behind walls, cars and trees, warm street
  lamps in a cold blue night, flickering neon, police sirens, burning barrels and glowing zombie eyes.
  Blood and corpses stay where they fall.
- **Rainy waves.** Puddles that mirror the lamps, neon and sirens, and lightning that shows the whole horde
  for a moment. It changes the mood, not the difficulty.
- **An adaptive soundtrack.** Eerie ambience on the title screen, a driving track during waves that
  builds as the horde closes in, a heavier theme when the boss shows up, and a calm theme between
  waves. All of it is synthesized live.
- **Sound you can play by.** Your heartbeat pounds when you're nearly dead, a click tells you the gun is
  loaded, and footsteps change on wood and grass. Underneath, wind and the odd distant siren or howl.
- **Juicy animation.** Characters squash, stretch, lean and bob. Zombies flinch from hits and
  ragdoll across the street when they die.
- **A horde of somebodies.** Dozens of looks, from office workers, nurses and police to butchers and punks,
  in different sizes, with torn-off arms and open ribs. Eye color still tells you what's coming.
- **Hits that land.** Big kills freeze the action for a split second, explosions throw debris and leave smoke
  drifting in the light, and bosses stagger and burst, lighting up the whole street. Phones that can, vibrate.
- **Solo or local co-op**, with revives. Keyboard + mouse, arrow keys with auto-aim, or gamepads.
- **Plays on phones and tablets.** On-screen twin sticks where your flashlight is your aim, and thumb-sized
  buttons appear as soon as you touch the screen. A fullscreen button sits on the title screen and next to
  the pause button. On iPhones, which don't allow fullscreen web pages, it shows how to add the game
  to the Home Screen, where it opens fullscreen and in landscape like an app.
- **Plays offline.** After your first visit the whole game is cached, so it runs with no connection,
  from the browser or the Home Screen.
- **Settings** for sound and music volume, screen shake (full, low or off), the red hurt flash, rain,
  lightning, vibration, fullscreen and auto-fire, plus **rebindable keys** for both keyboard players. Key names follow
  your keyboard layout, so on AZERTY the default keys show as Z Q S D.
- **Know what hit you.** A red marker points at whatever just hurt you, even in the fog or the dark.
  The game-over screen says what killed you and shows each survivor's build.
- **A built-in How to Play guide** covering every survivor, weapon, zombie, wave type, pickup and
  control.
- **An opening cinematic** before your first run: a last radio broadcast, the city's power failing,
  and the survivors around the last fire as eyes open in the dark. It's staged in the game's own
  city with its own lighting and sprites. Skip it with any key, click or tap, or replay it with
  WATCH INTRO on the title menu.
- **A living title screen.** The city waits in the dark until you press a key, then the street lamps
  stutter back on. The LIGHT in the logo shares the city's power grid and cuts out with the lamps.
- **Records** for your best wave and score, lifetime kills, bosses slain and time survived, plus
  per-survivor stats, your favorite survivor and the zombie that ended the most of your runs.

## Quick start

The quickest way to play is the [online version](https://gonchi028.github.io/zombie-game/). It's
published to GitHub Pages by `.github/workflows/pages.yml` on every push to `main`.

To run it locally, note that the game is plain HTML, CSS and JavaScript ES modules. Browsers won't
load ES modules from `file://`, so serve the folder over HTTP:

```bash
git clone https://github.com/gonchi028/zombie-game.git
cd zombie-game
npm start                 # zero-dependency Node server → http://localhost:8080
```

There's nothing to install. If you don't have Node, any static server works:

```bash
python3 -m http.server 8080
```

Use a recent browser (Chrome, Edge, Firefox or Safari), on a computer, phone or tablet. Set the `PORT` environment
variable to serve on a different port.

## How to play

Each run loops through four steps:

1. **Survive the wave.** Zombies pour in from the dark. Kill them all to end the wave.
2. **Scavenge guns.** Your signature gun never runs dry, and your second slot holds the best gun
   you find on the streets.
3. **Build your run.** After each wave, every player picks 1 of 3 upgrade cards, with one reroll.
4. **Beat the boss.** Every 5th wave brings the Abomination or the Broodmother, and later both.

Everything you need is also in the **How to Play** screen, on the title menu and the pause menu.

### Survivors

| | Red, the Scout | Bruno, the Brawler | Mara, the Medic | Ivy, the Engineer |
| --- | --- | --- | --- | --- |
| Health | 100 | 150 | 110 | 100 |
| Speed | Fast | Slow | Average | Average |
| Signature gun | **Scout Carbine**: accurate and quick | **Sawed-Off**: two barrels, huge knockback | **Twin Pistols**: fast shots from alternating hands | **Nail Gun**: nails pierce 2 zombies |
| Ability | **Frag Grenade** (7s): a bouncing grenade | **Molotov** (9s): leaves a burning pool | **Med Station** (12s): drops at her feet and heals everyone standing in it | **Sentry Turret** (14s): shoots nearby zombies for 10 seconds |
| Passive | +20% reload speed, faster dash | Takes 15% less damage, extra knockback | Revives teammates 2× faster, regenerates 1 HP/s | Found guns carry 50% more ammo |

Red outruns the horde, and Bruno can take a beating and hits hardest up close. Mara keeps a team
alive and shines in co-op. Ivy turns any street corner into a defensive position.

### Weapons

You carry two guns. **Slot 1** is your survivor's signature gun, with unlimited reserve ammo.
**Slot 2** starts empty and holds whatever you find.

- Guns appear around the city during waves. The first comes about 7 seconds in, then one every
  18–30 seconds. Off-screen guns get an orange arrow at the edge of the screen.
- **Walk over a gun** to pick it up if your slot is empty. Walking over the same gun you already
  carry adds ammo.
- **A different gun** shows a prompt. Press the pickup key to swap, and your old gun drops on the
  ground with its ammo, so you can change your mind.
- When a found gun runs dry, you switch back to your signature gun automatically.

| Gun | Damage | Fire rate | Mag / reserve | Appears from | Notes |
| --- | --- | --- | --- | --- | --- |
| Scout Carbine | 15 | 6.5/s | 24 / ∞ | Red's signature | Accurate, quick reload |
| Sawed-Off | 7 × 11 | 3.2/s | 2 / ∞ | Bruno's signature | Huge knockback, short range |
| Twin Pistols | 10 | 8/s | 24 / ∞ | Mara's signature | Shots alternate between hands |
| Nail Gun | 12 | 5.5/s | 30 / ∞ | Ivy's signature | Nails pierce 2 zombies |
| Assault Rifle | 17 | 9/s | 30 / 210 | Wave 1 | Steady full-auto all-rounder |
| Shotgun | 7 × 16 | 1.7/s | 6 / 42 | Wave 1 | Wrecks anything close |
| SMG | 11 | 15/s | 40 / 280 | Wave 1 | Light hits, huge volume |
| Flamethrower | 4 + burn | 22/s | 100 / 300 | Wave 3 | Passes through crowds, sets zombies on fire |
| Sniper Rifle | 130 | 1.4/s | 5 / 30 | Wave 3 | Pierces 8 zombies |
| Tesla Gun | 20 | 5/s | 30 / 150 | Wave 3 | Lightning chains to 3 more zombies |
| Grenade Launcher | 75 (blast) | 1.9/s | 6 / 36 | Wave 5 | Lobbed shells burst on impact |
| Rocket Launcher | 30 + 120 blast | 1.1/s | 4 / 24 | Wave 5 | Huge blast radius, small magazine |
| Minigun | 12 | 24/s | 200 / 600 | Wave 5 | Spins up first, slows you while firing |

### Zombies

| Zombie | First seen | What to know |
| --- | --- | --- |
| Walker | Wave 1 | Slow and stubborn. The bulk of every wave. |
| Runner | Wave 2 | Fast and fragile. Keep moving. |
| Zombie Dog | Wave 3 | Lunges at you from range. Hard to outrun. |
| Spitter | Wave 4 | Keeps its distance and lobs acid. |
| Brute | Wave 4 | Huge health, shrugs off knockback. |
| Bloater | Wave 6 | Explodes up close and hurts everyone nearby, zombies included. Pop it early. |
| Lurker | Wave 7 | Nearly invisible in the dark, fast, and goes for your back. Your flashlight makes it cower and back away, and it won't follow you into lamp or fire light for a while. Listen for the whisper. |
| **The Abomination** | Boss, wave 5 | Charges, slams the ground and summons walkers. Bait it into a wall and it stuns itself. Road flares don't fool it. |
| **The Broodmother** | Boss, wave 10 | Hangs back and lobs barrages of acid. Rings on the ground show where each glob will land. She lays egg sacs that hatch into two runners each after 6 seconds, so pop them first. Get close and she backs away, and if you corner her she sprays acid all around her. Below half health she enrages and does everything faster. Road flares don't fool her either. |

### Waves

Every wave brings more zombies and tougher ones: more health, more speed and more damage. Up to 95
zombies can be alive at once in later waves. Co-op waves are 50% bigger.

**Boss waves** come every 5th wave. Wave 5 brings the Abomination and wave 10 the Broodmother, each
on their own. From wave 15 they come together, taking turns to lead the pack: two bosses on wave
15, three on waves 20 and 25, four on wave 30, and so on.

**Special waves.** From wave 3, every 3rd wave twists the rules. It's never a boss wave and never
the same twist twice in a row. Surviving one pays a **double survival bonus**, and the soundtrack
reacts to each.

| Special wave | From | What happens |
| --- | --- | --- |
| **Blackout** | Wave 3 | The street lights flicker and die. Only flashlights, fire and glowing eyes cut the dark. The lights come back when the wave is cleared. |
| **The Rush** | Wave 3 | Only runners and zombie dogs, 20% more of them, arriving almost twice as fast. The music speeds up. |
| **Fog** | Wave 6 | Thick fog rolls in. You can only see clearly close to your survivor, and flashlights reach less far. The Motion Tracker still sees through it. |
| **Heavy Hitters** | Wave 6 | Only brutes and bloaters. About a third as many zombies, but each one hits hard. |

The upgrade screen tells you what the next wave is, a special wave or a boss, so you can pick for
it (the Motion Tracker before a fog wave, say).

Clearing a wave gives a score bonus. Before the next wave starts, every survivor gets a little
health and ammo back, and fallen co-op partners rejoin. Your best wave and score are saved in the
browser.

### Pickups

Zombies sometimes drop pickups when they die:

| Pickup | Effect |
| --- | --- |
| Ammo | Reserve ammo for your found gun. Only drops while someone carries one. |
| Medkit | Heals 30 HP. Stays on the ground while you're at full health. |
| Rage | Double damage for 10 seconds. |
| Max Ammo | Refills every gun on the team. |
| **Road Flare** | Drops more often the more zombies crowd you. You can hold one. Throw it and zombies that can see it chase it for about 6 seconds, then it pops in a small explosion. |

### Upgrades

After each wave, each player picks 1 of 3 upgrade cards and gets one reroll. Cards are colored by
what they boost, and their frames show rarity: plain for common, double-framed for rare, foil and
glowing for epic. Epic cards get more common as the waves go on. Striped **trade-off** cards give a
big upside for a real downside.

<details>
<summary><b>All 33 upgrades</b></summary>

| Upgrade | Category | Rarity | Effect |
| --- | --- | --- | --- |
| Hollow Points | Offense | Common | +15% damage |
| Hair Trigger | Offense | Common | +12% fire rate |
| Tough Skin | Defense | Common | +25 max HP and heal 25 |
| Running Shoes | Mobility | Common | +8% move speed |
| Extended Mags | Ammo | Common | +35% magazine size |
| Speed Loader | Ammo | Common | +25% reload speed |
| Bandolier | Ammo | Common | +50% max reserve ammo, refills all ammo |
| Scavenger | Tech | Common | +60% pickup range, +30% drop chance |
| Adrenal Glands | Defense | Common | Regenerate 1 HP per second |
| Kevlar Vest | Defense | Common | Take 10% less damage |
| First Aid | Defense | Common | Fully heal right now |
| FMJ Rounds | Offense | Rare | Bullets pierce +1 zombie |
| Double Tap | Offense | Rare | +1 projectile per shot (+3 pellets for shotguns) |
| Deadeye | Offense | Rare | +10% chance to crit for ×2.5 damage |
| Ricochet | Offense | Rare | Bullets bounce off walls +1 time |
| Incendiary Rounds | Offense | Rare | 15% chance to set zombies on fire |
| Cryo Rounds | Offense | Rare | Hits slow zombies by 40% |
| Spiked Armor | Defense | Rare | Getting hit releases a 40-damage shockwave |
| Parkour | Mobility | Rare | -30% dash cooldown, dashing through zombies hurts them |
| Demolitions | Tech | Rare | -25% ability cooldown, +25% ability radius |
| Bloodthirst | Defense | Rare | Heal 1 HP for every kill |
| Stopping Power | Offense | Rare | +60% knockback and +10% damage |
| Motion Tracker | Tech | Rare | A radar that pings zombies around you |
| Deep Scan | Tech | Rare | +60% tracker range, and the tracker shows pickups and guns |
| Trigger Happy | Offense | Rare · trade-off | +35% fire rate, but +50% spread |
| Juggernaut | Defense | Rare · trade-off | +60 max HP, but -10% move speed |
| Explosive Rounds | Offense | Epic | 15% chance for hits to explode |
| Tesla Coil | Offense | Epic | 15% chance for hits to arc lightning to 3 zombies |
| Buzzsaw | Tech | Epic | A saw blade orbits you, shredding zombies |
| Combat Drone | Tech | Epic | A drone follows you and shoots zombies |
| Second Wind | Defense | Epic | Cheat death once: get back up with 50% HP |
| Glass Cannon | Offense | Epic · trade-off | +45% damage, but -30% max HP |
| Berserker | Offense | Epic · trade-off | Up to +60% damage and fire rate the lower your HP |

</details>

### Co-op

Pick **2 Players** on the title screen. Player 1 chooses a survivor, then player 2 chooses from the
other three.

- Player 1 uses keyboard + mouse. Player 2 uses the first gamepad, or the arrow keys with auto-aim.
  With two gamepads, player 1 can use the second one.
- When a survivor goes down, they have 30 seconds to be revived. Stand next to them for about 2
  seconds to bring them back, or 1 second if you're Mara.
- The run ends when nobody is left standing. Survivors who bled out rejoin at the start of the next
  wave.

## Controls

| Action | Player 1 (keyboard + mouse) | Player 2 (arrow keys) | Gamepad | Touch (player 1) |
| --- | --- | --- | --- | --- |
| Move | `W` `A` `S` `D` | Arrows | Left stick | Drag on the left half |
| Aim | Mouse | Auto-aim (nearest zombie) | Right stick | Drag on the right half |
| Shoot | Left click | `Enter` | RT | Automatic, at zombies in your light |
| Ability | `Q` / right click | `/` | LT / LB | Ability button |
| Dash | `Space` / `Left Shift` | `Right Shift` | A | Dash button |
| Reload | `R` | `.` | X | Reload button |
| Swap gun | `E` / wheel / `1` `2` | `,` | Y | Swap button (shows your other gun) |
| Pick up gun | `F` | `;` | X (near a gun) | Reload button (turns into TAKE) |
| Road flare | `G` | `'` | B | Flare button |
| Pause | `Esc` / `P` | | Start | `II` in the top-left corner |

These are the default keys. Both keyboard players can rebind theirs in **Settings → Keyboard
Controls**: pick an action, then press its new key. A key that's already in use swaps with the
action that had it, and Reset brings the defaults back. `Esc`, `P`, `M` and `N` stay reserved, and
the mouse buttons, wheel and `1` `2` keep their jobs.

`M` mutes everything and `N` turns the music on or off. Both are remembered between visits, along
with everything on the **Settings** screen (title menu or pause menu): sound and music volume,
screen shake, the hurt flash, rain, lightning, fullscreen and auto-fire. On the upgrade screen, press `1` `2` `3` to
pick a card and `R` to reroll. Menus work with the mouse, the arrow keys, a gamepad's D-pad or a
tap; on the Settings screen, left and right change the setting.

The touch controls show up when you touch the screen, and go away when you move a mouse. They cover
the whole screen, including the black bars at the sides of wide phones. The move and aim sticks
appear wherever your thumbs land and stay there until you lift. The left one only moves you; the right
one only points your flashlight, which stays put when you let go.

**What you light up, you shoot.** With auto-fire on, your gun turns to the zombie nearest the middle of
your light and fires. Shots are precise in the middle and sloppy at the edges, so point well. Anything
in the dark, behind you or in the shadow of a car is safe until you light it. The light keeps working
while your right thumb is on the buttons. Turn auto-fire off in Settings if you'd rather push the aim
stick further to shoot. Grenades, Molotovs and flares land on the zombie you're aiming at; Ivy's turret
always lands next to her. In co-op on a tablet, player 2 uses a gamepad.

On phones, the first "back" (such as Safari's edge swipe) pauses the run instead of leaving the page.

For fullscreen, tap the corner button on the title screen or next to the pause button (it's also in
Settings). iPhones don't let web pages go fullscreen, so there the button explains
how to add Last Light to the Home Screen instead: tap Share, then **Add to Home Screen**.

## Under the hood

- **No build step and no dependencies.** Plain ES modules, a `<canvas>` and a little DOM for the
  menus and HUD. The two pixel fonts ship in `fonts/`, so nothing loads from anywhere else.
  `server.js` is a ~30-line static file server.
- **Offline.** `sw.js` is a service worker that keeps a copy of every file the game loads. It tries
  the network first, so a new deploy reaches players straight away, and falls back to the copy when
  there's no connection. There's no file list to maintain: on the first visit, `main.js` hands it
  the files the page already loaded.
- **Pixel-perfect rendering.** The world renders to a 480×270 canvas scaled up with nearest-neighbor
  filtering. The DOM UI is sized in the same "game pixels" (`var(--s)` in the CSS), so the whole
  game stays crisp at any window size.
- **Art as code.** Every sprite is a palette-indexed string in `js/sprites.js`, baked to canvases at
  boot along with mirrored, hit-flash and corpse variants. The city is generated from a fixed seed,
  so it's the same every run.
- **Procedural animation.** Spring-driven squash and stretch, footstep bobs, leans, hit flinches and
  ragdoll deaths are layered on top of a few hand-drawn frames (`js/anim.js`).
- **Lighting.** A darkness layer is lit by flashlight cones raycast against walls, plus additive
  glows from lamps, fire, muzzle flashes and flares.
- **Zombie AI.** A Dijkstra flow field toward the players is recomputed a few times a second, so a
  horde of up to 95 zombies paths around buildings cheaply. A spatial grid handles crowd separation
  and hit tests.
- **Sound and music.** Every effect is synthesized with the Web Audio API from oscillators and
  filtered noise. The soundtrack (`js/music.js`) is a small step sequencer that schedules synthesized
  drums, bass, pads, arpeggios and bells slightly ahead of the audio clock. It switches between five
  moods (title, wave, boss, calm, game over) with crossfades. During waves, layers fade in as zombies
  close in on you. Pausing muffles and lowers it.

## Project layout

```
index.html          DOM shell: menus, HUD and the guide overlay the canvas
manifest.webmanifest  lets phones install the game to the Home Screen (fullscreen, landscape)
sw.js               service worker: caches the game so it plays offline
icons/              Home Screen icons, scaled up from the favicon's pixel zombie
fonts/              Press Start 2P and VT323 (latin subset) with their SIL Open Font Licenses
css/style.css       UI styling; 1 "game pixel" = var(--s)
server.js           tiny static server for `npm start`, plus the sandbox page at /dev
dev/                the sandbox's dev panel (never deployed)
.github/workflows/  pages.yml publishes the game to GitHub Pages on every push to main
docs/screenshots/   images for this README
js/
  main.js           boot, game loop, pause and menu wiring
  cinematic.js      the opening cinematic: camera path, radio captions, timed cues
  game.js           world simulation and rendering: combat, pickups, weapon drops, flares, lighting
  map.js            city generator, baked tile art, props and colliders, flow-field pathfinding
  player.js         survivor movement, dash, two-slot loadout, firing, abilities, saws and drones
  zombie.js         zombie AI: per-type behaviors, boss state machine, procedural poses
  waves.js          wave composition, scaling and spawn placement
  upgrades.js       upgrade card pool, categories, rarities and roll logic
  data.js           weapons, survivors and zombie base stats  ← start here to tune balance
  sprites.js        pixel art as palette strings, baked to canvases at boot
  zombieart.js      what the common zombies look like: heads, bodies and colors to mix
  anim.js           procedural animation: springs, poses, easing
  lighting.js       darkness overlay, raycast flashlight cones, additive glows
  weather.js        rain, puddles and their reflections, lightning
  particles.js      particles and permanent decals: blood, corpses, ragdolls, scorch marks
  tracker.js        motion tracker radar (Motion Tracker and Deep Scan upgrades)
  audio.js          procedural Web Audio sound effects
  ambience.js       rain, wind and distant city sounds under a run
  music.js          procedural adaptive soundtrack: step sequencer, synth instruments, moods
  input.js          keyboard, mouse, gamepad and touch input, plus per-player controllers
  touch.js          on-screen sticks and buttons for phones and tablets
  fullscreen.js     fullscreen toggle (with the prefixed API older iPads need)
  ui.js             menus, upgrade cards, HUD, weapon rack, settings and key binding screens
  settings.js       volumes, screen shake, hurt flash, rain, lightning and key bindings, saved in the browser
  records.js        lifetime records saved after every game over (shown on the Records screen)
  guide.js          the How to Play screen, built from the game's own data and sprites
  dom.js            small DOM helpers shared by the menus and the guide
  font.js           3×5 bitmap font for in-world text
  config.js         screen size, tile size, darkness level, player colors
  utils.js          math, random, pixel-drawing and storage helpers
```

## Tweaking and modding

- **Balance.** Weapon, survivor and zombie numbers live in `js/data.js`. Wave size and mix are in
  `js/waves.js` (`mix()` and `start()`), and the special waves are in `SPECIALS` in the same file.
  Each one sets its own zombie mix, size and spawn speed, and `SPECIAL_EVERY` controls how often
  they come. Which bosses show up on which wave is `bossLineup()` in the same file, and the
  Broodmother's timings (barrages, eggs, her acid burst) are in `BROOD` at the top of
  `js/zombie.js`. Gun drop timing is at the top of `js/game.js`
  (`FIRST_DROP`, `DROP_EVERY`, `MAX_DROPS`), and which guns show up when is in `pickDropWeapon()`.
  Road flare timing and lure radius are next to them (`FLARE_TIME`, `LURE_R`).
- **New gun.** Add an entry to `WEAPONS` in `js/data.js`, with a `tier` (1–3) so it can drop and a
  `desc` for the guide. Draw it in `GUN_ART` in `js/sprites.js`. It shows up in drops, the HUD and
  the How to Play guide automatically.
- **New survivor.** Add an entry to `CHARACTERS` in `js/data.js` with stats, a signature gun, an
  ability and the `abilityIcon` shown on the HUD. Draw a head, a body and a palette in
  `js/sprites.js` and register them in `SPR.players`. Character select and the guide pick it up
  automatically. A brand-new ability also needs code in `useAbility()` in `js/game.js`. Thrown
  abilities that set something up where they land, like the med station and turret, go through
  `deploy()`.
- **New zombie or boss.** Add an entry to `ZOMBIES` in `js/data.js` (a `boss` block makes it a boss:
  HUD bar, banners, immune to flares), its art to `LOOKS` in `js/zombieart.js`, and its eyes, motion
  and behavior in `js/zombie.js`. Try it in the [sandbox](#sandbox) before adding it to a wave in
  `js/waves.js`; it shows up in the sandbox's spawn list on its own.
- **New upgrade.** Add an entry to `UPGRADES` in `js/upgrades.js` with an `apply(player)` function,
  and an optional `cond(player)` to control when it can be offered. Add its id to a `CATEGORY` list
  to give the card its color.
- **Music.** Each mood in `js/music.js` is a method that gets called once per 16th note. Change the
  chords, bass patterns or tempo in the `WAVE`, `BOSS` and `CALM` tables at the top, or the
  volume in `VOLUME`.
- **New art.** Sprites are strings in `js/sprites.js`. Each character is a palette key, and `.` is
  transparent.
- **Intro.** The opening cinematic is a list of timed cues in `js/cinematic.js`: the radio lines
  are in `LINES`, the camera path is `this.path`, and everything else is in `this.cues`. It plays
  once, then `ll_intro_seen` in `localStorage` remembers it. The sandbox can replay it and forget
  that it was seen.
- **Debugging.** The live game object is `window.__game` in the browser console.

## Sandbox

A dev-only arena for trying out zombies and bosses. Run `npm start` and open
[localhost:8080/dev](http://localhost:8080/dev). It's the real game with a panel beside it, and it
starts you straight into an empty arena with no waves. Nothing in `js/` knows about it: `server.js`
serves `index.html` with the panel from `dev/` added, and the panel hooks into the running game from
the outside. The GitHub Pages deploy never copies `server.js` or `dev/`, so none of it ships.

- **Spawn** any zombie type, including bosses and egg sacs, at the cursor or off-screen (to test
  pathfinding), 1 to 25 at a time, with the health, speed and damage it would have on any wave.
  Click a type and then click the map; Shift-click keeps placing.
- **Inspect** a zombie with Alt-click: its health, AI state and every timer it's using, live. Each
  timer has a **0** button that runs it out, so you can make a boss do a move right now.
- **Overlay**: hitboxes (cyan is what walls and the crowd push against, pink is what bullets hit),
  health bars, boss AI states, and a line to whoever the selected zombie is chasing (yellow when it
  can see them).
- **World**: slow motion or 2× speed, freeze the AI, turn the darkness off to look at the art, or
  turn on a special wave's look (blackout, fog).
- **Real waves**: play any wave exactly as it comes in a run, boss lineup included, then go back to
  the arena.
- **Player**: god mode, free abilities and flares, any gun or upgrade, and a hit log showing how
  much damage you took, how fast, and from what. God mode still plays every hit, so the log shows
  real numbers.

Sandbox runs never touch your best score or Records. The panel remembers its settings; `` ` ``
hides it.
