// Shared vocabulary between the geometry worker (JS) and the uber shader (GLSL gets these as #defines).
export const K = {
  // walls: every wall quad carries an integer grid of cells; each cell holds one opening of kind K inside its window rect
  PLAIN: 0, SASH: 1, CASE: 2, SLIDE: 3, CURT: 4, CONDO: 5, SHOP: 6, LOBBY: 7, DOOR: 8, GARAGE: 9, LOUVRE: 10, PARK: 11, FACTORY: 12, LANCET: 13, BALC: 14, SIX: 15, PICTURE: 16, LEADED: 17, SIDING: 20, CORR: 21, TRIM: 22, OPEN: 23,
  // roofs
  GRAVEL: 30, TAR: 31, MEMB: 32, GREEN: 33, SHINGLE: 34, SEAM: 35, SOLAR: 36, SKYLIGHT: 37, PAVER: 38,
  // small things
  UNIT: 40, FAN: 41, REDLAMP: 42, LAMP: 43, STEEL: 44, SOFFIT: 45,
  // blended pass
  GLASSGUARD: 60, PICKET: 61, MESHGUARD: 62, BALUSTER: 63,
};
/** flag bits in aKind.w */
export const F = { GLASSSPAN: 1, ARCH: 2, SILL: 4, HOME: 8, SLABEDGE: 16, SPARSE: 32, UNDER: 64, AGED: 128 };
/** texture array layers (names in public/textures/pbr) and their tile size in metres (index.json overrides) */
export const LAYERS = [['brick_red', 2], ['brick_buff', 2], ['brick_brown', 2], ['brick_painted', 2], ['limestone', 3], ['sandstone', 3], ['granite_dark', 3], ['concrete', 4], ['concrete_panels', 4], ['stucco', 3], ['metal_panel', 3], ['metal_brushed', 2],
  ['roof_gravel', 3], ['roof_tar', 4], ['roof_shingles', 2], ['roof_copper', 3], ['wood_planks', 2], ['wood_dark', 2], ['marble', 3], ['grass', 3]];
export const L = Object.fromEntries(LAYERS.map((l, i) => [l[0], i]));
/** glass tints: sRGB transmission colour, reflect tint, F0 at normal incidence */
export const GLASS = [['clear', 0xe6efe9, 0xffffff, 0.08], ['bluegreen', 0x9cc4c0, 0xd3f0ea, 0.17], ['blue', 0x86a8c6, 0xc4defa, 0.24], ['green', 0x93b89d, 0xd2efd8, 0.17], ['bronze', 0x8d7258, 0xf0d9bd, 0.15], ['grey', 0x8b9296, 0xe4eaee, 0.16], ['dark', 0x4a5054, 0xdde3e8, 0.13], ['silver', 0x7f8a90, 0xeef4f8, 0.42], ['gold', 0xb08a3c, 0xffcf70, 0.5], ['teal', 0x6fa3a6, 0xb8ecec, 0.26]];
export const FRAME = [0xe9e7e0, 0x17181a, 0x3a2f28, 0x9ea3a6, 0x5c6165, 0xd9cfb6, 0x26392d, 0x5a2326, 0x5b4130, 0xc3c6c4, 0x2c3b4c, 0x8c8f88];
export const FR = { WHITE: 0, BLACK: 1, BRONZE: 2, ALU: 3, GREY: 4, CREAM: 5, GREEN: 6, BURG: 7, WOOD: 8, LGREY: 9, NAVY: 10, SAGE: 11 };
export const BAYEMPTY = 0;
export const CELL = 128, TILE = 1024, NC = 8;   // near-detail cell size and cells per tile side
/** street grid direction (heading 73 deg): the city height map is aligned to it so that axis-aligned hits are real facades */
export const GRID = [0.9563, -0.2924];
