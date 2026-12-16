// Your racer's look: the driver (name, body, skin, eyes, hat, mouth, outfit) and the kart's paint.
//
// This file is plain data with no graphics, so a game server can use it too. A racer's look is
// stored and sent between players as a small JSON object of ids (never raw colours or models), and
// everything read back, from storage or from another player, goes through readLook() first: an
// unknown id falls back to the default, so a newer or older game, or a broken message, can never
// build something odd.

export const LOOK_VERSION = 1;

// One palette for everything, so every choice is a colour that looks good in the game.
// Ids are what gets saved and sent; the order here is only the order on screen.
export const COLORS = [
  { id: 'lilac', name: 'Lilac', hex: 0xb79ced },
  { id: 'sun', name: 'Sun', hex: 0xffc93c },
  { id: 'tomato', name: 'Tomato', hex: 0xff3d4a },
  { id: 'tangerine', name: 'Tangerine', hex: 0xff7a1a },
  { id: 'peach', name: 'Peach', hex: 0xffb38a },
  { id: 'pink', name: 'Bubblegum', hex: 0xff5fa2 },
  { id: 'lime', name: 'Lime', hex: 0x9ccc4f },
  { id: 'mint', name: 'Mint', hex: 0x6fd8a8 },
  { id: 'sky', name: 'Sky', hex: 0x5cc8ff },
  { id: 'ocean', name: 'Ocean', hex: 0x2f6bff },
  { id: 'grape', name: 'Grape', hex: 0x7a4fd0 },
  { id: 'cream', name: 'Cream', hex: 0xfff6e6 },
  { id: 'slate', name: 'Slate', hex: 0x55506a },
  { id: 'ink', name: 'Ink', hex: 0x2d2a3a },
];

// The kart can keep the colours it was made with.
const STOCK = { id: 'stock', name: 'As built', hex: null };

// Every choice, in the order the screen shows them. The first option is the default.
export const LOOK_OPTIONS = {
  body: [
    { id: 'blob', name: 'Blob' },
    { id: 'bean', name: 'Bean' },
    { id: 'cube', name: 'Cube' },
    { id: 'round', name: 'Round' },
  ],
  skin: COLORS,
  eyes: [
    { id: 'one', name: 'One eye' },
    { id: 'two', name: 'Two eyes' },
    { id: 'three', name: 'Three eyes' },
    { id: 'visor', name: 'Visor' },
    { id: 'sleepy', name: 'Sleepy' },
    { id: 'grumpy', name: 'Grumpy' },
    { id: 'specs', name: 'Specs' },
  ],
  hat: [
    { id: 'antenna', name: 'Antenna' },
    { id: 'cap', name: 'Cap' },
    { id: 'beanie', name: 'Beanie' },
    { id: 'crown', name: 'Crown' },
    { id: 'horns', name: 'Horns' },
    { id: 'propeller', name: 'Propeller' },
    { id: 'headphones', name: 'Headphones' },
    { id: 'bow', name: 'Bow' },
    { id: 'sprout', name: 'Sprout' },
    { id: 'none', name: 'Nothing' },
  ],
  hatColor: [COLORS[1], ...COLORS.filter((c) => c.id !== 'sun')],
  mouth: [
    { id: 'smile', name: 'Smile' },
    { id: 'grin', name: 'Grin' },
    { id: 'frown', name: 'Frown' },
    { id: 'flat', name: 'Flat' },
    { id: 'ooh', name: 'Ooh' },
    { id: 'none', name: 'None' },
  ],
  outfit: [
    { id: 'none', name: 'Nothing' },
    { id: 'jersey', name: 'Jersey' },
    { id: 'puffer', name: 'Puffer' },
    { id: 'overalls', name: 'Overalls' },
    { id: 'dress', name: 'Dress' },
    { id: 'scarf', name: 'Scarf' },
    { id: 'robot', name: 'Robot' },
    { id: 'hoodie', name: 'Hoodie' },
    { id: 'cardigan', name: 'Cardigan' },
    { id: 'apron', name: 'Apron' },
  ],
  outfitColor: [COLORS[2], ...COLORS.filter((c) => c.id !== 'tomato')],
  paint: [STOCK, ...COLORS],
  trim: [STOCK, ...COLORS],
};

export const LOOK_KEYS = Object.keys(LOOK_OPTIONS);
export const NAME_LENGTH = 16;

const NAMES = ['Wobbles', 'Zippy', 'Bloop', 'Turbo Tim', 'Squish', 'Nitro Nell', 'Pip', 'Dash',
  'Boing', 'Skids', 'Mo Mentum', 'Gizmo', 'Flick', 'Rally Ray', 'Noodle', 'Wheelie'];

export const colorHex = (id) => COLORS.find((c) => c.id === id)?.hex ?? null;

// A name to show above a racer: printable, single spaces, at most NAME_LENGTH letters.
// Control characters and the ones that flip text direction are taken out (the joiner that glues
// emoji together stays), so a name cannot break the screen or pretend to be someone else's.
// Letters are counted as they look (a Thai vowel mark or an emoji with a skin tone counts as
// one), and a letter piled high with marks is dropped.
const letters = typeof Intl.Segmenter === 'function'
  ? (text) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment)
  : (text) => [...text];

export function cleanName(name) {
  if (typeof name !== 'string') return '';
  const kept = name.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}]|(?!\u200d)\p{Cf}/gu, '').replace(/\s+/g, ' ').trim();
  return letters(kept).filter((l) => [...l].length <= 8).slice(0, NAME_LENGTH).join('').trim();
}

export const randomName = () => NAMES[Math.floor(Math.random() * NAMES.length)];

export function defaultLook(name = randomName()) {
  return { name, ...Object.fromEntries(LOOK_KEYS.map((key) => [key, LOOK_OPTIONS[key][0].id])) };
}

// Any choice picked at random, keeping the name.
export function randomLook(name = randomName()) {
  const pick = (list) => list[Math.floor(Math.random() * list.length)].id;
  return { name, ...Object.fromEntries(LOOK_KEYS.map((key) => [key, pick(LOOK_OPTIONS[key])])) };
}

// Turns anything (saved, sent, or made up) into a look the game can build.
export function readLook(data, fallbackName = randomName()) {
  const from = data && typeof data === 'object' ? data : {};
  const look = { name: cleanName(from.name) || fallbackName };
  for (const key of LOOK_KEYS) {
    const options = LOOK_OPTIONS[key];
    look[key] = options.some((o) => o.id === from[key]) ? from[key] : options[0].id;
  }
  return look;
}

// --- A whole racer, as sent to other players: the look and the four garage parts. ---
// parts lists the allowed part ids for each kind: { vehicle: ['kart', ...], ... }. It is passed
// in, not imported, so this file stays free of the garage screen and the graphics.

// char: the roster id of the driver they picked (roster.js), left out by older games.
export function toWire(look, partIds, char) {
  return { v: LOOK_VERSION, ...(char ? { char } : {}), look: readLook(look), parts: { ...partIds } };
}

// allowedChars: the roster ids (roster.js CHARACTER_IDS). An unknown or missing char gives
// 'custom': the sender's own look, which readLook has already made safe.
export function fromWire(data, allowedParts, allowedChars = []) {
  const from = data && typeof data === 'object' ? data : {};
  const parts = {};
  for (const [kind, ids] of Object.entries(allowedParts)) {
    parts[kind] = ids.includes(from.parts?.[kind]) ? from.parts[kind] : ids[0];
  }
  const char = allowedChars.includes(from.char) ? from.char : 'custom';
  return { v: LOOK_VERSION, char, look: readLook(from.look, 'Racer'), parts };
}

// --- Saving on this computer ---

const KEY = 'kart-look';

export function loadLook() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* start fresh */ }
  return readLook(saved);
}

export function saveLook(look) {
  localStorage.setItem(KEY, JSON.stringify({ v: LOOK_VERSION, ...readLook(look) }));
}
