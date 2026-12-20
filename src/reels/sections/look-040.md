# One Bit Dither

Kind of video: Product demo.

## 1. One line
Make a two-colour product promo where pixel-grid dither patterns assemble into shapes, product UI and headline cards. Use for developer tools, infrastructure and SaaS launches that want a crisp technical feel.

## 2. Fits which content
software launches, API and infrastructure products, changelog teasers and feature promos with 3 to 5 short claims.

## 3. Ground
- Texture: Ordered 4×4 dither on a canvas, 6 to 10 px cells; 40 to 80 px checker blocks for transitions
- Layout: Full-frame dither field, one headline card, product UI shown as a dithered thumbnail inside a hard-edged frame

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #0F1830, #F5F1E8, #FF4F6D.
Palette notes: Exactly two inks: deep navy #0F1830 and warm paper #F5F1E8. One small accent (#FF4F6D) only on the logo mark
Typography: One grotesk sans, 600 weight, tight leading (1.0), set on solid navy or paper cards so it never sits on noise
Fonts to use: "Space Grotesk", "DM Sans".

## 5. Signature motion
- Fields resolve from sparse dots to full pattern by raising the dither threshold over 600 to 900 ms; never blur.
- Shapes (rings, waves, a product screenshot) form from noise in 1 to 1.5 s, then hold still for at least 1 s.
- Scene changes use a checkerboard wipe: blocks flip in a diagonal stagger of 20 to 30 ms per block, about 500 ms in total.
- Headline cards pop in with a 2-frame offset glitch, then stay perfectly still while read.

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- Every headline reads on a solid card.
- no frame is pure noise for more than 1 s.
- the screenshot is still recognisable after dithering.
- end card shows name and URL for at least 1.5 s.

## 8. Avoid
More than two inks in the dither, text placed over moving noise, smooth gradients, dithering the logo itself, claims the site does not make.

Adapted from nexu-io/openmotion, library skill openmotion-one-bit-dither (Apache-2.0).
