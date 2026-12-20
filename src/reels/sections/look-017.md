# Shutter Bands

Kind of video: Kinetic typography.

## 1. One line
Make a bold typographic promo where horizontal colour bands slide across like a shutter to switch between scenes of big condensed words. Use for brand launches, service promos and short social teasers.

## 2. Fits which content
punchy promos built from a few strong words, a promise and a logo.

## 3. Ground
- Bands: Six equal horizontal strips covering the frame, each a single flat colour
- Rows: Scenes are built from three full-width rows, alternating dark and light, each holding one word or one short phrase
- End card: Logo and one plain tagline on navy

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #0E1A2B, #F2EEE6, #FF5A1F.
Palette notes: Three flat colours: navy #0E1A2B, ivory #F2EEE6, one loud accent such as orange #FF5A1F
Typography: A tall condensed display face in caps for single words (180 to 220 px); a heavy grotesk for sentences (130 to 150 px)
Fonts to use: "Anton", "Inter".

## 5. Signature motion
- Opening rows carry marquee words that drift sideways at a steady pace, alternate rows moving in opposite directions.
- Shutter transition: bands slide in from alternating sides in 300 to 350 ms with 30 to 40 ms stagger, the scene swaps underneath, then the bands exit to the opposite side.
- Inside a scene, each row slides in on its own (450 ms, expo out) so the sentence builds row by row.
- Hold every scene 1.2 to 1.8 s; use a slow 3 to 4% scale push on held text so it never freezes.

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- Every held word is fully on screen.
- bands cover the frame completely before each swap.
- one accent element per scene.

## 8. Avoid
More than three colours, words over eight letters in condensed rows, invented stats, more than four shutters in 15 s.

Adapted from nexu-io/openmotion, library skill openmotion-shutter-bands (Apache-2.0).
