# 5. The storyboard format (save_plan)

`{ title, images: [...], blocks: [...] }`. The canvas is 1080 x 1920. **Every time is in seconds on the cut** (absolute, not from the block's start): use the start time of the spoken word.

**images**: `{ id, kind, name, prompt, like? }`
- `id`: short, lowercase with dashes ("uncle-front"). `kind`: `cast`, `prop` (both cut out of their white background), `set` (an empty place: what stands in it comes as `cast` and `prop` pictures in `els`), `archive` (a black-and-white photo).
- `prompt`: complete, following the patterns above. `like`: the id of the picture this character must look the same as.
- The app cuts `cast` and `prop` out to the picture's own outline, so its height follows its shape: a standing person is about 2 to 2.5 times as high as wide, a car from the side about half as high as wide.
- Fewer, better pictures: one set for a place, reused with other characters and framings, and cut-outs that come back as callbacks. Drawn graphics below cost nothing; prefer them for numbers and mechanisms.

**blocks** (in order, from 0 to the end, each starting where the one before ends):
`{ id, t0, route, name, line, see, text, sound, bg?, picture?, blur?, camera?, fx?, els: [...], sfx?: [...] }`
- `route`: `host`, `scene`, `plate` or `archival`. `line`: the words spoken. `t0`: the start of its first word, or the cut in the footage just before it; the app settles the exact frame. `see`: what we see, in one sentence. `text`: lead-in then hero. `sound`: in words.
- `bg` for plates: `white`, `blush`, `forest`, `floor_green`, `floor_pink`, `floor_dark` (floors have a horizon for things to stand on). `picture`: the id of a `set` or `archive` picture that fills the frame; `blur` 3 to 6 when a hero stands in front of it.
- `camera`: leave out, or `{ move: push | pull | tilt_up | tilt_down | pan_left | pan_right | hold, amount: 0.5 to 1.5 }`.
- `fx`: `vhs` for a tape look (archival gets the film look by itself).

**els**, back to front. Shared fields: `kind, at, x, y, z?, r?, an?, until?`. `x, y` is the centre. `at` is the second it arrives. `hand: true` means the person put it there themselves: when you send the block again keep that element with its `hand`, place and size unless they ask.
- `{ kind: "text", type, text, x, y, at, size?, an? }`
  - On full-screen blocks: `lead`, `hero`, `hero-green`, `accent`, `accent-green`, `accent-rose`, `number`, `number-green`, `number-red`; on dark pictures `lead-white`, `hero-white`, `accent-white`; `caption`.
  - On the person: `host-lead` (size 58 to 62, y about 282), `host-hero`, `host-accent`, `host-shout` (size 92 to 150, y about 380 to 400), `neon` and `retro` as a pair. Always above the hair: the cut gives the hair line of every shot. The words need about 170 px between y 240 and the hair for two lines, 80 for one. With less room use one short line, or put the line on a full-screen block and leave the person clean; never put it on the face or chest.
  - Anywhere: `label`, `label-green`, `stamp`, `quote`.
  - `an`: `words` (default, word by word), `slam` for the hero word.
  - Typical plate: lead at y 300, hero or accent at y 430 to 600, the picture below 700. On a white plate the text can sit in the middle.
- `{ kind: "count", from, to, prefix?, suffix?, seconds?, type: number..., x, y, at }` a number that counts up on its word (0.3 to 0.6 s).
- `{ kind: "image", image, x, y, w, at, an, z, edge?: 0|1|2, shadow?, blur?, flip?, circle?, shake? }` a picture. `w` in pixels. A standing hero is `w` 800 to 1200 with the feet or the crop at the bottom of the frame, `an: "rise"`.
- `{ kind: "graphic", graphic, with: {...}, x, y, w, at, an }` one of the drawn graphics below.
- `{ kind: "svg", svg: "<svg viewBox=...>...</svg>", x, y, w, at, an }` your own drawing when nothing fits: flat collage shapes in the palette. `edge: 1` puts the white sticker edge round it (props, things beside the person); big icons on a plate go without. A child with `data-at` (seconds on the cut), `data-du` and `data-an` (`pop`, `draw`, `fade`, `tw`, `follow` with `data-path`) animates by itself. Only shapes, text and gradients; no images, styles or scripts.
- Any element can have `move: [{ at, x?, y?, s?, r?, ease }]` to travel: places are absolute on the canvas, it starts from the element's own x, y, and each key is where it has arrived by `at`. `s` is the scale (1 is its own size). `ease`: `lin`, `io` (default), `in`, `out`, `back`. `shake: { at, d, amp }`: `d` in seconds, `amp` in pixels (6 to 14).
- `an` for pictures, graphics and drawings: `pop`, `rise`, `drop`, `slide`, `swing`, `slam`, `grow`, `fade`, `none`.

**sfx**: `{ at, find, db?, seconds?, ends_here? }`. `find` is 1 to 4 plain words to look up in the sound library ("sparkle", "car horn", "cash register"). `db` -12 to -20.

When you change a storyboard that exists, send `changed_only: true` with only the blocks you change, each in full with its id (`remove: true` to take one out). Answer comments in `replies`: `{ note_id, reply }`, one sentence each.

A word the transcript clearly heard wrong is written correctly on screen, or left off.

## The drawn graphics
