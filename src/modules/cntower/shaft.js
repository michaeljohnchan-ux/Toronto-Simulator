// The Y-shaped concrete shaft, ground to main pod, with one glazed lift shaft in each valley.
export const Y = 60;
export function build({ MeshBuilder, M, mats }) {
  const b = new MeshBuilder(), Y = [2, 14, 32, 60, 100, 150, 210, 270, M.SHAFT_TOP]; for (let i = 0; i + 1 < Y.length; i++) b.prism('concrete', M.outline(Y[i]), Y[i], Y[i + 1], { topPoly: M.outline(Y[i + 1]), cap: false });
  return { always: b.build(mats) };
}
