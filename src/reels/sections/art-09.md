# Roman floor mosaic

Kind of video: Art movements.

## 1. One line
A floor mosaic of cut stones whose colours shift and flow while the tiles themselves never move.

## 2. Fits which content
Cities and empires, food and banquets, markets and trade, maps, emblems and portraits.

## 3. Ground
Build the tile layout once at start. Draw a flat base picture, find its edges, then place tiles in rows that follow the outlines (rows run parallel to edges, a few rings deep) and fill the rest with staggered brick rows. Each tile is a slightly rotated square, a little larger than half the spacing, so neighbours cut each other and leave uneven grout lines 1.5 to 2.5 px wide in warm grey. Each tile gets a fixed small colour jitter and a bevel light from the upper left. Every frame: redraw the flat base, sample the colour at each moving tile's centre, and paint that tile.

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #E4DDCD, #A8322A, #D0A23C, #4E5796, #46322A.
Typography: Cream background stones, brick red, gold, slate blue and dark brown outlines. Every subject has a pale halo of stones around it. Lettering is made of tiles too.
Fonts to use: "Cormorant Garamond" for titles and "Alfa Slab One" for numbers, both rendered into the tile grid; "DM Sans" for captions.

## 5. Signature motion
Motion is colour moving through fixed stones: a wave border flows clockwise around the frame, smoke rises through tiles, a figure's arm moves and the tiles it passes change colour. Entrances flip tiles outward from one point over 0.6 s like a spreading ripple. Nothing slides as a whole.

## 6. Beats
Hook: tiles flip from the centre outward to reveal the scene. Explaining beat: one panel at a time lights up as named, its border flowing. Number beat: large digits built from tiles, filling in row by row. Ending beat: the full floor, the border wave completing one lap.

## 7. Rules
- Tiles never move; only their colours change.
- Smaller tiles on faces and text, larger on background.
- Outlines are two or three rows of dark tiles; every subject sits inside a pale halo.
- Keep grout visible but thin; tiles should feel dense.
- Build the layout once; per-frame work is colour sampling only.
- Text must be large enough to read through the tiles (60 px plus).

## 8. Avoid
Smooth gradients, tiny text, tiles that slide or wobble, and glossy modern lighting.

Adapted from alchaincyf/huashu-art-motion (MIT).
