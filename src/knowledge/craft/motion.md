# Motion and camera

## Three questions before any number
What should the viewer feel? What is the small story of this moment (set-up, action, result)? What makes it
believable (weight, follow-through, arcs)?

## Timing
| Move | Duration |
|---|---|
| Entrance | 0.45 to 0.7 s, fast start, gentle settle |
| Exit | 0.25 to 0.35 s, gentle start, fast end |
| Interface feedback | 0.1 to 0.2 s |
| Panel or card change | 0.2 to 0.4 s |
| Hero or full-screen change | 0.4 to 0.8 s |
| Stagger between words | 40 to 80 ms |
| Children trail their parent | 60 to 120 ms |
| Settle hold after a burst | 0.4 to 1.0 s |

Curves: entrance cubic-bezier(0.16, 1, 0.3, 1); exit (0.7, 0, 0.84, 0); move on screen (0.65, 0, 0.35, 1); playful
overshoot (0.34, 1.56, 0.64, 1). Linear only for loops.

## Three layers move at once
Main action (what the eye follows), support (a shadow, a label settling late), and background life (a slow drift).
Only the main action is fast.

## Build a beat in steps
Container 0 to 0.3 s, main drawing 0.3 to 1.6 s, the punchline with its sound 1.6 to 2.4 s, then hold 0.8 to 1.2 s.
Structure appears at once; values wait for the word that says them.

## Camera
- Slow push 0.6 to 1.5 s, pull 0.8 to 2 s, glide 0.5 to 0.9 s, punch-in 0.25 to 0.35 s by 18 to 32 percent, slam 0.17 s.
- Fast moves only on reveals. Never three pushes in a row.
- Risk order for anything generated: static, slow pan or single push first; arcs and cranes second; orbits, fly-throughs
  and dolly zooms last.
- 2.5D picture motion: far layers move least. Gentle: 24 px sideways, 8 up, 36 depth. Medium: 44, 14, 68. Strong:
  68, 22, 105. If the subject touches the frame edge, stay gentle and zoom in 1.2x or more.

## Rhythm
- One "breath" (a 2 to 4 s hold) and one "burst" (3 or 4 cuts on consecutive beats) per film.
- On music, the peak of a move lands on the beat, not its start: start a slide 0.4 beat early, a grow 0.5 beat early.
- Plan section lengths in whole beats. Speed up by shortening sections, not by raising the tempo.
- Something changes every 1 to 3 s in a reel, every 3.5 to 5 s in an explainer.

## Transitions
- Hard cut on an event is the default. Never cut from a still to a still. No generic crossfades.
- Pick one master transition idea per film: one continuous take, cuts on the beat, collage, zoom into the next
  picture, fixed camera with time passing, a stage or book, split panels. The third use in a row of the same device
  loses its effect.
- The best transition grows out of something already in the frame. The incoming move starts 2 to 4 frames before the
  cut. Whip pans 0.3 to 0.5 s.

## Choosing how to draw a scene
| What fills the scene | Draw it with |
|---|---|
| Lines that draw themselves, sketches | SVG or canvas paths |
| Characters, walking, shape morphs | canvas or SVG |
| Particles, light, dust | canvas |
| Text, numbers, counters, cards | HTML and CSS |
| Real 3D with light and shadow | Three.js |
| Charts and maps | D3 |
| Things that fall or stack | Matter.js, simulated once in setup |
| Small icons and stickers | Lucide, Lottie |
One scene, one main technique; others only help.

## Rules for code-drawn scenes
- Everything is a function of time: no clocks, no timers, no random without a seed. Two renders give the same frames.
- The first frame is full (no fade from black). The last 0.5 s is calm, because the next transition lands there.
- At most 3 flashes a second. Avoid glow blobs, purple gradients, glitch and blur transitions unless the style asks.

Sources: iart-ai/motion-skills, Neelshah1810/Claude-Video-Skills, alchaincyf/huashu-art-motion, actionow-ai/vvv,
wish-motion/skills, leodavincs/kalem, maobao-ai/banana3-25d-parallax, doorlessai/explainer-video,
codepawl/creator-generalist (all MIT).
