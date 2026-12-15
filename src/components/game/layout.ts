/*
 * The town plan, modelled on a big city-centre junction: two wide roads crossing at the origin, an elevated
 * monorail running over the north-south road's median with its station just south of the junction, and a
 * landmark on each corner. North is -z.
 *
 *   north-west: MaxDonald's, the fast-food place (work experience, "employee of the month" wall)
 *   north-east: the library tower (education)
 *   south-west: the hall of fame (awards and activities)
 *   south-east: the works gallery, a big mall-sized hall (projects). The drop lands in front of its door.
 *   east, at the end of the east-west road: the hobby store
 *
 * Footprints sit on the town's 4 m grid (lines at x = 4k and z = 4k) so the generated shoplots close round them.
 * This module has no imports so both world-data and city-data can use it.
 */

/** half-widths of the two roads, pavements included; the carriageways stop CARRIAGE short of that */
export const ROAD = { ns: 12, ew: 12, carriage: 3, nsLength: 62, ewWest: -64, ewEast: 52 };

/** the works gallery: front (with the door) facing the east-west road, two partitions making three wings */
export const GALLERY = {
  x0: 12.2,
  x1: 51.8,
  z0: 12.2,
  z1: 55.8,
  h: 7.2,
  /** the door: centred at doorX on the front (north) wall, half-width door */
  doorX: 19,
  door: 3,
  /** partitions at the middle ± part, from partZ0 to partZ1 */
  part: 7,
  partZ0: 17.5,
  partZ1: 51,
  partH: 4.2,
};

/** MaxDonald's: a fast-food restaurant, its door on the south wall facing the east-west road */
export const MAXD = { x0: -35.8, x1: -12.2, z0: -31.8, z1: -12.2, h: 5.4, doorX: -17.5, door: 2.2 };

/** the hall of fame: door on the north wall facing the east-west road */
export const HALL = { x0: -39.8, x1: -12.2, z0: 12.2, z1: 35.8, h: 7.2, doorX: -18, door: 2.6 };

/**
 * The library and the hobby store were designed in their own coordinates; they are moved into place
 * whole, so their models are drawn inside a group at this offset.
 */
export const LIBRARY_BASE = { x0: 10.2, x1: 31.8, z0: 20.2, z1: 39.8, h: 8.2, doorZ0: 28.4, doorZ1: 31.6, mez: 3.6 };
export const LIBRARY_AT = { dx: 4, dz: -52 };
export const STORE_BASE = { x0: 19, x1: 37.6, z0: -9.6, z1: 9.6, h: 6, door: 2.6 };
export const STORE_AT = { dx: 34, dz: 0 };

/** the monorail along x = 0 and its station over the north-south road, just south of the junction */
export const MONORAIL = { x: 0, y: 9.4, z0: -96, z1: 96 };
export const STATION = {
  z0: 17,
  z1: 37,
  /** the platform deck's top: level with the train's floor */
  y: 9.2,
  /** half-width of the deck, over both carriageways */
  half: 8.6,
  /** columns at the carriageways' outer edges */
  columns: [20, 34],
  /** the covered stair from the deck down to the east pavement */
  stair: { x0: 9.4, x1: 11.4, z0: 20.5, z1: 33 },
  name: 'BUKIT BINTANG',
};
export const MONORAIL_PILLARS = [-82, -66, -50, -33, -17, 15, 27, 39, 52, 66, 80];

/** where the drop lands: on the pavement outside the gallery door, facing it (yaw PI looks south) */
export const LANDING = { x: GALLERY.doorX, z: 6.6, yaw: Math.PI };
