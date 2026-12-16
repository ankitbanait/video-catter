# 1. The content cut

Raw talking-head footage becomes a clean vertical cut: the best take of every beat in script order, pauses and blunders removed, the person face-tracked and centred. No colour, music, captions or graphics at this stage.

Video Catter does the measuring, the framing and the cutting. You choose the takes.

## Choosing takes
- Follow the script beat by beat when there is one. Paraphrases are fine. Say so when a number or a name changed, or an idea is repeated.
- Use the **last clean, complete take** of each line: the whole line in one delivery. For the payoff line, search everything that was said; a fuller take may come much later.
- Drop false starts ("sorry", restarts), spoken slates ("and action", "thank you"), giggles, look-downs at the script, and any fragment of another take at a join.
- Lines start on their first real word. From a question to its answer there is no air.
- Never clip a first or last word. Check every in and out point against the word times. Never clip a key word (a year, a name, the punch).
- If one word lasts more than 1 second, a restart is hiding in it: do not start or end there.
- When no better take exists, keep the fault short and say so.

## What the app does with your choice
- Pauses: loudness every 10 ms; speech is anything above the 90th percentile minus 30 dB; gaps under 0.40 s stay, runs under 0.12 s go; 0.10 s is kept before and 0.14 s after each run; every edge is on a frame.
- Framing takes turns at every cut, wide 1.15x then close 1.32x, so the jump cuts look meant. Never tighter: 1.55x and 1.75x were rejected.
- The person is always centred with as little camera movement as possible. The crop follows the face, smoothed; if following would pan more than 8% of the frame, the shot is held still at the middle position.
- The mouth sits on the vertical centre line, eyes just above. The height is fixed through each shot so the head does not bob.
- 25 frames a second, 1080 x 1920. Voice: high-pass at 70 Hz, -14 LUFS, true peak at most -1.5 dBTP, 15-20 ms fades at every join. Speed stays normal.
