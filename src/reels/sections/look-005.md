# Magnet Particles

Kind of video: Opener.

## 1. One line
Make a minimal brand reveal where a loose cloud of dots is pulled into a line of text, scattered into an orbit, then pulled again into the logo. Use for product intros, collaboration and planning tools, and launches whose message is bringing things together.

## 2. Fits which content
logo intros and tools whose message is bringing scattered parts together.

## 3. Ground
- Background: Flat warm paper #F4F1EA; no gradient (it bands and costs file size)
- Particles: 800 to 1,500 square dots, 3 to 4 px, charcoal #1E2A2F at 90%; the logo mark's dots switch to teal #0F9C8C
- Accent: Teal only on the logo mark and one phrase of the tagline
- Caption: Optional small uppercase label top-left, letter spacing 0.18 em, grey

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #F4F1EA, #1E2A2F, #0F9C8C.
Typography: Text targets drawn from a bold grotesk at 170 to 200 px so the dot shapes stay legible; supporting line in a clean sans at 32 to 36 px
Fonts to use: "Anton", "Inter".

## 5. Signature motion
- Open on the dot cloud already filling the frame, sliding slowly as one body (about 30 px/s).
- Pull into the first line with expo-in-out over 0.9 s per dot, start times spread by 0.3 s so the word assembles from many directions; hold 1 to 1.5 s perfectly still.
- Release into an elliptical orbit (800 ms power3-out), rotate slowly, then pull into the logo with a slight sideways curve (1 s).
- Teal fades into the logo dots after they land; tagline fades up 600 ms later and holds 1.5 s.

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- Both particle texts read clearly when settled.
- holds are still.
- the logo matches the supplied mark.
- the exported file stays small enough for its destination (check bitrate on the dot-motion segments).

## 8. Avoid
Thin or script fonts as targets, jittering dots during holds, more than one line of particle text, thousands of tiny dots (they turn to noise and bloat the file), colour on every dot.

Adapted from nexu-io/openmotion, library skill openmotion-magnet-particles (Apache-2.0).
