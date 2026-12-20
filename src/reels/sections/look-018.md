# Split Slot Type

Kind of video: Kinetic typography.

## 1. One line
Cut words into slices that slide apart and reassemble, and spin a slot-machine column to swap one benefit word at a time. Use for product promos that rotate through features, audiences or use cases.

## 2. Fits which content
promos that keep one fixed phrase and swap the last word ("Back up your photos / notes / code"), or a headline that breaks to reveal the next.

## 3. Ground
- Background: Deep night #0A1018, flat, no texture
- Slot window: Fixed word baseline; neighbours above and below dimmed to 35% and clipped by a soft mask
- Layout: One line centred, or left-aligned phrase plus slot column; end card logo with a one-line tagline

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #0A1018, #F2F5F8, #2FD6A3.
Typography: Rounded geometric heavy sans; white #F2F5F8 for the fixed phrase, mint #2FD6A3 for the word that lands
Fonts to use: "Fredoka", "Nunito".

## 5. Signature motion
- Split: the word is cut into 3 to 5 horizontal slices that shoot apart sideways with motion blur (300 to 400 ms) and lock back into the next word.
- Slot: the column spins with accelerating then decelerating easing (600 to 900 ms), overshoots 4 to 6 px and settles; the landed word turns mint.
- Hold each landed word 700 to 1000 ms before the next spin.
- Optional scatter: letters fly out as loose glyphs and regroup into the logo (≤1 s).

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- Landed word sits exactly on the baseline.
- every swap word readable for at least 0.7 s.
- slices never leave gaps in the final word.
- mask hides neighbours cleanly.

## 8. Avoid
Swap words that differ wildly in length, spins with no hold, more than one accent colour, slicing the logo.

Adapted from nexu-io/openmotion, library skill openmotion-split-slot-type (Apache-2.0).
