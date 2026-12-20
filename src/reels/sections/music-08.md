# Spot-ink zine print

Kind of video: Music video.

## 1. One line
A small-run stencil-duplicator print: two or three see-through spot inks overprinted on warm paper, grainy and slightly off register.

## 2. Fits which content
Upbeat retro, indie and city-life songs; gig-poster energy.

## 3. Ground
Draw plates, then print. Use an offscreen canvas whose R, G and B channels hold the density of three plates; each object fills once and knocks out what is behind it, with at most two inks in any spot. Tones come in 3 to 7 fixed steps. Halftone dots (one angle per plate, such as 15, 75 and 0 degrees, about 10 px apart) only for gradients and shadows; flat areas get fine random grain, vertical streaks and pinholes. Multiply inks onto warm paper. Each plate is offset 2 to 4 px; leave an 8 to 10 px paper-white halo around the subject.

## 4. Colours and type
Palette to start from: #F5EFE1, #1E4096, #FF46A8, #FFE200, #2A2140.
Typography: heavy sans lyrics printed solid inside a paper-white strip.
Fonts to use: "Archivo Black" for lyrics, "Space Mono" for small details.

## 5. Signature motion
Characters change drawings 12 times a second, with changes aligned to beats in data.music. One slow move per shot (push at most 5 percent or a short pan); dots and grain stay pinned to the paper. New things print in with a roller sweep of 0.06 to 0.1 s led by a dense ink line, the key part done by the beat. On each downbeat one or two plates jump 10 to 15 px off register for about 60 ms and snap back. Grain swaps between 2 to 3 baked versions each beat.

## 6. Beats
- Intro: bare paper; plates print one after another on the first beats.
- Verse: two inks only, wide shots, lyrics printed in chunks on eighth notes.
- Chorus: the third ink comes on, colours swap between plates, framing punches in, type grows.
- Quiet bridge: one ink, lots of paper.
- Ending: the last plate prints and the register settles.
- Master transition: a misregister jump on the downbeat, then a roller sweeps the next shot across over one beat, the seam hidden in the roller's ink line.

## 7. Rules
1. Only the inks and their overlaps; paper white does the highlights.
2. Never print yellow over blue; lit faces are pink plus yellow, shadows blue.
3. Register stays fixed except on the downbeat jump.
4. Bake dots at the output resolution.
5. Lyric strip low on vertical films; letters get a 2 to 3 px same-colour stroke.

## 8. Avoid
A full-colour vector image with a halftone filter, dots over every flat area, three inks stacked into mud.

Adapted from wish-motion/skills (MIT).
