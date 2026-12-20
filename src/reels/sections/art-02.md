# Notebook margin doodles

Kind of video: Stickman and whiteboard.

## 1. One line
A school notebook page where bored, clever ballpoint doodles act out the story between the ruled lines.

## 2. Fits which content
Diary-style stories, study and productivity tips, top-5 lists, opinions, 'things nobody tells you' pieces.

## 3. Ground
Cream paper with pale blue ruled lines every 48 px and one red margin line on the left. Holes punched down the left edge, a faint coffee ring and a few pencil smudges. All drawn as SVG or DOM: lines are repeated rects, the ring is a stroked circle with uneven opacity. Doodles are slightly wobbly SVG paths (jitter each point 1 to 2 px).

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #FCFAF2, #9EC3E6, #E56B6F, #1F3A93, #2B2B2B.
Typography: Mostly dark blue ballpoint, with a red pen for corrections and a highlighter swipe for emphasis. Handwritten text sits on the ruled lines like real notes.
Fonts to use: "Kalam" for notes, "Shadows Into Light" for side comments, "Patrick Hand" for lists.

## 5. Signature motion
Ballpoint lines draw on at a quick 0.3 s each. Doodles boil: every 0.12 s (about 8 fps) each path redraws with fresh small jitter so the drawing feels alive. A stick figure walks along a ruled line as if it were the ground. Crossed-out words get a red scribble in 0.3 s, then the right word is written above. Page turns with a curl in 0.6 s between sections.

## 6. Beats
Hook: a doodle stick figure peeks out from the margin and pulls the title onto the page. Explaining beat: a numbered list written down the lines, each item with a tiny doodle beside it. Number beat: the number drawn large, boxed with a shaky rectangle and a starburst. Ending beat: the figure sits on the last line and a hand-drawn arrow points at the takeaway.

## 7. Rules
- All text sits on a ruled line; nothing floats between lines.
- Use blue ballpoint for 80 percent of marks; red only for corrections and the key point.
- Every drawn path has a slight wobble and boils at 6 to 10 fps.
- Stick figures stay small (under a fifth of the frame) like real margin doodles.
- Keep the red margin line visible; doodles may cross it for a joke.
- Highlighter swipes are translucent yellow, drawn left to right in 0.3 s.

## 8. Avoid
Clean vector icons, typed fonts that look digital, solid colour fills, and photographs taped to the page.

Written for Video Catter.
