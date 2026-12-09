# @1337exp/pkt-threejs-blueprint

**English** · [Русский](README.ru.md)

The small shared layer our Three.js prototypes keep rewriting: a game clock with tweens, springs that do not blow up, seeded random, and the core of a "tweak it live" panel. Import only what you need; nothing is pulled in that you did not ask for.

## Stack

TypeScript 6, Vitest, plain `tsc` (no bundler: one file per module is the tree-shaking). The core has no dependencies and no DOM. `three` is an optional peer, used only by the modules that say so in the table; `vue` is an optional peer of the panel. It does not depend on TaoUI or TaoUX.

```bash
npm install @1337exp/pkt-threejs-blueprint   # plus three and vue if you use the modules that need them
```

Work on the library itself:

```bash
npm install
npm run typecheck
npm test
npm run build
```

## What it can do

Each module is its own import (`@1337exp/pkt-threejs-blueprint/<module>`), there is no root entry.

| Module | What |
|---|---|
| `ease` | `Ease = (t) => number`, our curves (`easeOutBack` overshoots), `smoothstep(edge0, edge1, x)` in GLSL argument order |
| `ticker` | `Ticker`: game time with a `speed` (0 is a hit-stop), `tween` and `wait` as promises, `add`, `busy`, `clear` |
| `shake` | `TraumaShake`: `trauma` 0..1, `add`, `update(realDt)` (linear decay in real time), `offset(time)` → `{ x, y, roll }` from `trauma²` and summed sines. Pure maths, no `three` |
| `hitstop` | `hitStop(ticker, { scale, duration })`: slows `Ticker.speed` and restores it after REAL seconds; overlapping hits are safe (only the newest restores). Returns `{ cancel, done }` |
| `squash` | `squash(ticker, target, options)`: a 1.3 × 0.7 → 1 × 1 scale pop in 0.18 s with `easeOutBack`, on the ticker's own `tween`; a retrigger on the same target kills the previous squash |
| `feel` | optional. `Feel` / `createFeel`: three impact tiers (`FEEL_TIERS`) and the accessibility settings `shake`, `flash`, `reduceMotion`; `hit(tier, { shake, ticker })` fires trauma and hit-stop in one call |
| `spring` | `spring(stiffness, zeta)`, `stepSpring` (a number) and `stepSpring3` (a vector): the exact solution, stable at any step, the same path at any frame rate |
| `rng` | `mulberry32(seed)`, `randomInt`; the sequence is frozen by a test, saved seeds stay valid |
| `tuning` | `createTuning(values, { groups, storageKey })` (a knob may open a run inside its group with a subheading, `heading` / `headings`): live values, saving only the differences from the defaults, reset, "copy as code" (`toSource`), safe `localStorage` |
| `quality` | `Quality(levels, order, initial)`: named quality levels as plain objects of settings (`level`, `settings`, `set`, `step`, `subscribe`); `AdaptiveScale({ targetMs })`: adaptive resolution from the frame time (`update(frameMs, dt)` returns true when the scale moved; down quickly, tried upwards after holding on target, a failed try backs off, so it settles). No `three` |
| `loop` | `startLoop(frame, { maxDt })`: the frame loop; `frame(dt, now)` gets a delta capped at `maxDt` (required: you choose it); `stop()` |
| `renderer` | needs `three`. `createRenderer(container, parameters, { touchAction })` (the canvas is `touch-action: none` unless you pass `pan-y` and the like), `bindResize(renderer, container, onResize)`: size and a pixel ratio capped at 2, read again on every resize |
| `pointer` | needs `three`. `clientToNdc(event, element)`, `rayOnPlane(ndc, camera, plane)`: a pointer to the point on a plane, with the camera and ancestor matrices refreshed |
| `vue/tuning-panel` | needs `vue`. `TuningPanel`: draws a `tuning` (groups of sliders, what differs from the defaults, Copy as code, Reset). No `.vue` file, no UI library; looks are `--tbp-*` CSS variables with our dark-theme values as fallbacks |
| `gpu-timer` | `GpuTimer(gl)`: video-card time per named section through `EXT_disjoint_timer_query_webgl2` (`begin` / `end` / `measure`, `poll()` once per frame, `stats()`: last, mean, max, count); no-op without the extension (`supported`), disjoint events discard the queries in flight |
| `dispose` | needs `three`. `disposeObject(root, { textures })`: geometries and materials (arrays too) freed once however many meshes share them; textures only when asked |
| `scope` | needs `three`. `Scope`: one place that owns what must be given back (a geometry, a material, a texture, a listener, a timer, a child scope, a whole tree of objects) and returns all of it with one `dispose()`, last added first, once; a failing teardown does not leave the rest held. `Slot`: for what is made again and again; `next()` gives back the last scope and hands out a fresh one |
| `latest` | `latest()`: latest wins, for work that answers later. `next()` starts a try and gives a ticket (`() => boolean`) that says whether it is still the newest; `cancel()` makes every ticket say no. Replaces a hand-kept `++generation` counter |
| `collide2d` | no `three`. `Colliders2D`: a walker that is a circle (a capsule seen from above) against flat shapes on the ground (circles, capsules, convex polygons) kept in a spatial hash by cell. `move(p, dx, dz, radius, v?)` walks in substeps no longer than half the radius (at most 256 per move when shapes exist; longer moves throw before changing position or velocity), pushes the walker out of the deepest contact again and again (a corner, two close stones) and so slides along edges; `v` loses what points into what was touched. `contact`, `push`, `query` are the pieces; `contactWith(shape, ...)` for one shape |
| `watch-disposal` | needs `three`. `watchDisposal(root, { textures })`: a leak check for tests with no video card; it listens to the `dispose` events of the geometries, materials (and textures on request) under a tree, and `held()` names what was not given back |
| `fit` | No `three`. `fitView(view, design, 'contain' \| 'cover')`: the part of the world a view of any size sees when a frame drawn for one screen (941 × 1672) is fitted whole (the safe area) or cut (a background); `worldPerPixel` turns a finger's slop into world units |
| `alpha-mask` | No `three`. `alphaMask(rgba, w, h, { maxSide, threshold, bottomUp })`: a grid of solid cells from alpha (a cell is solid if any of its pixels is), `maskHit(mask, u, v)`, `maskBounds(mask)` (рамка тела: размер по телу, опора на нижний плотный ряд). A finger grabs a creature by its body, not by the empty corner of its picture |
| `sprite` | Needs `three`. A 2D picture on a quad: `Sprite2D(texture, { height \| width \| pixelsPerUnit, anchor, outline, pad, mask })` (size from pixels, pivot at the feet by default, `uvOf`, `hits` by the mask); `SpriteMaterial` with numbers to animate: `flash` (to `flashColor`), `disk` (the silhouette becomes a round blob, for transformations), `spriteOpacity`, `tint`, an outline traced by alpha in the shader (our art has none) with `outlineOpacity` and `outlineSoftness`. `spriteTexture(image)` (mipmaps, premultiplied alpha, no fringe), `maskOfImage(image, { flipY })`, `fitOrtho(camera, view, design, mode)`. Colour in display values, blended as a paint program does |
| `assets` | Loading resources (from game-digitme): `loadAll({ key: { url, read } }, { onProgress })` fetches all at once, checks each by its first bytes (`formatOf`), one `AssetLoadError` for all failures; `read`: `bytes`, `text`, `json`, `picture` (RGBA, PNG by our own reader byte for byte), `bitmap` (`flipY`, `premultiply` for sprites). `encodePng` / `decodePng`. No `three` |
| `assets/texture` | Needs `three`. `textureOf(bitmap)`, `texturesOf(scene)` + `uploadTextures(renderer, …)`: send the pictures to the card before the first frame |
| `assets/convert` | Node only. `convertAssets(root, rules)`: sources → webp by ffmpeg by the rule of the folder (`lossless` for pixel art, `quality` for painted, `maxSize` scales big ones down), again only what has a newer source; copies `copy: ['.json']` beside |

```ts
import { Ticker } from '@1337exp/pkt-threejs-blueprint/ticker';
import { easeOutBack } from '@1337exp/pkt-threejs-blueprint/ease';

const ticker = new Ticker();
// every frame: ticker.update(Math.min(realDt, maxDt));
await ticker.tween(0.4, (k) => (mesh.scale.x = 1 + k), easeOutBack);
```

### The frame delta

`dt` is the time between two frames in seconds, not a simulation rate: the frame rate stays the screen's (60, 120, 144 Hz). Cap it from above (`maxDt`) before feeding the ticker, so a hidden tab or a stall does not deliver a `dt` of seconds and send every tween to its end in one frame. Our projects use `1/30`, `0.05` or `0.1`; pick one deliberately.

Springs do not need a cap to stay alive: `stepSpring` and `stepSpring3` use the exact solution of the spring equation, so they are stable for any `dt` and give the same path at 30, 60 or 144 frames per second. The usual one-line Euler step (`v += (k·(target − x) − c·v)·dt; x += v·dt`) does neither: stiffness 2000 with `zeta` 1 blows up below ~54 frames per second, and even where it holds the path depends on the frame rate. Do not write that line by hand.

### Measure the video card, then choose

```ts
import { GpuTimer } from '@1337exp/pkt-threejs-blueprint/gpu-timer';
import { AdaptiveScale, Quality } from '@1337exp/pkt-threejs-blueprint/quality';

const timer = new GpuTimer(renderer.getContext());
timer.measure('snow', () => renderer.render(snowScene, camera)); // then, every frame: timer.poll(); timer.stats().get('snow')?.mean

const quality = new Quality({ low: { cell: 0.2 }, high: { cell: 0.1 } }, ['low', 'high'], 'high');
const adaptive = new AdaptiveScale({ targetMs: 16.7, min: 0.6 });
// every frame: if (adaptive.update(frameMs, dt)) renderer.setPixelRatio(basePixelRatio * adaptive.scale);
```

Time on the processor lies for a GPU-bound scene: a frame that "takes 4 ms" may only be waiting. Measure the card, per pass. A query's result can be read only in a LATER task (the WebGL spec holds it back until the script yields), so a measurement loop is asynchronous; and the card's clocks fall during pauses, so measure in one unbroken batch. A screen waiting for the vertical sync never shows a frame faster than its refresh, which is why `AdaptiveScale` tries the scale upwards instead of waiting to see a fast frame.

### Giving resources back

```ts
import { Scope, Slot } from '@1337exp/pkt-threejs-blueprint/scope';
import { latest } from '@1337exp/pkt-threejs-blueprint/latest';
import { watchDisposal } from '@1337exp/pkt-threejs-blueprint/watch-disposal';

const scope = new Scope();
const mesh = scope.object(new Mesh(geometry, material));        // geometries and materials of the tree, each once
scope.listen(window, 'resize', onResize);                       // removed with the scope
const timer = scope.interval(tick, 1000);                       // cleared with the scope; `timer()` cancels it earlier
scope.dispose();                                                // everything, last added first, once

const labels = new Slot();                                      // for what is redrawn: next() frees the last one
function setLabels(texts: string[]) { const s = labels.next(); for (const t of texts) s.object(makeLabel(t)); }

const ticket = tries.next();                                    // latest wins: an answer that comes late asks first
const image = await load(url);
if (!ticket()) { image.dispose(); return; }

const watch = watchDisposal(root);                              // in a test: tear down, then expect nothing is held
scope.dispose();
expect(watch.held()).toEqual([]);
```

`scope.object(root)` detaches the root, calls each node's own `dispose()` once, then disposes geometries and materials once per tree, including shared ones; it detects resources already disposed by nodes through their three.js `dispose` events. Custom node disposers must not dispose a resource shared with another custom disposer or with objects outside the tree. `disposeObject` leaves the root attached and calls only `InstancedMesh.dispose()` for node-owned buffers, alongside resource disposal. Both attempt remaining cleanup after an error and rethrow the first error. Textures, including uniform arrays, are disposed or watched only with `{ textures: true }`; leave it off for shared textures. `Scope` removes early teardowns and completed timeouts from its registrations. A leak that only a real browser shows (`renderer.info.memory` and the listener count must hold still over many create-and-destroy rounds) needs a check of its own in the project, in a headless browser.

`Colliders2D` requires a finite positive cell size and finite movement arguments with a positive radius. With obstacles, split moves needing more than 256 half-radius substeps; a `RangeError` leaves position and velocity unchanged. The empty world has no distance cap. The collision solver is iterative, so its sliding and squeeze handling are approximate.

Before publishing, `npm run check:pack` creates an archive, checks declaration files and imports every public JavaScript export from an unpacked consumer with the installed peers. `prepublishOnly` runs this after build and tests.

### Game feel

Small, engine-neutral helpers for the layer that makes a hit feel like a hit (the ideas follow the public `game-feel` skill of gamedev-skills). They only touch the camera offset, a visual scale and `Ticker.speed`; the simulation is never moved.

```ts
import { Ticker } from '@1337exp/pkt-threejs-blueprint/ticker';
import { startLoop } from '@1337exp/pkt-threejs-blueprint/loop';
import { TraumaShake } from '@1337exp/pkt-threejs-blueprint/shake';
import { squash } from '@1337exp/pkt-threejs-blueprint/squash';
import { createFeel } from '@1337exp/pkt-threejs-blueprint/feel';

const ticker = new Ticker();
const feel = createFeel(); // optional; a settings screen sets feel.shake, feel.flash, feel.reduceMotion (0..1, 0..1, boolean)
const shake = new TraumaShake({ maxOffset: { x: 0.12, y: 0.08 } }); // defaults are 12 × 8: pixels; here world units

function onHit(tier: 'small' | 'medium' | 'large') {
    feel.hit(tier, { shake, ticker, t: Math.random() });         // the tier's trauma + its hit-stop
    squash(ticker, enemy.scale, { strength: feel.motionScale }); // 0 when motion is reduced
}

startLoop((realDt, now) => {
    ticker.update(realDt); // game time: slowed by a hit-stop
    shake.update(realDt);  // REAL time: keeps decaying during a hit-stop, so it never freezes off-centre
    const o = shake.offset(now / 1000);
    camera.position.set(base.x + o.x, base.y + o.y, base.z);
    camera.rotation.z = o.roll;
    renderer.render(scene, camera);
}, { maxDt: 1 / 30 });
```

Recipes:

- **Shake.** `add` stacks (it never resets). Small hit 0.1-0.2, medium 0.3-0.5, large 0.7-1. The visible shake is `trauma²`, so light hits barely move the picture. Apply `offset()` to the camera or a visual-only pivot, never to bodies. The offset is in the caller's units; the defaults suit pixels, so pass `maxOffset` for world units. `offset(time, out)` reuses an object (no allocation per frame).
- **Hit-stop.** `hitStop(ticker, { scale: 0.05, duration: 0.08 })`. The duration is real time (`setTimeout` by default; pass `schedule` to drive it from your own clock, a fake one in tests). Only the newest hit restores, and it restores the speed the ticker had before the first one, so two hits 30 ms apart neither unfreeze early nor lock the speed. While a stop is active it owns `ticker.speed`: a pause menu should not use `speed` at the same moment. One stop per impact, under about 0.15 s.
- **Squash.** The pose changes on the call, then eases back; a retrigger kills the previous squash, so the target always ends exactly at `rest`. A target is any `{ x, y }` (`mesh.scale` works). It runs on game time, so it slows with a hit-stop, which suits the hit pose.
- **Tiers and accessibility.** `FEEL_TIERS`: small (trauma 0.1-0.2, no stop), medium (0.3-0.5, 0.05 s), large (0.7-1, 0.12 s). `feel.shake` and `feel.flash` are 0..1 multipliers (`feel.flashAmount(alpha)` for your own flash overlay); `feel.reduceMotion` turns off shake and squash (hit-stop stays). Keep flashes at three per second or fewer. Nothing is stored: keep the settings in your own settings screen.

## How it is built

Three layers by dependency: `core/` (nothing), `three/` (needs `three`), `components/` (ready-made interface blocks over the core, styled with our dark-theme values copied as CSS variables, no TaoUI). Design, decisions and the analysis behind them: [docs/design.md](docs/design.md), [docs/analysis-grok.md](docs/analysis-grok.md).

## Not yet

A plain-DOM panel over `tuning` (the Vue one is done). Particles, ribbons, cameras, bloom and shaders stay in the games on purpose: they differ because the pictures differ.

## License

MIT, see [LICENSE](LICENSE).

## Us

Homepage: [666.io](https://666.io). If you want to help, suggest an idea or just talk, come by.
