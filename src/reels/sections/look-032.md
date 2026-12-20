# Corner Frames

Kind of video: Product demo.

## 1. One line
Make a clean tech promo where four corner brackets glide from target to target: headline, product card, key number, logo. Use for developer tools, analytics and other technical SaaS.

## 2. Fits which content
technical promos that point at one thing at a time: a dashboard, a metric, the logo.

## 3. Ground
- Background: Deep navy #0A1220 with a faint 40 px grid at 6% opacity
- Brackets: Four L-shaped corners, 46 px arms, 4 px stroke, cyan #5BE0E6; a small mono label (TARGET 01, metric name) rides above the top-left corner
- Accent: One signal colour, lime #B8F25C, used only for live states and the key change
- Product: Dark UI card #101C2E with a 1 px border, chart line in the bracket colour

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #0A1220, #5BE0E6, #B8F25C, #101C2E.
Typography: Grotesk sans for headlines (700, 90 to 110 px); mono for labels and small data, tracked +12%
Fonts to use: "Space Mono", "Inter".

## 5. Signature motion
- Brackets start at the screen corners and slide in to frame the first headline (700 ms, expo in-out), each corner 30 ms after the last.
- Every new beat moves the same four brackets to the next target instead of cutting; the label text swaps halfway through the move.
- Zoom the product card 1.2× toward the key metric while the brackets tighten around it; count the number to its value over ~1 s.
- A soft scan line crosses the frame every few seconds; on the end card the corners flash the accent colour twice.

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- Brackets enclose each target with even padding.
- no text sits under a corner.
- the key number is legible for at least one second.

## 8. Avoid
Framing more than one thing at once, metrics without a source, brackets drifting off the target, glow effects everywhere, more than one accent colour.

Adapted from nexu-io/openmotion, library skill openmotion-corner-frames (Apache-2.0).
