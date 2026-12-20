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

## Write descriptions that can be checked
At least 8 words per frame description; no vague words ("atmospheric", "stunning", "dynamic"); no two identical
descriptions.

Sources: eternityspring/reelbench-skills (Apache-2.0), zhenbai123/GPT-code-video-skills (MIT, method adapted from
JuneYaooo/rea-video, Apache-2.0), codepawl/creator-generalist (MIT), leodavincs/kalem (MIT).
