// The main pod, y 332 to 365.
export const Y = 345;
export function build({ MeshBuilder, mats }) {
  const b = new MeshBuilder(); b.lathe('white', 0, 0, [[7.4, 332.4], [15, 333], [20, 336.5], [21.9, 340.1], [23, 345.2]], 36); b.lathe('glass', 0, 0, [[23, 345.2], [23.3, 353.6]], 36); b.lathe('white', 0, 0, [[23.3, 353.6], [22.2, 355], [18.3, 355], [16, 365.1], [0, 365.1]], 36);
  return { always: b.build(mats) };
}
