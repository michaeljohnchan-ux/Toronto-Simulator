// Which part of the city is loaded. One area at a time; it is chosen once, before anything else starts. Everything of the others stays in the project, untouched and unloaded.
//   (nothing)        precinct: CN Tower and Rogers Centre, Spadina to Simcoe, Front to Queens Quay. Being rebuilt from simple shapes (modules/blockout).
//   ?area=downtown   the detailed downtown: Spadina to Yonge, Dundas to the harbour, Chinatown and Kensington.
// boxes: u0, u1, v0, v1, corner radius on the street grid (core/edge.js), two that may be the same. tiles: the 1024 m data tiles they touch. simple: flat colours, no landmark models. skip: modules that do not run here.
const PRECINCT = [-620, 330, -330, 480, 220];
export const AREAS = {
  precinct: {
    name: 'CN Tower and Rogers Centre', simple: true, boxes: [PRECINCT, PRECINCT], mist: 130, thick: 95, turn: 35, lake: false, tiles: { tx0: -1, tx1: 0, tz0: -1, tz1: 0 }, heart: [-80, 40],
    skip: ['boats', 'buildings', 'furniture', 'landmarks', 'shops', 'storefronts', 'transit', 'vegetation', 'water'],
    landing: { x: 171, z: 47, yaw: -86, pitch: 12 },
    intro: { p: [[330, 250, 250], [300, 190, 215], [250, 95, 140], [200, 26, 70]], look: [[-70, 250, 40], [-70, 210, 40], [-70, 130, 40], [-70, 70, 40]], t: [0, 3, 6.5, 9] },
    tour: [[330, 230, 250, -60, 200, 40, 'CN Tower, 553 m'], [-60, 220, 420, -100, 120, 40, 'Rogers Centre'], [-470, 210, 330, -120, 100, 60, ''], [-480, 200, -60, -120, 110, 60, 'Spadina Avenue'], [-150, 240, -330, -80, 150, 40, 'Front Street'], [210, 230, -250, -40, 200, 20, 'Convention Centre']],
  },
  downtown: {
    name: 'Downtown', simple: false, boxes: [[-1000, 1260, -1550, 860, 350], [-1000, -190, -2200, -800, 300]], mist: 250, thick: 200, turn: 50, lake: true, tiles: { tx0: -2, tx1: 1, tz0: -2, tz1: 0 }, heart: [350, -900],
    skip: ['blockout', 'cntower'],
    landing: { x: -96, z: 521, yaw: 7, pitch: 4 },        // HTO Park on the harbour, looking up at the CN Tower: a light spot (tools/perf-spots.mjs compares places), slow computers need time to load before they meet the busy streets
    intro: { p: [[620, 28, 610], [480, 36, 660], [310, 34, 660], [120, 22, 620], [-30, 11, 580]], look: [[-60, 150, 0], [-60, 170, 0], [-40, 180, -60], [-30, 150, -120], [-20, 120, -200]], t: [0, 3.2, 6.2, 9, 11] },
    tour: [[700, 150, 480, 100, 170, -100, 'Inner Harbour and the skyline'], [-40, 300, 560, -10, 300, 0, 'CN Tower, 553 m'], [-560, 330, 330, -60, 200, 40, 'Rogers Centre'], [-900, 230, -120, -600, 40, -300, 'The Well and King Street West'], [-1000, 230, -640, -500, 40, -760, 'Queen Street West'],
      [-1180, 220, -1080, -950, 30, -1350, 'Chinatown and Kensington Market'], [-1230, 200, -1560, -1080, 40, -1700, 'Spadina and College'], [-640, 220, -1800, -450, 40, -1200, 'Art Gallery of Ontario and University Avenue'], [200, 340, -1950, 300, 60, -1200, 'City Hall and Nathan Phillips Square'],
      [640, 320, -1560, 560, 100, -1100, 'Yonge and Dundas'], [900, 300, -780, 560, 120, -620, 'Financial District'], [1000, 200, -60, 560, 60, -250, 'Union Station and the waterfront'], [900, 150, 380, 300, 150, -100, '']],
  },
};
// Workers and the tests that run in node have no page address. Only the detailed area needs the edge there, so that is what they get.
const page = typeof document !== 'undefined' && typeof location !== 'undefined', want = page ? new URLSearchParams(location.search).get('area') : 'downtown';
export const AREA_ID = Object.hasOwn(AREAS, want ?? '') ? want : 'precinct', AREA = AREAS[AREA_ID];
