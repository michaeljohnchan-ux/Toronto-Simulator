// Template (files starting with _ are ignored). Copy to src/landmarks/<slug>.js. See docs/ARCHITECTURE.md.
export default {
  id: 'example', name: 'Example Tower', lon: -79.387, lat: 43.6426, near: 1200, far: 30000,
  footprint: [[-10, -10], [10, -10], [10, 10], [-10, 10]],           // world local metres: hides generic buildings and trees
  info: { built: '1976', architect: 'Someone', height: 100, text: 'One or two factual sentences.' },
  solids: [{ poly: [[-10, -10], [10, -10], [10, 10], [-10, 10]], y0: 0, y1: 100 }],
  build({ MeshBuilder, facade, mat, THREE }, ctx) {
    const b = new MeshBuilder(); b.prism('glass', [[-10, -10], [10, -10], [10, 10], [-10, 10]], 0, 100, { cap: 'roof' });
    return b.build({ glass: facade({ floor: 4, bay: 1.5 }), roof: mat({ pbr: 'roof_gravel', scale: 3 }) });
  },
  buildFar({ MeshBuilder, facade }) { return new MeshBuilder().box('g', 0, 0, 0, 20, 100, 20).build({ g: facade({ floor: 4, bay: 1.5 }) }); },
};
