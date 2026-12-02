# Changelog

## Unreleased

- **`gpu-timer`**: `onResult(name, ms, tag)` in the options and an optional `tag` on `begin` / `measure`: each result comes back once, in issue order, with the tag it was started with, so a value can be laid against the frame it belongs to (a log of slow frames). `stats()` kept only the latest value per name. Found in game-digitme (the frame-dip recorder).

## 0.1.4

- **`scope`** (needs `three`): `Scope` owns what must be given back (geometries, materials, textures, listeners, timers, child scopes, whole trees of objects through `object`) and returns all of it with one `dispose()`, last added first, once; every teardown runs even if one throws (the first error is rethrown after the rest). `Slot` is the scope of something made again and again: `next()` gives back the last scope and hands out a fresh one, also when a teardown asks for the next scope itself. A listener is removed as it was added even if the caller changes its options object later.
- **`latest`**: `latest()`, the "latest wins" ticket for work that answers later; replaces a hand-kept `++generation` counter, which was written four times in one project and is easy to forget on one path.
- **`watch-disposal`** (needs `three`): `watchDisposal(root, { textures })`, a leak check for tests with no video card: it names the geometries, materials and (on request) textures under a tree that were not given back.
- **`collide2d`**: `Colliders2D`, a circle walker against circles, capsules and convex polygons in a spatial hash; `move` in substeps with push-out over several contacts and sliding, never ends inside a shape at any speed. Written in game-digitme (the hero among rocks) and put here as it needs nothing of the game.
- Taken from the `pjk-blueprint` module of game-deck-of-bones, where they were tried first and held up; the same code, now with tests of their own. Used in game-digitme (the leak check `npm run leaks`).

## 0.1.3

- **`gpu-timer`** (needs `three` only for the context it is given): `GpuTimer` wraps `EXT_disjoint_timer_query_webgl2`: `begin` / `end` / `measure(name, fn)` time named sections on the video card, `poll()` once per frame collects the finished ones (last, exponential mean, max, count), a disjoint event throws the queries in flight away, and without the extension every call is a no-op (`supported` is false). One section at a time (the extension does not nest). Found in game-digitme, where the cost of a heavy shader had to be told apart pass by pass.
- **`quality`**: `Quality` (named levels as plain objects of settings, `set`, `step`, `subscribe`) and `AdaptiveScale` (adaptive resolution from the frame time: down quickly when slow, tried upwards after holding on target, a failed try backs off twice as long, so it settles instead of swinging; it works under a vertical sync, where "faster than target" cannot be seen). Pure, tested without a screen.

## 0.1.2

- **`shake`**: `TraumaShake`, trauma 0..1 with linear decay in real time and a smooth offset / roll from `trauma²` and summed sines. Pure maths.
- **`hitstop`**: `hitStop(ticker, { scale, duration, schedule })`, a hit-stop on `Ticker.speed` measured in real time; only the newest of overlapping hits restores, and it restores the previous speed. Returns `{ cancel, done }`.
- **`squash`**: `squash(ticker, target, options)`, a squash-and-stretch pop on the ticker's own tween; a retrigger on the same target kills the previous squash.
- **`feel`** (optional): `Feel` / `createFeel` with the three impact tiers (`FEEL_TIERS`) and the accessibility settings `shake`, `flash`, `reduceMotion`.
- **`vue/tuning-panel`**: a search box and a language switch (`Knob.labels`, `KnobGroup.titles`, the `locales` prop). Committed after 0.1.1, first published here.

## 0.1.1

- **`renderer`**: `createRenderer(container, parameters, options)` takes `options.touchAction` (default `none`, as before). A scene with no gesture of its own, such as a table you only tap, passes `pan-y`, so a finger moving along the page still scrolls it. The canvas style is now set by the small `styleCanvas`, which is tested without WebGL. Found in hexa-proof, where a finger on the table could not scroll the page.

## 0.1.0

First release. Each module is its own import (`@1337exp/pkt-threejs-blueprint/<module>`), there is no root entry.

- **`ease`**: `Ease`, our curves (`easeOutBack` overshoots), `smoothstep(edge0, edge1, x)` in GLSL argument order.
- **`ticker`**: `Ticker`, game time with a `speed` (0 is a hit-stop), `tween` and `wait` as promises.
- **`spring`**: `spring(stiffness, zeta)`, `stepSpring`, `stepSpring3`. The exact solution of the spring equation: stable at any step, the same path at any frame rate.
- **`rng`**: `mulberry32`, `randomInt`. The sequence is frozen by a test, so saved seeds stay valid.
- **`tuning`**: `createTuning`, the core of a "tweak it live" panel (live values, saving only the differences from the defaults, reset, copy as code).
- **`loop`**: `startLoop(frame, { maxDt })`, the frame loop with a capped delta; `maxDt` is required.
- **`renderer`** (needs `three`): `createRenderer`, `bindResize`.
- **`pointer`** (needs `three`): `clientToNdc`, `rayOnPlane`.
- **`dispose`** (needs `three`): `disposeObject`.
- **`vue/tuning-panel`** (needs `vue`): `TuningPanel`, styled with `--tbp-*` CSS variables.
