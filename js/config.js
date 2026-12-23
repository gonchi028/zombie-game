// Global constants shared by every module.
export const VIEW_W = 480;
export const VIEW_H = 270;
export const TILE = 16;

// How dark the night is (alpha of the darkness overlay).
export const AMBIENT_DARK = 0.8;

// Survivors' flashlights: half the angle of the bright cone (radians), how far it reaches, and how much
// of that thick fog takes away. On phones, whatever is lit gets shot (TouchController in input.js).
export const FLASHLIGHT = { spread: 0.42, range: 165, fogLoss: 70 };

export const PLAYER_COLORS = ['#ff5a4e', '#4fb2ff'];
