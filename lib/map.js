// Map geometry shared by the tile endpoint and pin validation.
// The map is a square of WORLD_SIZE metres. Zoom 0 shows it in one 256px tile;
// zoom 7 is 1 pixel per metre, the most detail gtadb.org serves.
export const WORLD_SIZE = 32768;
export const MIN_X = -19500;   // west edge (metres)
export const MAX_Y = 17200;    // north edge (metres)
export const MAX_NATIVE_ZOOM = 7;

export const inWorld = (x, y) =>
  Number.isFinite(x) && Number.isFinite(y) &&
  x >= MIN_X && x <= MIN_X + WORLD_SIZE && y <= MAX_Y && y >= MAX_Y - WORLD_SIZE;

export const isAdmin = (env, id) => String(env.ADMIN_IDS || '').split(',').map(s => s.trim()).includes(String(id));
