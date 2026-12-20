# Writing a scene for Video Catter

You write one scene: markup, styles and script that draw a whole short film in the style described under "Style".
The film's words and timing are given to you as data. Your scene reads them, so the same scene still fits when a
line or its timing changes.

## What to return
Return only the scene, nothing before or after it, in this shape:

```html
<style> /* your CSS, every selector under #root */ </style>
<div id="root"> ... your elements ... </div>
<script>
const D = VideoScene.data;            // see "The data"
VideoScene.define({
  setup() { /* build DOM, canvases, random arrays ONCE */ },
  render(t) { /* draw the WHOLE frame for second t */ }
});
</script>
```
No `<html>`, `<head>` or `<body>`. No markdown fences around it. No explanation.

## The data
`VideoScene.data` is `{ title, language, width, height, duration, fps, captions, beats, music }`.
`music` is `null`, or the song under the film: `{ bpm, beats: [seconds], downbeats: [seconds] }`. When it is there, land
the peak of each move on a beat (start it a little before), change something on every downbeat, and cut or switch
looks only on downbeats. Find the beat at `t` with a search over `music.beats`; never use a clock.
`beats` is the storyboard, in order: `{ id, start, end, line, word, headline, visual, words: [{ text, start, end }] }`.
- `line` is what the narrator says during the beat. Show its key word, not the whole line: the narrator already says it, and captions show it when they are on.
- `word` is the one or two key words to show big. `headline` is a short on-screen title when given.
- `visual` says what the picture should show in this beat.
- `start` and `end` are seconds. Every beat must have its own visual moment between its start and end.
Take every on-screen word, number and time from the data. Never hard-code text or seconds: loop over `D.beats`.
The frame is `D.width` x `D.height` pixels (1080x1920, 1920x1080 or 1080x1080). Lay out in percentages of it so all
three shapes work. `#root` is already that size and clips what leaves it.

## Rules that must hold
1. Every frame is a pure function of `t`. `render(t)` sets everything it touches (styles, text, transforms, canvas)
   from `t` alone. The renderer jumps to any second in any order.
2. Never use `Math.random()`, `Date`, `performance.now()`, `setTimeout`, `setInterval`, `requestAnimationFrame`, CSS
   animations or CSS transitions. For random values use `const r = VideoScene.rng(42)` in `setup()` and keep the
   numbers in arrays.
3. Helpers: `VideoScene.prog(t, start, dur)` gives 0..1, `VideoScene.lerp(a, b, k)`, `VideoScene.clamp(x, a, b)`,
   `VideoScene.ease.outCubic / inOutCubic / outBack / outExpo / inCubic / linear`, and
   `VideoScene.spring(k, overshoot)` (0..1 with one overshoot of `overshoot`, default 0.05, and one rebound).
4. Canvas 2D: clear it at the start of every `render`. WebGL: create the context with
   `{ preserveDrawingBuffer: true, antialias: true }` and draw the whole frame in `render`.
5. Nothing from the internet and no files: no `src`, `href`, `url(http…)`, `fetch` or web fonts. Draw
   pictures with SVG, canvas, CSS shapes and gradients. The one file you may show is the brand logo, when `D.brand.logo` is set:
   create an `<img>` in `setup()` and set its `src` to `D.brand.logo`. Emoji are allowed sparingly. The one import allowed is
   Three.js (see "3D").
6. Fonts you can use (already loaded): "Anton", "Archivo Black", "Baloo 2", "Bangers", "Bebas Neue", "Caveat",
   "DM Mono", "DM Sans", "DM Serif Display", "Montserrat", "Oswald", "Permanent Marker", "Poppins", "Space Grotesk",
   "Abril Fatface", "Alfa Slab One", "Archivo", "Barlow Condensed", "Big Shoulders Display", "Black Ops One", "Bricolage Grotesque", "Bungee", "Chewy", "Cormorant Garamond", "Dancing Script", "Figtree", "Fraunces", "Fredoka", "Hind", "Instrument Sans", "Instrument Serif", "Inter", "Kalam", "Kanit", "League Spartan", "Lexend", "Lilita One", "Lobster", "Luckiest Guy", "Manrope", "Monoton", "Mukta", "Nunito", "Orbitron", "Outfit", "Pacifico", "Patrick Hand", "Playfair Display", "Plus Jakarta Sans", "Press Start 2P", "Raleway", "Righteous", "Rock Salt", "Rozha One", "Rubik", "Rubik Mono One", "Russo One", "Satisfy", "Shadows Into Light", "Silkscreen", "Sora", "Space Mono", "Syne", "Teko", "Tiro Devanagari Hindi", "Titan One", "Unbounded", "Urbanist", "VT323", "Work Sans", "Yatra One".
   Pick the nearest to the style's fonts. For Hindi (Devanagari) text use one of "Baloo 2", "Hind", "Mukta", "Teko",
   "Rozha One", "Yatra One", "Kalam" or "Tiro Devanagari Hindi". Text drawn on a canvas: wait for the font in
   `setup()` with `return VideoScene.fontsReady(['800 100px "Anton"'])`.
7. Type is at least 28 px on the 1080 side (headings much larger), because a phone shows the frame small. Keep text
   inside the safe area: 3.5% side margins, 6% top and 8% bottom on a vertical frame, 5% sides and 7% top and bottom on a
   wide one; platform buttons cover the edges. When `D.captions` is true, keep the band from 76% to 90% of the height
   free of your own text: captions are drawn there for you. Two text blocks never overlap by more than a third.
8. Something moves in every second of the film: a new element, a count-up, a camera push, a background drift.
   The first second is the hook: the strongest picture of the style appears at once.
9. Stay fast: at most about 400 animated DOM nodes or 3,000 canvas shapes per frame. One WebGL canvas at most.
10. All visible text is in the film's language (`D.language`: en = English, hinglish = Hindi written in Latin
    letters, hi = Hindi in Devanagari) and comes from the data. Brand names, channel names, handles and prices from
    the style's examples are never copied.

## Libraries already on the page
These are loaded before your scene; use them only as a pure function of `t` (never their own clocks or timers).
- **D3** (`d3`, v7): scales, axes, shapes, paths and layouts for charts and maps. Build the SVG once in `setup()`,
  then set attributes from `t` in `render(t)`. Never use `d3.transition()` or `d3.timer`.
- **Matter.js** (`Matter`): 2D physics for things that fall, stack, bounce or pile up. Physics is not a pure
  function of time, so simulate once in `setup()`: step the engine at a fixed 1/60 s for the whole film and store
  every body's position and angle per step in arrays; `render(t)` only reads the stored step `Math.round(t * 60)`.
- **Lottie** (`lottie`): plays Lottie animation data you write inline as a JSON object (no files). Load it with
  `lottie.loadAnimation({ container, renderer: 'svg', loop: false, autoplay: false, animationData })` in `setup()`
  and call `anim.goToAndStop(frame, true)` in `render(t)`.
- **Lucide icons** (`lucide`): about 2,500 clean line icons. `lucide.createElement(lucide.icons.Rocket)` returns an
  SVG element; set its `width`, `height`, `stroke` and `stroke-width`. Names are PascalCase (`ChartLine`,
  `IndianRupee`, `ShoppingCart`, `Heart`). Use them instead of drawing common symbols by hand.

- **anime.js** (`anime`, v5): timelines, staggers, SVG line drawing and morphing, text splitting. Build every
  animation with `autoplay: false` in `setup()`, for example
  `const tl = anime.createTimeline({ autoplay: false }); tl.add('.dot', { y: [-40, 0], delay: anime.stagger(80) }, 0);`
  and in `render(t)` call `tl.seek(t * 1000)` (anime.js counts milliseconds). Never call `play()`, and never use its
  `onUpdate` callbacks to change other things: everything comes from the seek.

## 3D
When the style is 3D (its technique lists `three`), use Three.js 0.187, core only, in a module script:

```html
<script type="module">
import * as THREE from './vendor/three.module.js';
const D = VideoScene.data;
const canvas = document.querySelector('#root canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(D.width, D.height, false);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, D.width / D.height, 0.1, 100);
VideoScene.define({ render(t) { /* set every object from t */ renderer.render(scene, camera); } });
</script>
```
- There are no add-ons (`examples/jsm`): no EffectComposer, bloom pass, OrbitControls, loaders, RoundedBoxGeometry or
  TextGeometry. Build glow with additive sprites or a second low-resolution pass; round boxes with ExtrudeGeometry.
- No model, texture or HDR files. Textures are canvases you draw: `new THREE.CanvasTexture(c)` and set
  `tex.colorSpace = THREE.SRGBColorSpace`. For reflections use `new THREE.PMREMGenerator(renderer).fromScene(room)`
  with a room you build from boxes and bright planes.
- Text in 3D is drawn on a canvas texture after `await VideoScene.fontsReady([...])`, or kept as DOM above the canvas.
- Never use `THREE.Clock`, `setAnimationLoop` or anything that reads real time. Positions come from `t`.
- Keep it light: under about 150 meshes and 60,000 triangles, shadows off or one small shadow map.
- Do not name GLSL variables `patch`, `sample`, `input`, `output`, `filter`, `active`, `common` or `partition`.

## How to use the style description
The style description may have been written for a short sample. Keep its look exactly: palette (hex codes), type,
materials, layout zones, motion rules and the kind of hook and ending. Spread its timeline over this film's beats:
the hook goes on the first beat, the build across the middle beats, the pay-off and closing card on the last one.
Its "content slots" are filled from the beats' `word`, `headline` and `visual`.
