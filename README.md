# Sheepift

A paper-craft sheep game made for GitHub Game Off 2026 (theme: SHIFT).

## Stack

Vite + TypeScript + three `0.187.0` (pinned exactly), WebGLRenderer + GLSL. 

## Running it

You need Node.js 22.12 or later and pnpm 11 (the version is pinned in `package.json` under
`packageManager`). With pnpm installed:

```sh
pnpm install
pnpm dev            # dev server, open the URL it prints
pnpm build          # type check, then a production build in dist/
pnpm preview        # serve dist/
```

Without pnpm installed, run the same commands through npx, e.g. `npx pnpm@11.22.0 install`,
`npx pnpm@11.22.0 dev`. (`corepack enable` also works on Node versions that still ship
corepack; newer ones do not.)

The sound files are not in the repository (their licence does not allow it), so a build from a
fresh clone runs silent; everything else works. See `src/assets/sfx/README.md` for where they go.

- `build` is `tsc --noEmit && vite build`; `vite build` alone skips the type check.
- `build` runs through `tools/queued.mjs`: on a machine with a queue for such jobs
  (a command named `heavy`) they wait their turn in it; anywhere else they just run.
- The first level, being made now, is at `?dev=level1` after the printed URL (with a panel of developer
  tools); without it the page is the older game. The other URL parameters are in `src/dev/params.ts`.
- The second level, being made now, is at `?dev=level2` (with a panel of its own). It keeps the
  values saved in the tune panel apart from the first level's.
- Ports: pass `--port`, or set `PORT` (dev) / `PREVIEW_PORT` (preview). `strictPort` is on
  in `vite.config.ts`, so a taken port is an error instead of a silent move to the next one.
- `base` is `./`, so `dist/` works from any folder.

## Layout

```
index.html
src/
  main.ts            boot: renderer, ctx, main loop, resize. Calls the two entry points.
  scene.ts           entry point 1: buildScene(ctx), everything that is drawn
  dev/index.ts       entry point 2: installDev(ctx); dev/** = tune panel, window.__game, URL parameters
  config/tune.ts     every tunable value (the only place they are defined)
  config/tune-core.ts  the store behind tune.ts
  game/              bus.ts (typed game events), services.ts (what systems ask each other)
  input/             press.ts (which system takes a pointer press)
  world/             the map: paper background, soil, which grass grows where and how full it is (it grows back, spreads, is grazed), camera, sun
  cut/               cutting grass with a drawn loop, the piece in hand, pasting it
  grass/             what grows on the ground (grass.kind, blades by default; ?variant=grass=paint for the flat painted look): blades/ = a fur of thin blades on the cards' painted ground; cards/ = the ground paints the grass and sparse pictures of tufts stand on it; tufts/ = tufts of broad blades, flowers among them (?variant=grass=tufts); shell/ = a soft pile drawn in stacked layers (?variant=grass=shell)
  props/             puff clumps, toon shading, trees, clouds
  render/            the last full-screen pass: RenderPass -> grade -> OutputPass
  sheep/
    sim.ts, params.ts  sheep behaviour, wool and size, no three
    mesh.ts, anim.ts   sheep look and motion; mesh2.ts, fleece2.ts, idle.ts = the second sheep
                       (the default; ?variant=sheep=v1 for the first one)
    grab.ts            the hand: pick up, put down, merge two, shake the wool off (fx.ts, pick.ts, shake.ts)
  levels/            which level the page is (?dev=level1, ?dev=level2, none: the older game) and what differs on it:
                     rules.ts = plain data read before the scene and by the shared systems (saved-tune key, setup,
                     the older game's tools, shop, hints, sheep lives, heart or note, speaker, blast);
                     index.ts = what each level installs on the page and its panel
  host/              the host every level's things share: a thing (Station) takes a sheep over, poses it, hops it
                     out (api.ts = the types, index.ts = createStations)
  level1/, stations/, market/  the first level (?dev=level1): the sheep's lives and where they go, the house, cakes and stand, its shop
                     (market/open.ts, logic.ts, strip.ts: the shop cards every level uses, over that level's table)
  level2/            the second level (?dev=level2): its map and flock, the pen and its gates, the shearing machines, the cloning machine,
                     its shop (order.ts, shop.ts; prices in tune market2)
  wool/, hud/, guide/, shop/, ui/, audio/, burst/, factory/  wool puffs, counters, first hints, the older game's shop, the volume, sounds, the cloth's burst, the cannery
public/              pictures, models and fonts
tools/               queued.mjs (runs the build), release/ (the build plugin)
THIRD-PARTY-NOTICES.md
```

A level's folder: `index.ts` (install: what only it has on the page), `setup.ts` (its tune values,
set before the scene is built), `order.ts` (what its shop sells; the first level's is
`src/market/order.ts`), `panel.ts` (its `?dev=` panel). A new level, say level3:

1. `src/level3/` with those files (things that take sheep over are Stations in `src/host/`);
2. `'level3'` in `DevMode` and `DEV_MODES` in `src/dev/params.ts`;
3. its id in `LevelId`, its row in `RULES` and in `ASKED` in `src/levels/rules.ts` (its own `storageKey`);
4. its `install` and `panel` in `PARTS` in `src/levels/index.ts`.

Nothing else asks which level it is: a shared system that should differ reads a field of the rules
(`rulesHere()`); add a field there only when no existing one says it.

GLSL source, comments included, must be plain ASCII. Code adapted
from MIT projects is listed with the full licence text in `THIRD-PARTY-NOTICES.md`.

## Credits

- BlizzardsFan
- dariafung

## License

- Code: MIT, see `LICENSE`. Copyright (c) 2026 BlizzardsFan.
- Models and pictures in `public/` (except `public/fonts/`): CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Credit: BlizzardsFan.
- The fonts in `public/fonts/` keep their own SIL Open Font License (text next to each font).
- Code adapted from other MIT projects: see `THIRD-PARTY-NOTICES.md`.
