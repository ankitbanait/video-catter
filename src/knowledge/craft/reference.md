# Making a film like a reference video

## Measure first
- Find the cuts by measurement (a scene threshold of about 0.30, shots longer than 8 s split for reading), then take
  three frames per shot (start, middle, end). The AI only labels what the frames show.
- Label each shot with shot size, kind (live action, screen capture, 2D animation, 3D, still with motion, code-drawn),
  camera move and role (hook, setup, build, beat, turn, payoff, breath, close). A camera move you claim must match the
  measured motion.
- Separate what is laid on top (captions, stickers, labels) from the picture underneath.

## Write a recipe, not a copy
- 6 to 10 rules that would survive a change of topic (pacing, the hook device, the transition idea, the text system,
  the sound pattern).
- The beats with their timing, the sound cues, and what you are not reproducing.
- Assets the person must supply (their footage, logo, product) are listed apart from what can be made.
- Describe looks by their qualities, never by naming the channel, brand or people in the reference.
- Prove the recipe by building a rough grey version and checking its timing against the reference.

## Before planning: read the person's own material
Look first at what the person already has: their Brand Kit (name, colours, fonts, logo, tone, approved facts), the
project's notes, their footage and pictures. Whether the reference's brand stays or becomes theirs is decided from their
words and that material. Ask at most once, in one batch, and only for what only they can supply (claims, numbers,
prices, logos, pictures) or an ambiguity that would change the whole film.

## The recipe, in these sections
| Section | Write down |
|---|---|
| Keep | the decisions that must survive a new subject: hook device, reveal order, camera path, holds, transition idea, sound pattern |
| Replace | every slot that changes, with its capacity (for example: title at most 18 characters, three items) |
| Timing | shot boundaries and holds in seconds, measured from the reference |
| Materials and sound | what the person must supply, what can be drawn or generated, what is never invented |
| Review | the moments to compare with the reference at the same timestamps, and what was deliberately changed |
Mark what was observed, what was inferred and what was deliberately changed.

## Rebuild, then change
- New content keeps the reference's craft, not only its palette: the same visual density (a full screen stays full),
  the same camera character (a tilted orbit stays tilted), the same type scale and kind of typeface.
- Longer copy: split or redesign the beat instead of shrinking the text until it cannot be read; when the length
  changes, retime what depends on it.
- When the reference has sound, the new film has sound: music on the same beats, effects on the same events. A
  voiceover that names the reference's brand is replaced with the person's lines.
- Parts the request does not cover keep the reference's choice. Never invent a fact, price or claim to fill a slot.
- Check by comparing the reference and the new film at up to four matching moments (the hook, a reveal, the busiest
  shot, the end) before saying it is done.

## Write descriptions that can be checked
At least 8 words per frame description; no vague words ("atmospheric", "stunning", "dynamic"); no two identical
descriptions.

Sources: nexu-io/openmotion (Apache-2.0: Motion.md sections, recreate rules, Brand Kit), eternityspring/reelbench-skills (Apache-2.0), zhenbai123/GPT-code-video-skills (MIT, method adapted from
JuneYaooo/rea-video, Apache-2.0), codepawl/creator-generalist (MIT), leodavincs/kalem (MIT).
