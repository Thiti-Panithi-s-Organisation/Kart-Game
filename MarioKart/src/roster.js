// The drivers you can pick: who they are, how they look, how they move and what they say.
//
// Plain data with no graphics, like character.js, so a game server can use it too. A player picks
// a driver by id; only the id is saved or sent, and readCharacter() turns anything unknown back
// into a real choice. 'custom' is the driver you make yourself in the garage.
//
// How the moves look is in driver.js; here each driver just names theirs.
//   idle:    standing around on the picker screen (loops)
//   select:  the moment you pick them (plays once, then back to idle)
//   victory: winning (loops)
//   race:    how they sit and react in the kart

import { readLook } from './character.js';

export const CUSTOM_ID = 'custom';

// Things a driver can say something about. A racer that has no line for one says nothing.
export const EVENTS = ['select', 'start', 'boost', 'hit', 'overtake', 'overtaken', 'win', 'lose'];

export const ROSTER = [
  {
    id: 'wobbles',
    name: 'Wobbles',
    bio: 'The very first Wobble Racer. Has never read the rules, wins anyway, and still cannot explain how.',
    traits: ['Cheerful', 'Clumsy', 'Lucky'],
    color: 'lilac',
    look: { body: 'blob', skin: 'lilac', eyes: 'one', hat: 'antenna', hatColor: 'sun', paint: 'stock', trim: 'stock', mouth: 'smile', outfit: 'jersey', outfitColor: 'tomato' },
    moves: { idle: 'bounce', select: 'jump', victory: 'wobbleDance', race: { style: 'happy', lean: 1, bob: 1 } },
    lines: {
      select: ['Wheee! Me again!', 'Wobble wobble!'],
      start: ['Which pedal was go?'],
      boost: ['Zoooom!', 'Hee hee!'],
      hit: ['Oof! Still wobbly!', 'Boing!'],
      overtake: ['Beep beep, coming through!'],
      overtaken: ['Hey, wait for me!'],
      win: ['I won? I won!', 'Best day ever!'],
      lose: ['That was fun anyway!'],
    },
  },
  {
    id: 'pip',
    name: 'Pip',
    bio: 'Grew a third eye from worrying so much and now watches the road, the mirrors and the sky at once. Drives fastest when scared, which is always.',
    traits: ['Nervous', 'Watchful', 'Quick'],
    color: 'sky',
    look: { body: 'round', skin: 'sky', eyes: 'three', hat: 'propeller', hatColor: 'sun', paint: 'sky', trim: 'cream', mouth: 'ooh', outfit: 'puffer', outfitColor: 'tangerine' },
    moves: { idle: 'fidget', select: 'startle', victory: 'disbeliefSpin', race: { style: 'tense', lean: 0.6, bob: 1.4 } },
    lines: {
      select: ['M-me? Oh no. Okay!', 'I checked my tyres nine times.'],
      start: ['Too fast, too fast, too fast!'],
      boost: ['Aaaaaah!'],
      hit: ['I knew it! I KNEW it!'],
      overtake: ['Sorry! Sorry! Excuse me!'],
      overtaken: ['Please be careful!'],
      win: ['Did... did that really happen?'],
      lose: ['At least nobody saw. Everybody saw.'],
    },
  },
  {
    id: 'brick',
    name: 'Brick',
    bio: 'Square, red and grumpy before breakfast. Builds walls for a living and knits tiny jumpers for snails in secret. Do not mention the jumpers.',
    traits: ['Gruff', 'Tough', 'Secretly kind'],
    color: 'tomato',
    look: { body: 'cube', skin: 'tomato', eyes: 'grumpy', hat: 'horns', hatColor: 'cream', paint: 'ink', trim: 'tomato', mouth: 'frown', outfit: 'overalls', outfitColor: 'ocean' },
    moves: { idle: 'footTap', select: 'flex', victory: 'stompFlex', race: { style: 'charge', lean: 1.6, bob: 0.5 } },
    lines: {
      select: ['Hmph. Fine.', 'Out of my way.'],
      start: ['Let\'s get this over with.'],
      boost: ['HRRRNG!'],
      hit: ['Who threw that?!'],
      overtake: ['Move.'],
      overtaken: ['Grr. Lucky.'],
      win: ['Obviously.', '...That was alright.'],
      lose: ['I was going easy.'],
    },
  },
  {
    id: 'duchess',
    name: 'Duchess Marmalade',
    bio: 'Rules a small kingdom of orange trees. Races because a lady must have a hobby, and stops for tea on lap two whether she is winning or not.',
    traits: ['Posh', 'Proud', 'Polite... mostly'],
    color: 'tangerine',
    look: { body: 'round', skin: 'tangerine', eyes: 'two', hat: 'crown', hatColor: 'sun', paint: 'grape', trim: 'sun', mouth: 'smile', outfit: 'dress', outfitColor: 'grape' },
    moves: { idle: 'prim', select: 'curtsy', victory: 'royalWave', race: { style: 'upright', lean: 0.4, bob: 0.4 } },
    lines: {
      select: ['One is delighted.', 'Do try to keep up, darlings.'],
      start: ['Tally-ho!'],
      boost: ['How exhilarating!'],
      hit: ['How dare you!', 'My crown!'],
      overtake: ['Pardon me, peasant.'],
      overtaken: ['Well, I never!'],
      win: ['As is only proper.'],
      lose: ['I let them win. It is called grace.'],
    },
  },
  {
    id: 'noodle',
    name: 'Noodle',
    bio: 'The most relaxed bean alive. Once fell asleep at the start line and woke up in first place. Nobody knows how. Noodle does not care.',
    traits: ['Sleepy', 'Chill', 'Unbothered'],
    color: 'lime',
    look: { body: 'bean', skin: 'lime', eyes: 'sleepy', hat: 'beanie', hatColor: 'grape', paint: 'lime', trim: 'grape', mouth: 'flat', outfit: 'scarf', outfitColor: 'sky' },
    moves: { idle: 'doze', select: 'yawn', victory: 'lazyWave', race: { style: 'slouch', lean: 0.8, bob: 0.3 } },
    lines: {
      select: ['Mm? Oh. Sure.', 'Five more minutes...'],
      start: ['Already? Okay.'],
      boost: ['Whoa... nice.'],
      hit: ['Ow... it\'s cool.'],
      overtake: ['Later, friend.'],
      overtaken: ['Go for it.'],
      win: ['Sweet. Nap time.'],
      lose: ['Was there a race?'],
    },
  },
  {
    id: 'sprocket',
    name: 'Sprocket',
    bio: 'A tidy little robot built to sort spanners, who found racing 87.3 percent more fun. Calculates every corner and still gets dizzy on loops.',
    traits: ['Logical', 'Precise', 'Curious'],
    color: 'slate',
    look: { body: 'cube', skin: 'slate', eyes: 'visor', hat: 'antenna', hatColor: 'sky', paint: 'slate', trim: 'sky', mouth: 'none', outfit: 'robot', outfitColor: 'sky' },
    moves: { idle: 'hover', select: 'salute', victory: 'robotDance', race: { style: 'rigid', lean: 0.5, bob: 0.2 } },
    lines: {
      select: ['UNIT SPROCKET: READY.', 'Racing mode: on.'],
      start: ['Calculating... GO.'],
      boost: ['Speed plus 40 percent!'],
      hit: ['ERROR. ERROR.', 'That was not in my maths.'],
      overtake: ['Passing. Have a nice day.'],
      overtaken: ['Recalculating.'],
      win: ['VICTORY.EXE', 'Result: excellent.'],
      lose: ['Data saved for next time.'],
    },
  },
  {
    id: 'fizz',
    name: 'Fizz',
    bio: 'Runs on fizzy pop and good vibes. Never takes the headphones off, never stops dancing, and talks to an audience that may or may not be there.',
    traits: ['Hyper', 'Show-off', 'Friendly'],
    color: 'pink',
    look: { body: 'bean', skin: 'pink', eyes: 'two', hat: 'headphones', hatColor: 'mint', paint: 'pink', trim: 'mint', mouth: 'grin', outfit: 'hoodie', outfitColor: 'mint' },
    moves: { idle: 'bop', select: 'spin', victory: 'backflip', race: { style: 'bouncy', lean: 1.2, bob: 1.6 } },
    lines: {
      select: ['Let\'s gooo!', 'Hi everyone! Hi! Hi!'],
      start: ['Drop the beat!'],
      boost: ['Turn it UP!', 'Wooo!'],
      hit: ['Not the hair! I have no hair!'],
      overtake: ['Bye-eee!'],
      overtaken: ['Rude!'],
      win: ['Like and subscribe!', 'Number one, baby!'],
      lose: ['That was content, honestly.'],
    },
  },
  {
    id: 'nana',
    name: 'Nana Nitro',
    bio: 'Did stunts in the old movies, jumped eleven buses, and still beats her grandkids at everything. Keeps toffees in her glovebox and a rocket in her boot.',
    traits: ['Fearless', 'Wise', 'Cheeky'],
    color: 'cream',
    look: { body: 'round', skin: 'cream', eyes: 'specs', hat: 'bow', hatColor: 'tomato', paint: 'tomato', trim: 'cream', mouth: 'smile', outfit: 'cardigan', outfitColor: 'pink' },
    moves: { idle: 'rock', select: 'thumbsUp', victory: 'fistPump', race: { style: 'tuck', lean: 1.4, bob: 0.6 } },
    lines: {
      select: ['Still got it, dearie.', 'Fetch my driving gloves.'],
      start: ['Hold on to your teeth!'],
      boost: ['Ha ha! Like the old days!'],
      hit: ['Watch it, youngster!'],
      overtake: ['Toffee? No? Bye then!'],
      overtaken: ['Cheeky little so-and-so!'],
      win: ['Never underestimate a nana!'],
      lose: ['I was letting you win, sweetheart.'],
    },
  },
  {
    id: 'momo',
    name: 'Momo',
    bio: 'A quiet gardener with a sprout that grows a little every lap. Talks to plants, never hurries, and takes the long way round the flowers.',
    traits: ['Gentle', 'Patient', 'Kind'],
    color: 'mint',
    look: { body: 'blob', skin: 'mint', eyes: 'two', hat: 'sprout', hatColor: 'lime', paint: 'cream', trim: 'lime', mouth: 'smile', outfit: 'apron', outfitColor: 'sun' },
    moves: { idle: 'sway', select: 'bow', victory: 'twirl', race: { style: 'calm', lean: 0.7, bob: 0.5 } },
    lines: {
      select: ['Hello! Let\'s grow.', 'I brought seeds for everyone.'],
      start: ['Slow and steady... and go!'],
      boost: ['Oh, how lovely!'],
      hit: ['Oh dear. That\'s alright.'],
      overtake: ['Excuse me, sorry!'],
      overtaken: ['Go on, you\'ve got this!'],
      win: ['Everything blooms in time.'],
      lose: ['There\'s always next spring.'],
    },
  },
];

// The slot for the driver you made yourself: a plain personality, your own look.
export const CUSTOM = {
  id: CUSTOM_ID,
  name: 'Your driver',
  bio: 'The driver you built in the garage.',
  traits: [],
  color: null,
  look: null,
  moves: { idle: 'bounce', select: 'jump', victory: 'fistPump', race: { style: 'happy', lean: 1, bob: 1 } },
  lines: { select: ['Let\'s race!'], win: ['Yes!'] },
};

const byId = new Map([...ROSTER, CUSTOM].map((c) => [c.id, c]));

// Any id (saved, sent or made up) to a real driver: unknown ids fall back to the first one.
export const readCharacter = (id) => (byId.has(id) ? id : ROSTER[0].id);
export const characterById = (id) => byId.get(readCharacter(id));
export const CHARACTER_IDS = [...byId.keys()];

// The look to build for a driver. 'custom' uses the look made in the garage; the others always
// look like themselves, with their own name.
export function lookFor(id, customLook) {
  const c = characterById(id);
  return c.look ? readLook({ ...c.look, name: c.name }) : readLook(customLook);
}

// Something for the driver to say, or null. pick is for tests (0 to 1, default random).
export function say(id, event, pick = Math.random()) {
  const lines = characterById(id).lines[event];
  return lines?.length ? lines[Math.min(lines.length - 1, Math.floor(pick * lines.length))] : null;
}

export const randomCharacter = () => ROSTER[Math.floor(Math.random() * ROSTER.length)].id;
