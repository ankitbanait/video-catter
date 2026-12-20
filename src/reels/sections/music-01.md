# Pixel game music video

Kind of video: Music video.

## 1. One line
An old game console screen: a hand-placed sprite hero runs through parallax levels while lyrics type into a dialogue box.

## 2. Fits which content
Light, playful, nostalgic songs; chiptune, indie pop, anything with a bouncy steady beat.

## 3. Ground
Draw everything on a tiny offscreen canvas (320x180, vertical 180x320) and scale it up by a whole number with imageSmoothingEnabled = false, reset every frame. One fixed palette of 16 to 24 colours; gradients (sky, water) use 4x4 ordered dithering, never smooth fades. Two or three parallax layers move in whole pixels.

## 4. Colours and type
Palette to start from: #0F1A2B, #2E5E8C, #F2D46B, #E8574A, #F4F1E6.
Typography: blocky pixel letters drawn on the small canvas, then scaled with the scene.
Fonts to use: "Press Start 2P" for lyrics, "Silkscreen" for small game labels.

## 5. Signature motion
Sprites swap drawings, no tweening (walk 4 frames, jump 3). Read data.music: on every beat the hero takes a step pose, a coin or star pops 4 px and the clouds step one notch; on every downbeat the camera kicks 1 px and a palette step flashes for 0.08 s. Lyrics type in one letter per half beat. Something big (hero, waves, clouds) always changes drawing at least every 0.25 s.

## 6. Beats
- Intro: title-screen level, hero idles, a blinking "press start" style arrow on the beat.
- Verse: wide level shots, hero walks left to right, dialogue box low and steady.
- Chorus: closer and brighter. Swap to a sprite drawn 2 to 3 times bigger (or a 160x90 canvas), switch to the day palette, sprite frames run twice as fast, a jump lands on each downbeat.
- Quiet bridge: night palette, falling single-pixel snow, hero sits.
- Ending: level-clear pose on the last downbeat, box closes.
- Master transition: a 16x16 diamond-grid wipe that flips cell by cell from the hero's face outward over one beat, finishing on a downbeat. Every pixel is either the old shot or the new, never a blend.

## 7. Rules
1. Draw text and lines on the small canvas before scaling, never after.
2. No colour outside the palette, including during transitions.
3. Camera moves in whole small-canvas pixels.
4. The dialogue box sits on top, still, away from the hero; low on vertical films.
5. Outline tiny sprites in grey or blue, not black.
6. One accent colour per screen.

## 8. Avoid
A smooth illustration put through a mosaic filter, blurry upscales, anti-aliased edges, soft gradients, dissolves.

Adapted from wish-motion/skills (MIT).
