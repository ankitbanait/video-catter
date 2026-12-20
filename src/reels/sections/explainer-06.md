# Code diff cinema

Kind of video: Tech explainer.

## 1. One line
A big, readable dark code editor shows a slow spot glowing red, the fix sweeps in as a diff, and a flame graph collapses while latency plummets.

## 2. Fits which content
Performance fixes, refactors, algorithm explainers, engineering case studies, developer tool demos.

## 3. Ground
A dark slate editor window in DOM, generous padding, line numbers in a gutter, a thin title bar with the file name. Panels on a slightly lighter slate with hairline borders. Flame graphs and test grids are drawn in canvas or SVG rectangles.

## 4. Colours and type
Palette to start from: #0F141B, #F2545B, #3FD07A, #5AA9F8, #C9A6FF.
Red for the hot spot and removed lines, green for added lines and passes, blue for types and calls, lilac for keywords.
Typography: a large mono for code, a heavy sans for the before and after numbers.
Fonts to use: "DM Mono" for code, "Inter" for metrics and headlines.

## 5. Signature motion
The hot spot: a red heat band pulses behind four lines at about 1 Hz. The diff: a blue scan line sweeps down over 1.2 s; removed lines compress and dim, added lines slide in from the right 0.1 s apart. The flame graph's wide red plateau shrinks to a sliver over 1.5 s. The latency counter drops with an ease-out over 1.5 s. A test grid lights green in a diagonal wave over 1 s.

## 6. Beats
Hook: the editor with the slow lines glowing and a spiking latency strip. Explaining: the diff sweep, one change explained per caption. Number: before and after latency side by side, then the speedup multiplier in large type. Ending: the full grid of passing tests and a short badge line.

## 7. Rules
- Seven or eight lines of code at most, set large enough to read on a phone.
- Colour tokens follow one mapping for the whole film.
- Every number shown before must appear after with its new value.
- No randomness in flame widths or jitter; drive all of it from time.
- Captions sit in a terminal-style bar at the bottom.
- Shutter cuts in blue and slate between sections.

## 8. Avoid
Tiny walls of code, screenshots of real editors, real company or repo names, fake precision without units.

Adapted from doorlessai/explainer-video (MIT).
