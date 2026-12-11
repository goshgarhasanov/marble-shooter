# Premium look and feel: research notes

Date: 2026-12-11. Engine: **Phaser 3.90.0** (`node_modules/phaser/package.json`), WebGL1 context, all art painted on canvas at runtime. Phaser 4 shipped in April 2026 (now 4.2.x). This file covers what it would and would not change.

Code read for this: `src/main.ts`, `src/game/dpr.ts`, `textures.ts`, `paint.ts`, `Fx.ts`, `ChainView.ts`, `Shooter.ts`, `src/audio/*`. The throwaway experiment is in `/tmp/claude-1000/s/501243216829/scratchpad/research-look/roll.mjs`.

---

## 0. The bug to fix first: on every HiDPI screen the game renders in "pixel art" mode

`main.ts` sets `scale.zoom = 1 / RS` and `render: { antialias: true }`. Phaser 3's `Config.js` (lines 401-407) does this:

```js
this.pixelArt = GetValue(renderConfig, 'pixelArt', this.zoom !== 1, config);
if (this.pixelArt) { this.antialias = false; this.antialiasGL = false; this.roundPixels = true; }
```

So when `devicePixelRatio != 1` (every phone, every retina or 4K laptop), `zoom = 0.5`, which means `pixelArt = true`. That silently overrides the `antialias: true` you asked for. As a result:

* **Every texture is sampled with NEAREST.** `WebGLRenderer.createTextureFromSource` and `canvasToTexture` only pick `LINEAR` when `config.antialias` is true. The 160 px marble is drawn at about 60 device px with nearest-neighbour sampling, so it gets jagged edges and a highlight that shimmers as it moves. The track, the frog, the glows and the text are hit the same way whenever they are scaled, and that includes the camera zoom used on rotation (`GameScene.ts:536`).
* **`roundPixels = true`.** Marbles snap to whole pixels as they crawl along the path, so slow motion steps instead of gliding. Combined with nearest sampling, this alone gives the cheap, low-res feel.
* The canvas gets `image-rendering: crisp-edges/pixelated` (`CreateRenderer.js:86`).

The fix is one line, plus optional mipmaps:

```ts
render: {
  antialias: true,
  pixelArt: false,       // MUST be explicit: zoom != 1 turns it on by default
  roundPixels: false,    // sub-pixel motion for rolling marbles
  mipmapFilter: 'LINEAR_MIPMAP_LINEAR', // only applies to power-of-two textures (WebGL1)
  powerPreference: 'high-performance',
},
```

Mipmaps: Phaser 3 runs on WebGL1, which builds mipmaps only for **power-of-two** textures (`IsSizePowerOfTwo` check). `MARBLE_RES = 160` is not a power of two. Change it to **128** (enough for 2x DPR at a spacing of up to 64 device px) or **256**, so marbles stay clean when shrunk for the shop preview, the HUD or the camera zoom-out. Glow is 160, also not a power of two, so use 128. Hole 192 becomes 256. A full mip chain adds +33 % memory.

---

## 1. Rendering

### 1.1 What Phaser 3.90 gives you (WebGL only)

| Feature | API | Cost model (from the source) |
|---|---|---|
| preFX (texture objects: Image, Sprite, Text, TileSprite, RenderTexture, Video) | `obj.preFX.addGlow/Shadow/Shine/Bloom/Blur/Bokeh/Barrel/Displacement/ColorMatrix/Vignette/Wipe/Reveal/Circle/Gradient/Pixelate/TiltShift` | Drawn into a pooled power-of-two render target **sized to the object** (`PreFXPipeline.js:350`, `getRenderTarget(maxDimension)`), one extra pass per effect. Each object leaves the batch, so that is 1 draw call or more each. Fine for a handful of objects, wrong for 150 chain marbles. |
| postFX (any object, Container, Layer, ParticleEmitter, **Camera**) | `camera.postFX.addBloom(...)`, `layer.postFX.addVignette(...)` | Render targets are **full renderer size** (`renderTarget: 1` means scale 1 of the canvas). At 2560x1440 device px that is 3.7 Mpx per pass. Bloom runs `steps` (default 4) horizontal plus vertical blur passes, then a blend: about 9 full-screen passes. |
| Light2D | `this.lights.enable(); obj.setPipeline('Light2D')`, normal map via `texture.setDataSource(normalCanvas)` | Per-pixel loop over `maxLights` (config, default 10, fixed at boot). Changing pipeline breaks batching, so keep the lit objects contiguous in depth. |
| PointLight game object | `this.add.pointlight(x, y, color, radius, intensity, attenuation)` | Cheap additive radial quad, no normal map. Good for glints. |
| Custom shaders | `Phaser.GameObjects.Shader` (Shadertoy-style quad, `renderToTexture()`), custom `PostFXPipeline`/`SinglePipeline` subclasses registered with `renderer.pipelines.add` | Shader quad: 1 draw. Custom per-object PostFX: full-screen render target each, so **never per marble**. |
| Additive blending | `setBlendMode(ADD)` | Free (same batch). `Fx.ts` already relies on it, and that is correct. |

Docs: [FX concepts](https://docs.phaser.io/phaser/concepts/fx), [FX component API 3.90](https://docs.phaser.io/api-documentation/3.90.0/class/gameobjects-components-fx), [3.60 FX changelog](https://github.com/phaserjs/phaser/blob/v3.60.0/changelog/3.60/FX.md), [Bloom API](https://docs.phaser.io/api-documentation/class/fx-bloom).

### 1.2 Recipes that buy the most "premium" per millisecond

**a) Camera vignette plus a subtle colour grade.** Two cheap full-screen passes. Vignette adds depth, and the ColorMatrix gives a "graded" look (a touch of contrast and saturation). Put them on the gameplay camera only, not on the UI camera.

```ts
const cam = this.cameras.main
cam.postFX.addVignette(0.5, 0.48, 0.92, 0.28)   // x, y, radius, strength
const cm = cam.postFX.addColorMatrix()
cm.saturate(0.12); cm.contrast(0.06, true)      // multiply onto previous
```

Doing the vignette as a **baked radial-gradient image** above the backdrop costs nothing and looks the same, so do that on low-end devices. The backdrop is already a canvas, so the vignette could also be baked into the canvas inside `drawBackground`.

**b) Bloom, but only on the light layer and only on capable GPUs.** Real bloom is what reads as "video game". Do not bloom the whole camera: put the additive glows, sparks and streaks from `Fx.ts` into one `Layer` and bloom that layer. Gate it behind a quality tier.

```ts
const fxLayer = this.add.layer().setDepth(30)       // Fx images and emitters go here
if (quality === 'high') fxLayer.postFX.addBloom(0xffffff, 1, 1, 1.2, 1.4, 3)
```

On mobile, a full-resolution bloom with 3-4 steps at DPR 2 costs about 3-6 ms on a mid-range Adreno or Mali. That is often the whole budget, so the **default on phones must stay "fake bloom"**: the additive `fx_glow` sprites the game already uses. Make them stronger. Each pop should get a large, faint, soft glow (alpha 0.25, radius 4x spacing) **plus** a small hot core. Two-scale glows read as bloom.

**c) Shine on UI and coins.** `preFX.addShine(speed, lineWidth, gradient)` on the coin icon, the "Level complete" title and premium buttons. It is per object and small, so it is cheap. Use it as a periodic sweep, not continuously.

**d) Displacement shockwave.** For a combo of 3 or more, or a chain explosion, a short refraction ripple instead of just a ring. Draw a radial normal-map ring texture once (canvas), then add `cam.postFX.addDisplacement('fx_ripple', 0, 0)`. Tween x/y from 0.02 to 0 over 250 ms and **remove** the effect afterwards. It costs one full-screen pass only while active. `addBarrel(1.03)` tweened back to 1 over 120 ms is a cheap "punch-in" for the biggest combos.

**e) Glow on the frog and the shooter ball** (`Shooter.ts` already uses `preFX.addGlow`). Keep the quality low (0.1 is good) and keep it to one or two objects.

**f) Track bevel with a normal map plus lights from explosions.** The track is a static canvas (`drawTrackTexture`). The "3D" upgrade:

1. Build a **height map** in the same function. Stroke the path several times with decreasing `lineWidth` and increasing grey (or use the distance from the centreline). This gives a rounded border lip and a concave groove. Blur it with `ctx.filter = 'blur(2px)'`.
2. Run a Sobel filter (`getImageData`) into an RGB normal map canvas, encoded as `n * 0.5 + 0.5`.
3. **Bake the static key light on the CPU** into the colour texture: diffuse `N·L`, plus a specular `pow(N·H, 40)` on the polished stone lip. This costs nothing per frame and already looks 3D.
4. Optional dynamic layer: `scene.textures.get(trackKey).setDataSource(normalCanvas)`, `track.setPipeline('Light2D')`, `this.lights.enable().setAmbientColor(0x9a9aa8)`. On each match pop, `this.lights.addLight(x, y, 220*k, tint, 2.2)` and tween the intensity to 0 over 350 ms. **Pops lighting up the stone around them** is the single most "3D" effect a 2D marble game can have. Set `maxLights: 4` in the render config. Only the track uses Light2D (one full-screen quad). Marbles stay on the Multi pipeline.

Phaser normal-map example: [labs.phaser.io: lights](https://labs.phaser.io/index.html?dir=game%20objects/lights/). The Light2D shader is attenuated per light, and the loop runs to `maxLights`.

Height-to-normal (a CPU bake, one time, about 100-200 ms for a full-screen 1440p canvas):

```ts
const h = heightCtx.getImageData(0, 0, w, h).data, out = nctx.createImageData(w, h)
for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
  const i = (y * W + x) * 4, s = (dx: number, dy: number) => h[((y + dy) * W + x + dx) * 4]
  const gx = s(1,-1) + 2*s(1,0) + s(1,1) - s(-1,-1) - 2*s(-1,0) - s(-1,1)
  const gy = s(-1,1) + 2*s(0,1) + s(1,1) - s(-1,-1) - 2*s(0,-1) - s(1,-1)
  const nx = -gx * STRENGTH, ny = -gy * STRENGTH, nz = 255, l = Math.hypot(nx, ny, nz)
  out.data[i] = 128 + 127 * nx / l; out.data[i+1] = 128 + 127 * ny / l; out.data[i+2] = 128 + 127 * nz / l; out.data[i+3] = 255
}
```

If 200 ms matters, do it inside the level intro, or do it on the GPU once with a `Shader` object and `renderToTexture()`.

### 1.3 Marbles: baked canvas vs a live sphere shader

Right now `paintMarble` bakes one 160 px image per colour, and `ChainView` only moves and scales it. **Marbles never rotate**, so the chain reads as sliding stickers. Real rolling is the biggest "3D" cue missing.

**Option A (recommended): baked rolling frames plus a fixed lighting overlay.**

* Bake the *albedo only* (the pattern of the marble set: swirl, cat's eye, stripes, speckle), mapped onto a sphere and rotated about the local X axis, into N frames (16-24). Lighting is **left out** of these frames.
* Every marble = **two batched sprites**:
  1. Body: `frame = floor(distanceTravelled / (2πr) * N) mod N`, `rotation = path tangent angle`. Rolling about the axis perpendicular to motion is correct in a top-down view. The body texture is rotationally symmetric apart from the pattern, so rotating the sprite is safe.
  2. Shade: one shared **lighting overlay** texture, never rotated. It holds the limb darkening, caustic crescent, rim, specular and secondary glint (layers 2-8 of `paintMarble`, drawn on transparent).
* Grey albedo plus `setTint(color)` lets one atlas per *style* serve every colour. Colour-blind palettes are then just different tints, with no rebake.
* The experiment `roll.mjs` baked 24 frames at 128 px with per-pixel sphere mapping in **46 ms** (Node, single thread). The browser cost is similar, about 50 ms per style. Atlas 1024x384, or 1024x512 if you want a power of two for mipmaps. That is about 2 MB, or 2.7 MB with mips, per style. Memory stays flat no matter how many colours there are.
* It works in the Canvas renderer fallback, stays batched (the chain is still about 2-3 draw calls) and ports to Phaser 4 unchanged.

Sphere-mapping core (from the experiment):

```ts
const z = Math.sqrt(1 - x*x - y*y)                       // x,y in [-1,1] on the disc
const y2 = y*cosθ - z*sinθ, z2 = y*sinθ + z*cosθ         // roll about X by θ = 2π·f/N
const lon = Math.atan2(x, z2), lat = Math.asin(y2)       // sample the set's pattern(lon, lat)
```

**Option B: one live sphere shader for all sets.** It is possible: a fragment shader that derives a normal from the quad UV, samples a per-set equirectangular albedo, rotates it by a per-marble phase, and adds Blinn-Phong, Fresnel, reflection from a small environment texture (the level backdrop blurred to 64x32) and fake refraction (sample the albedo with `refract()` offset UVs, plus a caustic on the far side). The problem in Phaser 3 is **per-instance data**. The batched Multi pipeline only carries position, UV, texture unit and tint per vertex. A per-marble `uPhase/uDir` uniform forces a flush per marble, which means about 150 draw calls. A custom pipeline would have to smuggle phase and direction through the tint bytes (8-bit precision, fiddly). Per-object PostFX would allocate full-screen render targets, which is a non-starter. **Use Option B only for one or two hero marbles** (the ball in the frog's mouth, the shop preview), for example as a `Shader` game object:

```glsl
precision mediump float;
uniform sampler2D iChannel0;           // equirect albedo of the set (POT, REPEAT)
uniform sampler2D iChannel1;           // tiny env map (blurred backdrop)
uniform float uPhase; uniform vec3 uTint;
varying vec2 fragCoord; uniform vec2 resolution;
void main() {
  vec2 p = (fragCoord / resolution) * 2.0 - 1.0; float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  vec3 n = vec3(p, sqrt(1.0 - r2));
  float c = cos(uPhase), s = sin(uPhase);
  vec3 q = vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c);           // rolled normal = pattern lookup
  vec2 uv = vec2(atan(q.x, q.z) / 6.2832 + 0.5, asin(q.y) / 3.1416 + 0.5);
  vec3 albedo = texture2D(iChannel0, uv).rgb * uTint;
  vec3 L = normalize(vec3(-0.5, 0.6, 0.7)), V = vec3(0.0, 0.0, 1.0), H = normalize(L + V);
  float diff = 0.35 + 0.65 * max(dot(n, L), 0.0);
  float spec = pow(max(dot(n, H), 0.0), 90.0);
  float fres = pow(1.0 - n.z, 3.0);
  vec3 env = texture2D(iChannel1, reflect(-V, n).xy * 0.5 + 0.5).rgb;
  float caustic = smoothstep(0.55, 1.0, dot(n.xy, -L.xy)) * (1.0 - n.z);   // light exiting far side
  vec3 col = albedo * diff + albedo * caustic * 0.8 + env * fres * 0.6 + spec;
  gl_FragColor = vec4(col, 1.0);
}
```

On a mobile GPU this costs about 25 ALU ops per pixel and 2 texture reads, which is trivial for a couple of 128 px quads.

**Phaser 4** is a reason to revisit Option B later. Its render-node architecture, `SpriteGPULayer` (all instances in one GPU buffer, one draw call) and built-in `setLighting(true)` with self-shadowing and `ImageLight` (panorama plus normal-map image-based lighting) make per-marble normal-mapped spheres with environment reflection a supported path. Migration cost: custom pipelines become render nodes, `preFX/postFX` become `filters.internal/external`, and Bloom, Shine and Circle become Actions (`Phaser.Actions.AddEffectBloom`). The official claim is "a few hours" for standard-API games. Sources: [Phaser 3 vs 4](https://phaser.io/news/2026/05/phaser-3-vs-phaser-4), [Filter system](https://phaser.io/news/2026/05/phaser-4-filter-system), [Migration guide](https://raw.githubusercontent.com/phaserjs/phaser/HEAD/changelog/v4/4.0/MIGRATION-GUIDE.md), [filters skill doc](https://unpkg.com/phaser@4.2.1/skills/filters-and-postfx/SKILL.md), [v4 rendering concepts](https://phaser.io/tutorials/phaser-4-rendering-concepts). Recommendation: **stay on 3.90 now**. Option A plus the fixes here get 90 % of the look. Plan v4 as its own project.

### 1.4 Other art-level upgrades (cheap, canvas-side)

* **Contact shadow plus ambient occlusion.** `ChainView` already draws a shadow sprite offset (+3, +6). Add a second, tight, dark contact shadow directly under each marble (alpha 0.5, 0.9x size, no offset). Two-layer shadows read as "grounded".
* **Neighbour reflections.** A very faint coloured glow between touching marbles (each marble's colour bleeding onto the next one's rim) sells glass. It can be baked into the lighting overlay as a generic rim, then tinted.
* **Depth of field on the backdrop.** Bake the backdrop with `ctx.filter = 'blur(1.5px)'` and keep the track and marbles crisp. The separation reads as a camera lens.
* **One light direction everywhere.** The marble highlight sits top-left. The track lip highlight (`translate(0,-2.5)`) is top-only, and the shadow offsets are +3/+6 (down-right). Align them all to one key light vector in `theme.ts`.

---

## 2. Game feel and juice

References:
* Martin Jonasson and Petri Purho, *Juice It or Lose It*, GDC Europe 2012: [GDC Vault](https://gdcvault.com/play/1016487/Juice-It-or-Lose), [YouTube](https://www.youtube.com/watch?v=Fy0aCDmgnxg). Tweening everything, squash, particles, sound and screen shake applied to a Breakout.
* Jan Willem Nijman (Vlambeer), *The Art of Screenshake*, 2013: [YouTube](https://www.youtube.com/watch?v=AJdEqssNZ-U), [write-up](https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games). 30 tweaks: hit-stop ("sleep"), kickback, permanence, big impact, camera lerp.
* Squirrel Eiserloh, *Math for Game Programmers: Juicing Your Cameras With Math*, GDC 2016: [GDC Vault](https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing). Trauma-based shake: `shake = trauma²`, noise-driven, decays over time. Reference implementation: [Bevy 2D screen shake](https://bevy.org/examples/camera/2d-screen-shake/).
* Steve Swink, *Game Feel* (book, 2008). Also see [Kenney's must-see list](https://kenney.nl/learn/must-see-videos-for-indie-developers).
* Counterpoint: [*Don't Juice It or Lose It*](https://gdcvault.com/play/1020861/Don-t-Juice-It-or). Juice must reinforce information, not bury it. That matters here, where colour reading is the gameplay.

### 2.1 Techniques with concrete Phaser recipes

**Trauma shake (replaces the fixed `cameras.main.shake(...)` calls).** Phaser's built-in shake is uniform random noise with no decay curve, so it looks jittery and cheap. Accumulate trauma instead, and drive the camera offset with smooth noise and a little rotation:

```ts
addTrauma(t: number) { this.trauma = Math.min(1, this.trauma + t) }
update(_: number, dt: number) {
  this.trauma = Math.max(0, this.trauma - dt / 1000 * 1.6)
  const s = this.trauma * this.trauma, time = this.time.now / 1000
  const n = (seed: number) => Math.sin(time * 37 + seed) * 0.6 + Math.sin(time * 61 + seed * 3) * 0.4
  cam.setScroll(this.baseX + n(1) * 14 * RS * s, this.baseY + n(2) * 14 * RS * s)
  cam.setRotation(n(3) * 0.025 * s)
}
```

Directional kick (Vlambeer): on impact, push the camera 2-4 px *along the shot direction* and spring it back. That reads as weight, not chaos.

**Hit-stop / freeze frames.** Pause the chain simulation (not rendering, not particles) for 30-90 ms on a big pop. In Phaser: keep a `freezeUntil` and skip the chain `update` step, or set `this.tweens.timeScale = 0.05` for the freeze window. Scale it with combo size: 0 for a normal 3-match, 40 ms for 5 or more, 70 ms for a combo of 3 or more, 120 ms for the final pop that wins.

**Squash and stretch.**
* Shot ball: stretch along velocity, `scaleX = 1 + v * 0.0006`, `scaleY = 1 / scaleX` (keeps the volume).
* Impact: the hit marble squashes perpendicular to the impact, 0.8/1.2, then springs back with `Elastic.easeOut` over 220 ms. `ChainView` already has a pulse (`cos(elapsed * 26)`). Make it anisotropic, aligned to the impact direction.
* Frog: on shoot, recoil 6 px backwards, mouth 1.15 then 1, `Back.easeOut` 120 ms.

**Easing vocabulary.** UI in: `Back.easeOut`. UI out: `Cubic.easeIn` (fast exit). Numbers counting up: `Expo.easeOut`. Never use `Linear` for anything the player looks at.

**Chromatic flash.** For a combo of 4 or more, a 2-frame RGB split: one full-screen pass of a tiny custom PostFX (`texture2D(uMainSampler, uv ± vec2(amount, 0)).r/b`), active for 80 ms, then removed. The cheap alternative is a camera flash in the marble's colour at 0.25 alpha (already done for a combo of 3 or more) plus a brief `ColorMatrix.brightness(1.15)`.

**Particles with a purpose.** Mixed sizes (a few large, slow, soft ones plus many small, fast, sharp ones), **velocity-aligned streaks** (`rotate: { onEmit: ... }` towards velocity, `scaleX` stretched), and a short "permanence" decal: a faint scorch or glitter on the track for 1-2 s.

**Haptics.** `navigator.vibrate` works on Android Chrome. It is **not supported on iOS Safari** ([MDN Vibration API](https://developer.mozilla.org/en-US/docs/Web/API/Vibration_API), [caniuse](https://caniuse.com/vibration)). Keep the patterns tiny: `vibrate(8)` on a pop, `vibrate([12, 30, 18])` on a combo, `vibrate([40, 60, 80])` on a loss. Put it behind a settings toggle and `reducedMotion()`.

### 2.2 Moment map for a marble shooter

| Moment | Visual | Time | Audio | Haptic |
|---|---|---|---|---|
| **Button press** | Scale to 0.94 on pointerdown, 1.06 then 1 with `Back.easeOut` on release, a 1-frame brighten, Shine sweep on primary CTAs | 60 / 140 ms | Short click, pitch varied ±3 % | `vibrate(5)` |
| **Shoot** | Frog recoil plus mouth pop, ball stretch along velocity, muzzle glow, trail (exists) | 0 | "thwip" with the pitch tied to the ball colour (each colour = a scale degree) | none |
| **Hit (insert, no match)** | Squash the hit marble, neighbours bump outwards (wave along the chain, 2-3 marbles each way, decaying), small sparks (exist), directional camera kick 2 px | none | Glass "tick", high-passed | none |
| **Pop (match)** | Marbles shatter outward (exists), two-scale glow (soft big plus hot core), light on the track via Light2D, decal glitter | Hit-stop 0-40 ms | Glass chime plus noise burst, pitch up 2 semitones per combo (exists in `Sfx.match`) | `vibrate(8)` |
| **Combo escalation** | Each step adds rings (exists), stronger trauma (0.25 + 0.1·combo), popup text bigger and coloured per step, from combo 3 on a displacement ripple and chromatic flash; the music filter opens one notch | 40-120 ms | Stinger arpeggio up the scale (exists), sidechain duck of the music | `[12,30,18]` |
| **Gap close (chain snaps back)** | The two ends slam with a squash, a ring at the seam, camera kick towards the seam | 30 ms | Heavier "clack" with low end | `vibrate(10)` |
| **Chain near the hole** | Hole glow pulses red at the danger rate, a vignette that tightens and tints red, a faint heartbeat camera zoom (1.0 to 1.01) | none | Low drone (exists in `setIntensity`), plus a heartbeat thump and low-pass on the music | Heartbeat `vibrate(15)` every ~1 s when very close (optional) |
| **Win** | Slow motion to 0.3 over 200 ms on the last pop, white flash, remaining marbles pop sequentially along the path (reverse Zuma "score crawl"), coins fly to the HUD counter along bezier curves, counter ticks up with `Expo.easeOut` | Hit-stop 120 ms | Rising arpeggio, the music resolves to the tonic, a reverb swell | `[20,40,20,40,60]` |
| **Lose** | Chain accelerates into the hole, each marble falls in with a scale-down plus a brief red flash, desaturate the camera (`ColorMatrix.grayscale(0.7)` tweened), a slow zoom-in to the hole | none | Descending glissando, low-pass sweep on the music down to 300 Hz, then silence | `[40,60,80]` |
| **Coin pickup** | Coin spins (scaleX via `cos`), flies to the HUD, the HUD icon squash-bounces on arrival, a Shine sweep on the counter | none | Bright "ting" with the pitch rising per coin in a burst (reset after 400 ms) | `vibrate(4)` |

Rule: everything must still read under `reducedMotion()` (already respected in `Fx.ts`). Replace motion with brightness and colour, never remove the feedback.

---

## 3. HiDPI and 4K

### 3.1 Resolution handling in Phaser 3

The project's approach is right: the canvas is in device pixels (`width = innerWidth * RS`) and is shown at CSS size via `scale.zoom = 1/RS`. Phaser 3.90 has no working game-level `resolution` setting (only `Text.style.resolution`), so this manual pattern is the standard way to get device-pixel rendering. What is missing:

1. `pixelArt: false, roundPixels: false` (section 0). This is the main reason it doesn't look sharp.
2. **Hard-coded pixel sizes inside textures.** `drawRing` uses `lineWidth = 6` on a 128 canvas and `drawHole` uses `lineWidth = 5/16`. These are fine as long as the textures are displayed near their native size. Rule: *bake every texture at `displaySizeInDevicePx × 1.0-1.5`*. Bigger wastes memory and aliases without mips. Smaller blurs.
3. **Size textures from layout.** Marble textures could be baked at `ceil_pow2(spacing * RS * 1.25)` instead of a fixed 160. A 1440p tablet at DPR 2 may want 128, and a small phone only 64.
4. **Cap the DPR by GPU tier.** `RS ≤ 2` is good. Also drop to 1.5 when the measured frame time stays above 18 ms for 2 s (dynamic resolution). Doing this needs a resize plus a texture rebake, so do it only between levels.
5. **Camera zoom on rotation** (`GameScene.ts:536`). With linear filtering and mips, downscaled textures stay clean. Without them, the result is what you get today.

### 3.2 Text razor-sharp

* `Phaser.GameObjects.Text` renders to its own canvas at `style.resolution` (default 0, which means the game config resolution of 1). Because font sizes here are already multiplied by `RS`, the text canvas is device-resolution, which is good. **Never scale text above 1** in tweens (`popup` scales from 0.5 to 1, which is fine). For "pop" scaling above 1, render the text at the peak size and tween from 0.6 to 1.
* For text that changes every frame (score counter), use a **BitmapText** built at runtime from canvas: `Phaser.GameObjects.RetroFont` or a generated atlas plus `this.cache.bitmapFont.add`. Re-rasterising a Text canvas every frame is slow and re-uploads a texture.
* Wait for web fonts before creating Text (done in `main.ts`). Set `padding` on text with stroke or shadow so glyphs aren't clipped.
* Snap static UI text to whole device pixels (`setPosition(Math.round(x), Math.round(y))`). Keep `roundPixels` off globally so marbles glide.

### 3.3 Texture memory budget (mobile)

GPU memory per texture = `w * h * 4` bytes (+33 % with mips). Painted full-screen canvases are the big items:

| Item | Size at a 1170x2532 phone (RS=2 cap, about 1170x2532 device px) | MB |
|---|---|---|
| Backdrop | 1170x2532 | 11.9 |
| Track | same | 11.9 |
| Track normal map (if Light2D) | same | 11.9 |
| Marble style atlas (Option A) | 1024x512 + mips | 2.7 per style |
| Frog, icons, glows | small | < 3 |

Budget: keep the game **under ~64-96 MB of textures** on phones. iOS Safari reloads tabs under memory pressure (as a rough rule, a few hundred MB of total process memory on older iPhones), and WebGL texture memory counts towards that. Practices:
* Merge the backdrop and the track into **one** baked canvas when the track is static and not Light2D-lit, which saves 12 MB.
* Destroy level textures on scene shutdown (`this.textures.remove(key)`). The keys include path hashes, so they pile up over a session.
* A `CanvasTexture` keeps its 2D canvas alive on the CPU side as well as the GPU copy, so every full-screen painting is stored twice. For large static paintings, draw the canvas once into a `RenderTexture` (GPU only), then remove the canvas texture. Measure with the Chrome task manager or Safari Web Inspector before and after.

---

## 4. Procedural audio that sounds rich

What exists: a pentatonic generative score at 72 BPM with lookahead scheduling (good: [*A Tale of Two Clocks*](https://web.dev/articles/audio-scheduling)), a two-oscillator ±5 cent pad, a convolution reverb from a 3.2 s exponentially decaying white-noise IR, a music bus and an SFX bus. **No compressor or limiter, no ducking.**

### 4.1 Better generated reverb

White noise times a decay envelope has a flat spectrum, so the tail is as bright as the attack. That is the "cheap reverb" sound. Real rooms lose high frequencies first. Generate the IR **offline with filters**, the same way [Tone.js `Reverb`](https://tonejs.github.io/docs/latest/classes/Reverb.html) does:

```ts
async function makeIR(ctx: BaseAudioContext, seconds = 2.8, preDelay = 0.018): Promise<AudioBuffer> {
  const sr = ctx.sampleRate, len = Math.floor(sr * (seconds + preDelay))
  const off = new OfflineAudioContext(2, len, sr)
  const noise = off.createBuffer(2, len, sr)
  for (let ch = 0; ch < 2; ch++) {                       // decorrelated L/R = width
    const d = noise.getChannelData(ch)
    for (let i = Math.floor(preDelay * sr); i < len; i++) d[i] = Math.random() * 2 - 1
  }
  const src = off.createBufferSource(); src.buffer = noise
  const lp = off.createBiquadFilter(); lp.type = 'lowpass'
  lp.frequency.setValueAtTime(9000, 0)
  lp.frequency.exponentialRampToValueAtTime(600, seconds)   // tail darkens over time
  const env = off.createGain()
  env.gain.setValueAtTime(1, preDelay)
  env.gain.exponentialRampToValueAtTime(0.0001, seconds + preDelay)
  src.connect(lp).connect(env).connect(off.destination); src.start()
  return off.startRendering()
}
```

Also: add a few **early reflections** (3-6 short taps at 7-40 ms in the IR), high-pass the reverb send at about 200 Hz so the bass doesn't wash, and use a separate short "room" IR (0.4 s) for SFX so pops sit in the same space as the music. [MDN ConvolverNode](https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode).

### 4.2 Richer voices

* **Detuned unison with stereo spread.** 3-5 sawtooth or triangle oscillators at ±0, ±7, ±12 cents, each through a `StereoPannerNode` at -0.6 to +0.6. This is the "supersaw" principle, and the pad is currently two oscillators in mono.
* **Filter envelopes.** Every voice goes through `BiquadFilter(lowpass)`, with the cutoff enveloped (attack to 4-6x the fundamental, decay to 1.5x) and Q about 0.7-2. This gives a plucked or bowed shape, where a static tone sounds like a test signal.
* **Slow modulation.** An LFO (0.1-0.3 Hz) on the pad's filter cutoff and a slight `detune` drift (±3 cents). Tie the cutoff to `intensity` (danger) so the music "opens" with tension.
* **Bell and chime timbre for marble sounds.** FM synthesis: modulator ratio 3.5, index enveloped from 6 to 0 in 300 ms. Or 3-4 inharmonic sine partials (1, 2.76, 5.4, 8.93) with faster decay on the higher partials. This sounds like glass, unlike a single sine.
* **Humanisation.** Timing jitter ±8 ms, velocity ±12 %, occasional ghost notes. Per-hit SFX pitch varied ±2-4 % so repeated pops never sound identical (the "machine-gun effect").

### 4.3 Ducking (sidechain-style)

Web Audio's `DynamicsCompressorNode` has no sidechain input, so schedule the duck directly. On every big SFX, dip the music bus:

```ts
duck(depth = 0.45, attack = 0.015, release = 0.35) {
  const g = this.musicDuck.gain, t = this.ctx.currentTime   // musicDuck sits between musicBus and master
  g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, attack / 3); g.setTargetAtTime(1, t + attack, release / 3)
}
```

Use it on combo stingers, win and lose. The pops cut through without the mix getting louder.

### 4.4 Master chain (mastering)

```ts
const comp = ctx.createDynamicsCompressor()        // glue
comp.threshold.value = -18; comp.knee.value = 12; comp.ratio.value = 3
comp.attack.value = 0.01; comp.release.value = 0.2
const lim = ctx.createDynamicsCompressor()         // brickwall-ish limiter
lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20
lim.attack.value = 0.002; lim.release.value = 0.08
const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = 2
const low = ctx.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 35
master.connect(low).connect(air).connect(comp).connect(lim).connect(ctx.destination)
```

This stops combo pile-ups clipping (many simultaneous voices go over 0 dBFS today). It also lets you raise the overall loudness to the level of commercial web games. [MDN DynamicsCompressorNode](https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode), [MDN Web Audio best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices).

Performance: one convolver of about 3 s stereo is the most expensive node. Keep a **single shared** reverb (music plus SFX sends) and avoid creating more than ~40 voices per second. Reuse the noise buffer (already done).

---

## 5. Priority list

1. `render: { pixelArt: false, roundPixels: false, antialias: true }`. This fixes nearest sampling and pixel snapping on every HiDPI device (section 0).
2. Power-of-two texture sizes plus `mipmapFilter: 'LINEAR_MIPMAP_LINEAR'`, with marble textures sized from layout (sections 0 and 3.1).
3. Rolling marbles: a baked albedo frame atlas (rotation = path tangent, frame = distance) plus a fixed lighting overlay, with tint per colour (section 1.3, option A).
4. Track bevel: a baked height map, a normal map and a CPU-lit stone lip, then Light2D flashes from pops (section 1.2f).
5. Trauma-based, noise-driven, directional camera shake plus hit-stop scaled by combo (section 2.1).
6. Squash and stretch on the shot ball, the hit marble and the frog recoil, plus a neighbour bump wave on insert (section 2.2).
7. Camera vignette and colour grade, bloom only on an FX layer and only on high tier, and two-scale additive "fake bloom" by default (section 1.2a/b).
8. Audio master chain (compressor plus limiter), a filtered generated IR, unison or FM voices and music ducking (section 4).
