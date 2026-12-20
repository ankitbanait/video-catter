# Kinetic type on beats

Kind of video: Lyric video.

## 1. One line
The lyrics are the picture: bold words slam in on every beat over flat colour fields that flip on the downbeats.

## 2. Fits which content
Pop, hip hop, electronic and any song with clear words and a strong pulse.

## 3. Ground
Flat colour fields and a few hard geometric shapes (bars, circles, rules) drawn in DOM or SVG. No textures, no pictures. A hidden grid keeps word positions tidy. The field colour changes by phrase.

## 4. Colours and type
Palette to start from: #F2EDE4, #111111, #FF4B2B, #2B59FF, #FFD23F.
Typography: one condensed display face set huge and tight, one mono for small timing details.
Fonts to use: "Anton" for big words, "Archivo Black" for phrases, "Space Mono" for small labels.

## 5. Signature motion
Spread each lyric line's words across the beats in data.music that fall inside its time span, one word per beat (two per beat on fast lines). A word lands by scaling from 1.4 to 1 in 0.12 s, or sliding 40 px with a hard ease out. On each downbeat the background colour flips, the layout rotates 90 degrees or one key word fills the frame edge to edge. Between beats nothing moves except a slow 1 percent drift.

## 6. Beats
- Intro: an empty field, a single shape pulsing on every beat until the first word.
- Verse: the line builds as a small left-aligned sentence, word by word, held until the line ends.
- Chorus: one word at a time at full-frame size, changing on beats and eighth notes, hot colours, inverted fields on downbeats.
- Quiet bridge: one colour, lowercase words, slower fades in.
- Ending: the last word holds, then shrinks to a dot on the final downbeat.
- Master transition: the last word of a line scales up until the inside space of one letter fills the frame and becomes the next background.

## 7. Rules
1. Every word stays on screen at least 0.25 s.
2. No more than 4 words on screen in a chorus.
3. Contrast between word and field is always high.
4. Words land on beats, never between them.
5. On vertical films, sentences sit in the middle to lower third.
6. Two colours per screen plus black or cream.

## 8. Avoid
Words drifting without a beat, gradients, glow, drop shadows, small text over busy shapes.

Written for Video Catter.
