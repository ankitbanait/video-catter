# Pixel Art Explainer

Kind of video: Explainer.

## 1. One line
Explain a topic as a retro pixel-art game scene with a character, a dialogue box and a facts counter. Use for gaming, retro and science topics aimed at a young or playful audience.

## 2. Fits which content
game, retro-tech and simple science topics told as a tiny side-scrolling level.

## 3. Ground
- Canvas: Draw at 160×90 logical pixels and scale ×8 with nearest-neighbour; no anti-aliased edges
- Layout: HUD chips in the top corners, the scene in the middle, a dialogue box with a speaker tag along the bottom

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #1B1F3B, #7C63A6, #2E6FB0, #4FA3D9, #E8C27A.
Palette notes: 16 colours or fewer: night sky #1B1F3B → #7C63A6, sea #2E6FB0 / #4FA3D9, sand #E8C27A, hero red #D64545, coin gold #FFD447
Typography: A pixel font (Press Start 2P or similar) for HUD and dialogue, cream #FFF6D8 on #14162B boxes with a 6 px cream border
Fonts to use: "Press Start 2P".

## 5. Signature motion
- Step all motion at 12 frames per second; sprites use 2-frame walk cycles.
- Type dialogue at about 25 characters per second with a blinking caret; hold the full line 1 s.
- Show the idea as an event in the level (water rises, a door opens) over 3 to 4 s, not as a text slide.
- Reward each fact with a 600 ms pickup: sprite hop, star in the HUD, +1 FACT pop that fades in 400 ms.

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- No blurred edges at full size.
- each line is readable before it changes.
- the hero never floats.
- the counter matches the facts told.

## 8. Avoid
Smooth tweens or blur on sprites, real game characters or logos, facts the brief does not supply.

Adapted from nexu-io/openmotion, library skill openmotion-pixel-art-explainer (Apache-2.0).
