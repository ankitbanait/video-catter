# Paper collage

A paper-collage explainer: every shot is a new sheet of paper sliding over the last, with one big paper shape,
one main picture (a cutout with a sticker edge, or a taped photo), up to three smaller pictures, a word cut
out of magazines letter by letter that lands on the spoken word, a short supporting line, newspaper scraps,
a pencil grid, marker doodles and paper sounds. Everything moves in 12 fps stop motion.

Two looks:
- **Engraving reel** (`engraving`): colour pictures with a white sticker edge on crumpled paper. Old
  engravings, woodcuts, botanical plates and museum objects suit it best.
- **Documentary** (`documentary`): black and white cutouts with a cream and red border, taped photos, big
  paper titles and yellow tags. Archive photos suit it best.

## The plan

Write the plan with `save_plan`. Video Catter lays out and animates every shot itself; you only choose what
each shot says and shows.

```json
{
  "title": "Why sunsets are orange",
  "look": "engraving",
  "shots": [
    { "line": "Sunlight looks white, but it is every colour mixed together.", "word": "WHITE",
      "headline": "Every colour at once", "images": [{ "image_id": "img-1", "role": "hero" }] },
    { "line": "At noon, the short blue waves bounce around the sky.", "word": "BLUE SKY" }
  ]
}
```

Per shot:
- `line` (required): what the narrator says in this shot, word for word. One idea, one or two sentences.
  All lines together are the script. Without narration, it is the caption text.
- `word` (required): 1 or 2 words, at most 14 letters, taken from the line. It is on screen within half a
  second of the cut and is hit again (a small punch and a pop) when it is spoken.
- `headline` (optional): at most 40 characters, a fact or number that supports the word.
- `images` (optional): pictures added with `add_generated_image`, by `image_id`. `role` is `hero` (the
  big one, at most one per shot) or `prop`. `kind` is `cutout` (a subject on a transparent or plain
  background) or `photo` (shown whole, as a taped print). At most 4 per shot.
- `layout` (optional): how the frame is built. Vary it: never the same layout three frames in a row.
  - `collage`: one big paper shape with the main picture on it, the word and the supporting line. The default.
  - `title`: the word alone, very large. For the hook and the last line.
  - `stat`: a big number on a card. Needs `stat` (at most 10 characters, such as "1 Cr+", "72%", "3x"); the
    `headline` becomes the label under it. Only for a number that is in the script.
  - `list`: 2 to 4 paper tags that land one by one. Needs `items` (each at most 34 characters, taken from the line).
  - `chart`: paper bars that climb. `values` (2 to 6 numbers) are optional; without them the bars simply rise.
    For growth, returns, comparisons over time.
  - `versus`: two sides. Needs `items` (two short names) and optionally `icons` (two picture names).
- `icon` (optional): a built-in paper-cut picture, used when the frame has no picture of its own. One of:
  plane, suitcase, coins, chart, magnifier, folder, people, phone, bank, globe, rocket, clock, heart, star, bulb,
  house, bag, target, wallet, car, book, camera, trophy, shield, leaf, gear, cloud, sun, key, lock, flag, mic, chat,
  pie, note, calendar, mail, cart, cap, bed, ticket, arrow, check, eye, hand. Give every frame a picture or an
  icon that shows what the line is about: a frame with only words is the exception.
- `paper` and `accent` (optional, `#rrggbb`): the sheet and shape colours. Change the paper colour from shot
  to shot so the film has a colour arc (grey, blue, warm, orange). Accents are red, blue or yellow paper.
- `seconds` (optional): how long the shot lasts when there is no narration. With narration, the voice
  sets the timing.

## Motion rules

Video Catter animates every frame by these rules; plan with them in mind.

- A frame is never empty. The sheet slides in over 0.45 s, the main picture lands 0.1 to 0.2 s after the cut,
  and the word, number card or first list tag is on screen no later than 0.55 s after the cut.
- The voice gives the accents, not the entrances: when the word is spoken later in the line, the word that is
  already there is punched (scale 1 to 1.12 and back) with a pop, instead of appearing late.
- Order inside a frame: paper shape, main picture, word, supporting line, underline strokes, small pictures
  and stickers. One thing lands at a time, 0.1 to 0.45 s apart, each with its own paper sound.
- Nothing sits still for long: every sheet drifts in slowly (scale 1 to 1.05), and on a frame longer than
  3.6 s the main picture rocks once at about 60% of the frame.
- List tags and chart bars follow the voice where they can, but the first one never waits.
- Keep a line to one idea of 3 to 5 seconds. A frame longer than 6 seconds needs more to look at: use `list`,
  `chart` or `versus`, add a supporting line, or split the line into two frames.

Plan 1 shot per 3 to 5 seconds of film: 20 s is 5 shots, 40 s about 9, 60 s about 13.

## Facts and pictures

- Every number, name and date must come from a source you read. Never invent a statistic or a quote.
- Use pictures you have the right to use: public domain, CC0, CC BY or CC BY-SA (from Wikimedia Commons,
  museums with open access), pictures you generated, or the person's own. Pass the credit line with
  `add_generated_image` (`credit`); Video Catter lists credits with the film.
- Real people: use them respectfully and never put words in their mouths.
- Cutouts: a subject on a plain or transparent background works best. Video Catter removes a plain
  background itself (and on a Mac can lift the subject out of a photo with `cutout: "lift"`).

## Steps

1. `get_style_job` to read the person's answers (topic, script, length, shape, look, narration).
2. Write the plan, add pictures with `add_generated_image`, then `save_plan`.
3. Wait: the person approves the plan in Video Catter. `get_style_job` shows `plan_approved`.
4. `render_film`, then `publish_version` with a one-line summary. The person reviews it in Video Catter.
5. `get_review_notes`: each note has a time, a shot, text and maybe a drawing. Change the shots with
   `set_shot`, answer each note with `reply_to_note`, then `publish_version` again. Only changed shots are
   rendered again.
