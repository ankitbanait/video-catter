# 3. Motion

The storyboard is the film: the same page draws both, so get the storyboard right and the motion is a finish, not a rethink. The app applies these rules itself; plan with them.

- **Type.** Sentences build word by word: blur 12 to 0, rise 24 px, 60 ms between words, 0.34 s each. Hero words slam: blur 14 to 0, from 1.55x, 0.36 s. Labels, pills and stamps pop or slam.
- **Stillness.** Nothing idles. Paper grain sits over full-screen blocks only, never over the person.
- **The camera never stops.** Inside a run of full-screen blocks every block drifts in the same direction at a similar speed, so motion never stops at a cut. A block entered from the person gets a short 0.5 s push. Every block leaves still moving. The direction alternates between runs. Leave `camera` out to get this; give a move only when the story needs one (a slow push-in before a reveal, a pan to discover someone).
- **The first element arrives on the cut.** A plate never opens on empty paper.
- **Invisible cuts.** A full-screen block runs 5 frames past the cut in the footage.
- **Motion blur** on everything: four exposures a frame, half-open shutter.
- **Entrances:** `rise` for characters and props from below, `drop` with a small bounce for objects that land, `slide` and `swing` from the side for props and accessories, `pop` for stickers, `grow` for light and rays, `lift` for something picked up, `wipe` for a strip, `walk` for a figure crossing, `pulse` for an alarm.
- **Parallax:** `z` 0 is fixed to the frame, 0.3 almost still (text over a scene), 1 the middle plane, 1.2 to 1.6 the foreground.
- **Things attached to each other** (a sign on a car, shades on a face) share the same `at`, `an` and `z`, or one slides out of place.
- **Widths:** Poppins runs about 0.6 em a letter, Playfair italic about 0.5 em. Split lead and hero rather than cross the margins.
- A cut back to the person is clean: no text that was meant for the scene carries over.
