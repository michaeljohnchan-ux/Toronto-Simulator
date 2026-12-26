# Toronto Simulator

An explorable 3D Toronto that runs in a web browser. Walk, drive, cycle, swim or fly through the whole city, ride the TTC, and change the time, season and weather.

Everything is placed from open data: about 503,000 buildings, 850,000 parked cars and 537,000 lamps, benches, hydrants and other street objects. Downtown has the most detail; the suburbs are simpler. Well-known buildings such as the CN Tower, Union Station, City Hall and the ROM are modelled one by one.

## Run it

You need Node 20.19 or newer and a browser with WebGL 2. A computer with a dedicated graphics card is best.

```bash
npm install
```

```bash
npm run dev
```

Then open http://127.0.0.1:5173.

## Controls

| Key | What it does |
|---|---|
| Click, then move the mouse | Look around |
| W A S D, Shift | Move, run |
| Space, C | Jump, crouch (up and down when flying) |
| F | Fly, or land |
| E | Take a parked car, board or leave transit, get out |
| V | Change the camera, including third person |
| M | Map |
| G or / | Find a place |
| T | Time, season and weather |
| P | Photo mode |
| O | Settings |
| ? | Help |

Phones and tablets get on-screen controls. Gamepads have been set up but not tested.

If it runs slowly, lower the quality in Settings, or add `?q=low` to the address (`low`, `medium`, `high` or `ultra`).

## Build it for a website

```bash
npm run pack
```

This writes a static site to `dist/`. It is about 200 MB, but only the parts around the player are downloaded. The small data files are merged into packs so the site has about 450 files instead of 12,000.

## How it is organised

| Folder | Contents |
|---|---|
| `src/core/` | Engine, tile streaming, quality levels |
| `src/modules/` | One folder per system: buildings, ground, traffic, transit, people, water, sky and so on |
| `src/landmarks/` | One file per landmark |
| `pipeline/` | Python scripts that turn the open data into the files in `public/data/` |
| `public/` | City data, textures, models, sounds |
| `tools/` | Screenshots, profiling, packing, player and audio tests |

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the design. The `public/data/` files are included, so you only need the pipeline to rebuild the city from newer data.

## Data and credits

Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-license/) and the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).

- **City of Toronto:** building massing, street furniture, trees, transit schedules
- **Natural Resources Canada:** lidar elevation
- **[OpenStreetMap](https://www.openstreetmap.org/copyright) contributors and the Overture Maps Foundation:** roads, buildings, places. OpenStreetMap data is under the ODbL.
- **[Poly Haven](https://polyhaven.com):** surface textures (CC0)
- **[three.js](https://threejs.org):** rendering (MIT)

Every source and licence is listed in [docs/credits](docs/credits) and in the app under Settings.

Building interiors, shop displays, advertisements, people and all sounds are invented or approximate. This is not an official City of Toronto or TTC product.
