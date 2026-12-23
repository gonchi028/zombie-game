// What the horde wears. Zombies are built from parts: a head, a body and a palette, so a crowd is made
// of people who used to be different. Whatever the look, the eyes stay put (zombie.js makes them glow
// at fixed spots) and each type keeps its own eye color and shape, so you can still tell them apart.
//
// Palette keys: o outline, S/s skin, H hair, E eyes, m mouth, r blood, B/b shirt, P trousers, F shoes,
// T/V hat and brim, W white, y yellow, R brain.
import { mulberry32 } from './utils.js';

const O = '#120e14';

// ------------------------------------------------------------------ heads (12 x 9, eyes on row 4)
const face = ['.oSEESSEESo.', '.oSSSSSSSSo.', '.oSSmmmmSSo.', '.osSSSSSSso.', '..oossssoo..'];
const HEADS = {
  bald: ['...oooooo...', '..oSHSSHSo..', '.oSSSsSSSSo.', '.oSSSSSSsSo.', ...face],
  short: ['...oooooo...', '..oHHHHHHo..', '.oHHHHHHHHo.', '.oHHSHSSHHo.', ...face],
  messy: ['..oHooHoHo..', '.oHHHHHHHHo.', '.oHHHHHHHHo.', '.oHSHSSHSHo.', ...face],
  long: ['...oooooo...', '..oHHHHHHo..', '.oHHHHHHHHo.', 'oHHSHSSSSHHo', 'oHSEESSEESHo', 'oHSSSSSSSSHo', 'oHSSmmmmSSHo', 'oHsSSSSSSsHo', 'oHoossssooHo'],
  bun: ['....oHHo....', '..ooHHHHoo..', '.oHHHHHHHHo.', '.oHHSSSSHHo.', '.oHEESSEEHo.', ...face.slice(1)],
  cap: ['...oooooo...', '..oTTTTTTo..', '.oTTTTTTTTo.', '.oVVVVVVVVVo', ...face],
  beanie: ['...oooooo...', '..oTTTTTTo..', '.oTTTTTTTTo.', '.oVTVTVTVTo.', ...face],
  police: ['..oooooooo..', '.oTTTTTTTTo.', '.oTTTyyTTTo.', '.oVVVVVVVVo.', ...face],
  hardhat: ['...oooooo...', '..oTTVVTTo..', '.oTTTVVTTTo.', 'oTTTTTTTTTTo', ...face],
  // the top of the skull is gone
  skull: ['.....oooo...', '..ooorRRro..', '.oSSrRrRRro.', '.oSSSrrRrSo.', '.oSEESSEESo.', '.oSSSSSSrSo.', '.oSSmmmmSSo.', '.osSSSSSSso.', '..oossssoo..'],
  // half the jaw is gone, teeth showing
  jaw: ['...oooooo...', '..oSHHSHSo..', '.oHSSsSSHSo.', '.oSSSSSSsSo.', '.oSEESSEESo.', '.oSSSSSrrSo.', '.oSSWmWmWro.', '.osSmWmWrro.', '..ooossroo..'],
  mohawk: ['....oHHo....', '..ooHHHHoo..', '.oSSHHHHSSo.', '.oSSSHHSSSo.', ...face],
  hood: ['...oooooo...', '..oBBBBBBo..', '.oBBBBBBBBo.', '.oBbbbbbbBo.', '.oBEESSEEBo.', '.oBSSSSSSBo.', '.oBSmmmmSBo.', '.obBSSSSBbo.', '..oobbbboo..'],
  headband: ['...oooooo...', '..oHHHHHHo..', '.oHHHHHHHHo.', '.oTTTTTTTTo.', ...face],
};

// ------------------------------------------------------------------ bodies (12 x 4)
const BODIES = {
  reach: ['..oBBBBBooo.', '.oBBrBBBSSSo', '.obBBBBBSSo.', '..oPPPPPoo..'],
  slump: ['..oBBBBBBo..', '.oBBBrBBBBo.', '.oSbBBBBbSo.', '..oPPPPPPo..'],
  // one arm torn off at the shoulder
  stump: ['..oBBBBBro..', '.oBBBBBBrro.', '.oSbBBBbro..', '..oPPPPPo...'],
  // chest torn open down to the ribs
  ribs: ['..oBBsSBooo.', '.oBsWrWsSSSo', '.obrWrWBSSo.', '..oPPPPPoo..'],
  stripes: ['..oBbBbBooo.', '.oBbBbBbSSSo', '.oBbBbBbSSo.', '..oPPPPPoo..'],
  suit: ['..oBWrWBooo.', '.oBBWrWBBSSo', '.obBBrBBBSo.', '..oPPPPPoo..'],
  officer: ['..oBBBBBooo.', '.oByBBBBBSSo', '.obBBBBBBSo.', '..oFFyFFoo..'],
  vest: ['..oTTTTTooo.', '.oTyyyyyBSSo', '.oTTTTTTBSo.', '..oPPPPPoo..'],
  nurse: ['..oWWWWWooo.', '.oWWrrWWWSSo', '.oWWrrWWWSo.', '..oWWWWWoo..'],
  gown: ['..oBBBBBooo.', '.oBbBBbBSSSo', '.oBBbBBBSSo.', '..oBBbBBoo..'],
  dress: ['..oBBBBBo...', '.oSBBrBBSo..', '.oSoBBBBoSo.', '..oBBBBBBo..'],
  bare: ['..oSSSSSooo.', '.oSSsSSrSSSo', '.osSSSsSSSo.', '..oPPPPPoo..'],
};
const LEGS = [
  ['..oPPooPPo..', '..oPPooPPo..', '..oFFooFFo..'],
  ['..oPPooPPo..', '..oFFooPPo..', '..ooo.oFFo..'],
  ['..oPPooPPo..', '..oPPooFFo..', '..oFFo.ooo..'],
];

// ------------------------------------------------------------------ colors
const SKINS = [['#7f9a62', '#5d7447'], ['#8e9e74', '#6a7852'], ['#72896a', '#55674f'], ['#9a9a7c', '#74745a'], ['#6c7f58', '#4e5e40'], ['#87937f', '#646f5f']];
const HAIRS = ['#2e2a22', '#5a3c22', '#8a6a34', '#6e6a64', '#7a3420', '#1e1c22'];
const SHIRTS = [
  ['#4f6180', '#3a4760'], ['#735236', '#553b26'], ['#6a2a2a', '#4d1d1d'], ['#4d4d52', '#38383c'], ['#857b55', '#645c3f'], ['#3f6a64', '#2d4d49'],
  ['#7a4a6a', '#58344c'], ['#b0a890', '#857d68'], ['#a0602a', '#74441c'], ['#38507a', '#283a5a'],
];
const PANTS = ['#2f3340', '#3b3326', '#29303a', '#403838', '#4a4a3a', '#2a3a52'];

function pal(skin, shirt, pants, extra = {}) {
  return {
    o: O, S: skin[0], s: skin[1], H: '#2e2a22', E: '#f5e56b', m: '#4a1010', r: '#7a1616', B: shirt[0], b: shirt[1], P: pants, F: '#1a1714',
    T: '#5a2a2a', V: '#3a1a1a', W: '#c4beb0', y: '#d9b43a', R: '#c07078', ...extra,
  };
}
const person = (head, body, colors) => ({ frames: LEGS.map((legs) => [...HEADS[head], ...BODIES[body], ...legs]), pal: colors });

// ------------------------------------------------------------------ walkers: everyone who was in the city
function walkers() {
  const r = mulberry32(5);
  const any = (list) => list[Math.floor(r() * list.length)];
  // the first one is the classic: bald, blue shirt, arm out (the guide shows it)
  const out = [person('bald', 'reach', pal(SKINS[0], SHIRTS[0], PANTS[0]))];
  // everyday people: each head and body turns up about equally often, in random colors
  const heads = ['short', 'long', 'bald', 'messy', 'cap', 'skull', 'bun', 'beanie', 'jaw'];
  const bodies = ['reach', 'slump', 'stripes', 'stump', 'reach', 'dress', 'ribs', 'slump', 'suit', 'stump', 'bare'];
  for (let i = 0; i < 24; i++) {
    const hat = any(SHIRTS);
    out.push(person(heads[i % heads.length], bodies[(i * 4 + (i / 9 | 0)) % bodies.length], pal(any(SKINS), any(SHIRTS), any(PANTS), { H: any(HAIRS), T: hat[0], V: hat[1] })));
  }
  // and the ones who were still at work
  const navy = ['#2c3a5e', '#1e2842'];
  out.push(
    person('police', 'officer', pal(SKINS[1], navy, '#1e2436', { T: navy[0], V: '#14141c' })),
    person('bald', 'officer', pal(SKINS[4], navy, '#1e2436')),
    person('bun', 'nurse', pal(SKINS[3], SHIRTS[7], '#b4aea0', { H: '#5a3c22' })),
    person('hardhat', 'vest', pal(SKINS[0], SHIRTS[3], '#3a3e4a', { T: '#c8642a', V: '#e0b040' })),
    person('messy', 'gown', pal(SKINS[5], ['#8fb0b4', '#6a8a90'], '#8a937c', { F: '#6a7852', H: '#6e6a64' })),
    person('short', 'suit', pal(SKINS[2], ['#2c2c34', '#1e1e26'], '#26262e', { H: '#6e6a64' })),
  );
  return out;
}

// runners: young, quick, red-eyed. Hoods, mohawks and sportswear
function runners() {
  const pale = [['#a3a88a', '#7f8468'], ['#9aa084', '#767a62'], ['#a8a294', '#827c6e']];
  const E = '#ff4a3a';
  return [
    person('bald', 'reach', pal(pale[0], ['#8a2020', '#621616'], '#2a2a36', { E })),
    person('hood', 'reach', pal(pale[1], ['#2e2e34', '#1c1c22'], '#3a3a50', { E })),
    person('hood', 'stump', pal(pale[2], ['#8a2020', '#5a1414'], '#26262e', { E })),
    person('hood', 'slump', pal(pale[0], ['#4a5a3a', '#344028'], '#2a2a36', { E })),
    person('mohawk', 'bare', pal(pale[1], SHIRTS[3], '#26262e', { E, H: '#a83a2a' })),
    person('mohawk', 'ribs', pal(pale[2], ['#26262c', '#18181e'], '#30303c', { E, H: '#4a8a4a' })),
    person('headband', 'stripes', pal(pale[0], ['#b0b0a8', '#8a2020'], '#8a2020', { E, T: '#c03028', F: '#c4beb0' })),
    person('long', 'bare', pal(pale[1], SHIRTS[3], '#2a3a52', { E, H: '#1e1c22' })),
  ];
}

// spitters: skin gone green, mouths glowing with acid
function spitters() {
  const E = '#b4ff4a', m = '#8aff3a';
  const green = [['#6a8f4a', '#4d6a34'], ['#5e8a52', '#44663a'], ['#7a9640', '#586e2c']];
  return [
    person('bald', 'reach', pal(green[0], ['#3a4a3a', '#2a362a'], '#2a3a2a', { E, m })),
    person('long', 'dress', pal(green[1], ['#54604a', '#3c4634'], '#4e6a3c', { E, m, H: '#26301e' })),
    person('jaw', 'gown', pal(green[2], ['#7a9a8a', '#587468'], '#586e2c', { E, m: '#a8ff5a', r: '#5aa82a', F: '#4d6a34' })),
    person('skull', 'ribs', pal(green[0], ['#4a4436', '#342f26'], '#2e3428', { E, m, r: '#4a8a22', R: '#a8e04a' })),
  ];
}

// ------------------------------------------------------------------ brutes and bloaters (16 x 20, eyes on row 3)
const BIG_HEADS = {
  bald: ['.....oooooo.....', '....oSSSSSSo....', '...oSSSSSSSSo...', '...oSEESSEESo...', '...oSSSSSSSSo...', '...oSSmmmmSSo...'],
  hardhat: ['....oooooooo....', '...oTTTVVTTTo...', '..oTTTTTTTTTTo..', '...oSEESSEESo...', '...oSSSSSSSSo...', '...oSSmmmmSSo...'],
  helmet: ['....oooooooo....', '...oTTTVVTTTo...', '...oTTTVVTTTo...', '...oTEESSEETo...', '...oTTWWWWTTo...', '...oTSmmmmSTo...'],
  beard: ['.....oooooo.....', '....oSHSSHSo....', '...oHSSSSSSHo...', '...oSEESSEESo...', '...oHSSSSSSHo...', '...oHHmmmmHHo...'],
  skull: ['......ooooo.....', '....oorRRRro....', '...oSrRRrRrSo...', '...oSEESSEESo...', '...oSSSSSSrSo...', '...oSSmmmmSSo...'],
};
const arms = (mid) => ['..ooosSSSSsooo..', '.oSSoBBBBBBoSSo.', 'oSSSBBBBBBBBSSSo', ...mid, 'oSoBBBBBBBBBBoSo', 'oSooBBBBBBBBooSo', '.o..oPPPPPPo..o.'];
const BIG_BODIES = {
  torn: arms(['oSSBBBBBBBBBBSSo', 'oSSBBBBsSBBBBSSo', 'oSSBBBsSSsBBBSSo', 'oSSBBBBsSBBBBSSo']),
  apron: arms(['oSSBWWWWWWWWBSSo', 'oSSBWWrrWWWWBSSo', 'oSSBWrrrrWWWBSSo', 'oSSBWWrWWWrWBSSo']),
  overalls: arms(['oSSBTBBBBBBTBSSo', 'oSSBTTTTTTTTBSSo', 'oSSBTTyTTyTTBSSo', 'oSSBTTTTTTTTBSSo']),
  jersey: arms(['oSSBBBBBBBBBBSSo', 'oSSBBWWBWWWBBSSo', 'oSSBBBWBBBWBBSSo', 'oSSBBWWWBBWBBSSo']),
  bare: arms(['oSSSSSSSSSSSSSSo', 'oSSSSsSSSSsSSSSo', 'oSSSSSrrSSSSSSSo', 'oSSSsSSrrSSsSSSo']).map((r, i) => (i < 9 ? r.replace(/B/g, 'S') : r)),
  // swollen fit to burst, sores all over
  sores: arms(['oSSBBBLLBBBBBSSo', 'oSSBBBLLBBLBBSSo', 'oSSBLBBBBBBBBSSo', 'oSSBBBBBLLBBBSSo']),
};
const BIG_LEGS = [
  ['....oPPooPPo....', '....oPPooPPo....', '....oFFooFFo....', '................'],
  ['....oPPooPPo....', '....oFFooPPo....', '....ooo.oFFo....', '................'],
  ['....oPPooPPo....', '....oPPooFFo....', '....oFFo.ooo....', '................'],
];
const big = (head, body, colors) => ({ frames: BIG_LEGS.map((legs) => [...BIG_HEADS[head], ...BIG_BODIES[body], ...legs]), pal: colors });

function brutes() {
  const X = { E: '#ffcf4a', m: '#3a0a0a' };
  const skin = [['#8a9a6a', '#6a7850'], ['#7c8c66', '#5e6c4c'], ['#94906c', '#706c50']];
  return [
    big('bald', 'torn', pal(skin[0], ['#c8c0a8', '#9a927a'], '#3a3a48', X)),
    big('bald', 'torn', pal(skin[1], ['#54607a', '#3c465a'], '#2f2f3a', X)),
    big('beard', 'apron', pal(skin[2], ['#5a4a44', '#40342f'], '#34343c', { ...X, H: '#4a2e1c', W: '#b8b0a0', r: '#8a1a1a' })), // the butcher
    big('hardhat', 'overalls', pal(skin[0], ['#8a3a2a', '#642a1e'], '#34507a', { ...X, T: '#34507a', V: '#e0b040' })),
    big('helmet', 'jersey', pal(skin[1], ['#6a2434', '#4c1a26'], '#b0a890', { ...X, T: '#6a2434', V: '#c4beb0' })), // the linebacker
    big('skull', 'bare', pal(skin[2], ['#94906c', '#706c50'], '#40342f', X)),
  ];
}

function bloaters() {
  const X = { E: '#e8ff6a', m: '#2a3a0a', L: '#d8e85a' };
  return [
    big('bald', 'torn', pal(['#a4a456', '#80803e'], ['#b8b36a', '#6f8a2c'], '#4a4430', X)),
    big('bald', 'sores', pal(['#98a04a', '#747a34'], ['#a8a85a', '#7c8a34'], '#3a3a2c', X)),
    big('beard', 'sores', pal(['#aca05a', '#887c40'], ['#8a7a4a', '#6a5c34'], '#4a3a30', { ...X, H: '#5a4a22' })),
  ];
}

// ------------------------------------------------------------------ dogs (14 x 10)
const DOG = [
  ['..........oo..', '.........oDDo.', 'o.......oDDEDo', 'Do.oooooCCDDDo', '.oDDDDDDDDDmmo', '.oDdDdDdDDDoo.', '..oDDDDDDDo...', '..oDooooDDo...', '..oDo..oDo....', '..oo...oo.....'],
  ['..........oo..', '.........oDDo.', 'o.......oDDEDo', 'Do.oooooCCDDDo', '.oDDDDDDDDDmmo', '.oDdDdDdDDDoo.', '..oDDDDDDDo...', '..oDooooDo....', '.oDo....oDo...', '.oo......oo...'],
];
function dogs() {
  const E = '#ff3a2a', m = '#8a1a1a';
  // coat, what shows on the flank (spots or bare ribs), and a collar on the ones that had a home
  return [['#5a4a3a', '#5a4a3a', '#5a4a3a'], ['#34302e', '#b0a690', '#34302e'], ['#7a6a4a', '#54442c', '#a8322c'], ['#6a6a6c', '#8a1a1a', '#6a6a6c'], ['#4a3022', '#8a7a60', '#3a6aa0']]
    .map(([D, d, C]) => ({ frames: DOG, pal: { o: O, D, d, C, E, m } }));
}

// ------------------------------------------------------------------ lurkers (12 x 16)
// Long-armed things that have been in the dark too long. The fourth frame is for when they're caught in
// the light: arms up over the eyes.
const LURKER = [
  '............', '...oooooo...', '..oSSSSSSo..', '.oSSsSSsSSo.', '.oSEESSEESo.', '.oSSSSSSSSo.', '.oSsmmmmsSo.', '..osWmWmso..',
  '.oossssssoo.', 'oSSoBBBBoSSo', 'oSobBBBBboSo', 'oSooBBBBooSo', 'oSo.oBBo.oSo', 'oWooosSoooWo',
];
const LURKER_LEGS = [['..oSSooSSo..', '..oSSooSSo..'], ['..oSSooSSo..', '..ooo.oSSo..'], ['..oSSooSSo..', '..oSSo.ooo..']];
const LURKER_COWER = [
  '............', '............', '...oooooo...', '..oSSSSSSo..', '.oSSsSSsSSo.', 'oSSSSSSSSSSo', 'oSsSSssSSsSo', 'oWSSooooSSWo',
  '.oSSSssSSSo.', '..oSSSSSSo..', '..oBBBBBBo..', '..obBBBBbo..', '..oBBBBBBo..', '...osSSso...', '..oSSooSSo..', '..oSSooSSo..',
];
function lurkers() {
  const frames = [...LURKER_LEGS.map((legs) => [...LURKER, ...legs]), LURKER_COWER];
  return [['#7a6f8c', '#564c68', '#2c2836', '#1e1b28'], ['#6f7690', '#4c5269', '#33282e', '#241b20'], ['#8a7686', '#625262', '#26262e', '#1a1a22']]
    .map(([S, s, B, b]) => ({ frames, pal: { o: O, S, s, B, b, E: '#dfe6ff', m: '#1c0c18', W: '#d8d0dc' } }));
}

// type -> list of looks, each { frames: rows of pixels per walk frame, pal }
export const LOOKS = { walker: walkers(), runner: runners(), spitter: spitters(), brute: brutes(), bloater: bloaters(), dog: dogs(), lurker: lurkers() };
