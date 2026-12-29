# leorek.github.io

Personal site: one scene. A calm sea at Fuengirola, the Sohail Castle, the footbridge and the town down the shore, and a name written in the sand. Vite, React, react-three-fiber and three.js.

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm build    # type-checks and builds to dist/
pnpm preview  # serves that build
```

Pushing to `master` publishes `dist/` to GitHub Pages (`.github/workflows/deploy.yml`).

## What it does

- The scene shows the visitor's own hour, from the device clock and nothing else. The clock is read as if it hung in Fuengirola: sunrise and sunset follow the date and that latitude. It keeps following the clock while the page is open.
- The sun and the moon stand where they really are over Fuengirola, worked out from the date and the hour, and the moon shows its real phase. Most of the time they are outside the picture; when one of them comes low near its edge, the lens turns a little towards it.
- Pull the sky sideways to go through the day: two or three pulls make 24 hours. Whoever takes hold of the sun or the moon itself keeps it under the hand. From then on the time stays where it was left, until a reload. With the keyboard: Tab to the time slider.
- Press and hold the sea to raise a giant wave. With the keyboard: Tab to "Hold the sea" and hold Space.
- Draw in the sand. The water wipes it, and the name and the line below with it; only those are written again.
- Nearly all waves are low. One bigger set comes per twelve waves (about 65 s), at no fixed place in them: `wave()` in `src/waves.ts`.
- The sound of the sea is off until asked for.
- With reduced motion nothing moves on its own. Without WebGL, without scripts, or on a device that cannot keep up, the page is a still picture for the hour and the two links.

## Where things are

| File | What it holds |
| --- | --- |
| `index.html` | the page: metadata, links, the clock, and which still picture fits the hour |
| `public/still/` | those pictures. Only the one in use is downloaded |
| `src/main.tsx`, `index.css`, `control.ts` | the controls, and what the visitor is doing |
| `src/Scene.tsx` | framing and the frame loop |
| `src/waves.ts` | when and where each wave breaks, how big it is, and the drawings of its cross-section |
| `src/sim.ts` | noise, the edge of the run-up, and the foam that drifts and tears |
| `src/sea.ts`, `spray.ts` | the water, and the drops and mist |
| `src/name.ts`, `sand.ts`, `beach.ts` | the handwriting, pressing and erasing it, and the beach that shows it |
| `src/coast.ts`, `town.ts` | shore, mountains and castle; town, bridge, palms and evening lights |
| `src/clouds.ts` | the clouds, and their reflection |
| `src/heavens.ts` | where the sun and the moon are, and what they go down behind |
| `src/sky.ts`, `palette.ts`, `glsl.ts`, `post.ts` | sky, colours by time of day, light and haze shared by every material, paint filter |
| `src/sound.ts` | the sound: recorded waves, each played by its wave in the picture. Sources in `src/assets/SOUND.md` |

The paint filter follows Kyprianidis et al. (2009); the code is written from the paper.

## Credits

The sound of the sea is made from field recordings published on [Radio Aporee](https://aporee.org/maps/), all marked as public domain by their authors:

- Benjamin Trimoreau: small waves on a sandy beach, Nexø, Denmark
- Øivind Weingaarde: waves from Læsø, Denmark
- Regan Welsh: waves on a sandy beach, La Trinité, Martinique
- Jean-François Cavro: big waves at Monterosso, Italy
- Flavien Gillié: waves at the Grande Plage, Biarritz, France

Links to each one, and what was changed, are in `src/assets/SOUND.md`. There are no other third-party assets: everything else is drawn by the code here.

## After a visual change

The still pictures and the share image are captures of the scene. With `pnpm dev` running:

```bash
tools/stills.sh http://localhost:5173/
```

`tools/capture.mjs` also takes ordinary captures, and measures frame rate with `--fps`. Useful queries: `?hour=0..24`, `?date=2026-06-21`, `?t=<seconds>`, `?still`, `?low`, `?cam=x,y,z,yaw,pitch,fov`.
