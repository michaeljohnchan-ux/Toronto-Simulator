// Upper shaft (main roof to SkyPod), SkyPod, antenna.
export const Y = 450;
export function build({ MeshBuilder, mats }) {
  const b = new MeshBuilder(); b.cyl('concrete', 0, 365, 0, 7.2, 5.4, 73, 6, { smooth: false, cap: false }); b.lathe('white', 0, 0, [[5.4, 437.6], [8.45, 445.4]], 24); b.lathe('glass', 0, 0, [[8.45, 445.4], [8.5, 448]], 24); b.lathe('white', 0, 0, [[8.5, 448], [8.7, 449], [4, 455.5], [0, 456]], 24);
  for (const [r, y0, y1] of [[3.4, 456, 478], [3, 478, 508], [2.2, 508, 527], [1.5, 527, 540], [.8, 540, 549], [.2, 549, 554]]) b.cyl('white', 0, y0, 0, r, r, y1 - y0, 10);
  return { always: b.build(mats) };
}
