# Adaptive Layout

Kind of video: Product demo.

## 1. One line
Make a product promo where one set of selling points re-flows between desktop, tablet and phone layouts on a dark grid, after a stretched-type opener. Use for design systems, responsive tools, multi-platform apps and any product that promises to fit every screen.

## 2. Fits which content
responsive tools, design systems and multi-platform apps.

## 3. Ground
- Background: Deep navy #0D1330 with a faint 40 px blueprint grid in sky blue at 6% opacity
- Accent: Sky #5CC8FF for the lead card and highlights, amber #FFB547 for icon tiles; everything else white or #1B2556
- Frame: A thin rounded outline (2 px sky at 55%) that stands for the device; radius grows as the frame narrows (28 → 44 px)
- Cards: Three cards with the same title, line and small visual in every layout; the first card is the filled lead card

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #0D1330, #5CC8FF, #FFB547, #1B2556.
Typography: One heavy grotesk (800 weight), 120 to 140 px for the opener, 34 to 54 px card titles, 19 to 22 px card lines
Fonts to use: "Anton", "Inter".

## 5. Signature motion
- Opener: the headline snaps out of a light streak (scaleX 2.4 → 1, scaleY 0.08 → 1, 550 ms, expo-out).
- Layout changes are a single 700 ms power3-in-out move of the frame and all cards together, cards staggered by 50 ms. Never cut between layouts.
- Each layout holds 1.2 to 1.6 s with a short side label (Desktop / Tablet / Phone) fading in after the move settles.
- Close by collapsing the cards into the logo mark (500 ms), logo and tagline pop in with a small overshoot.

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- Same three points, same order, in every layout.
- no text clips during a move.
- each layout readable for 1 s+.
- labels name only supported platforms.

## 8. Avoid
Changing the wording between layouts, more than three cards, text that reflows mid-move into overlap, decorative device mockups that hide the cards, invented platform support.

Adapted from nexu-io/openmotion, library skill openmotion-adaptive-layout (Apache-2.0).
