# Glass terminal launch

Kind of video: Product story.

## 1. One line
A frosted glass terminal tilts in over a drifting aurora, types one command, runs glowing progress bars and opens a preview of the result.

## 2. Fits which content
Command-line tools, developer tool launches, open-source releases, install-and-run walkthroughs.

## 3. Ground
A soft aurora of indigo, cyan and magenta blobs drifting slowly on canvas over a near-black indigo base. The terminal is a large DOM window with a translucent dark fill, background blur, rounded corners and a thin cyan border. A second window for the preview shows a simple SVG scene of the output.

## 4. Colours and type
Palette to start from: #0B1021, #22D3EE, #A855F7, #4ADE80, #FACC15.
Cyan for borders and the command, violet for flags, green for progress and success, yellow for the prompt sign and timings.
Typography: a large mono inside the terminal, a bold sans for the headline above it.
Fonts to use: "Space Mono" for the terminal, "Space Grotesk" for headlines.

## 5. Signature motion
The terminal tilts in with a perspective spring over 0.9 s. The command types at about 25 characters per second with a blinking caret. Block progress bars fill to 100 percent in 1 to 1.5 s, staggered, each ending with a green tick. The window then slides to one side (0.8 s) as the preview window pops in with a spring. Small sparklines update every frame.

## 6. Beats
Hook: the terminal arrives with a block-letter banner of the tool name. Explaining: the command types out, then each stage of the run gets its own bar and label. Number: timings or speedup figures in yellow beside the bars. Ending: one install command in a large card with two or three short badges.

## 7. Rules
- One command per beat, large enough to read.
- Progress bars always finish; never leave one hanging.
- Keep the aurora slow and behind the glass; text contrast first.
- Show the output, not just the process.
- Captions in a terminal-style bar at the bottom, clear of the window.

## 8. Avoid
Real operating-system window chrome, real app names, star counts presented as fact, fast flashing backgrounds.

Adapted from doorlessai/explainer-video (MIT).
