// Where things are on the clay things, out of the file that comes with their models
// (./clay-spots.json, public/props/clay/): a new set of models is its files and that file, nothing
// here. What the file does not say is worked out from what it does.
import data from './clay-spots.json';
import type { CakeSpots, HouseSpots, SeatSpot, Spots, StandSpots } from './spots';

const DEG = Math.PI / 180;

interface StandFile {
  radius: number;
  floor: number;
  cushion: number;
  pad: number;
  seats: number[][];
  pole: number[];
}

interface HouseFile {
  halfWidth: number;
  halfDepth: number;
  door: { x: number; y: number; z: number; w: number; h: number };
  window: { x: number; y: number; z: number; w: number; lean: number };
  chimneys: { x: number; y: number; z: number }[];
}

/** The stands' seats are plumped up this much in their middle (../props/level1-clay.ts plumpSeats), and a sheep stands on that. */
export const PLUMP = 0.07;

/** One sheep alone is turned this far to the side, so that the pole shows beside it; the bigger stands only a little. */
const ASIDE = 56 * DEG;
const A_LITTLE = [0, -7 * DEG, 9 * DEG];

/** The way a sheep faces on a seat that lies `a` round from the front (radians): away from the pole, but a little towards the camera. */
export function facing(a: number): number {
  const keys = [0, 45, 90, 135, 180].map((d) => d * DEG);
  const face = [0, 40, 50, 104, 160].map((d) => d * DEG);
  const s = Math.min(Math.PI, Math.abs(a));
  let i = 0;
  while (i < keys.length - 2 && s > keys[i + 1]) i++;
  const u = (s - keys[i]) / (keys[i + 1] - keys[i]);
  return Math.sign(a) * (face[i] + (face[i + 1] - face[i]) * u);
}

function stand(f: StandFile, level: number): StandSpots {
  const pole = { x: f.pole[0], z: f.pole[1] };
  const alone = f.seats.length === 1;
  const seats = f.seats.map(([x, z]): SeatSpot => {
    const a = Math.atan2(x - pole.x, z - pole.z);
    return { x, z, heading: alone ? a - 4 * DEG : facing(a) };
  });
  const first = f.seats[0];
  return { radius: f.radius, floor: f.floor, cushion: f.cushion + 0.75 * PLUMP, pad: f.pad, pole, seats, turn: alone ? ASIDE - Math.atan2(first[0] - pole.x, first[1] - pole.z) : A_LITTLE[level] };
}

function house(f: HouseFile): HouseSpots {
  return {
    halfWidth: f.halfWidth,
    halfDepth: f.halfDepth,
    door: { x: f.door.x, y: f.door.y, z: f.door.z, w: f.door.w, h: f.door.h },
    window: { x: f.window.x, y: f.window.y, z: f.window.z, w: f.window.w, lean: f.window.lean },
    // (the first pairs' chimneys are the highest)
    chimneys: f.chimneys.map(({ x, y, z }) => ({ x, y, z })).sort((a, b) => b.y - a.y),
  };
}

function cake(): CakeSpots {
  const f = data['l1-cake-full'];
  // (a big candle in the middle: from afar it is the birthday)
  return { plate: f.plate, cake: f.plate * 0.77, top: f.cakeTop, candle: { x: 0, z: 0, h: 0.28 } };
}

export const CLAY_SPOTS: Spots = {
  stand: [stand(data['l1-barber-1'], 0), stand(data['l1-barber-2'], 1), stand(data['l1-barber-3'], 2)],
  house: [house(data['l1-hut-1']), house(data['l1-hut-2']), house(data['l1-hut-3'])],
  cake: cake(),
  pole: data['l1-pole'].height,
  poleRadius: data['l1-pole'].shaft / 2,
  ballRise: 0.92,
};
