# Packet trace split

Kind of video: Tech explainer.

## 1. One line
One request leaves the centre and the camera follows it two ways: into a crowded hosted gate on the left and onto a shielded local chip on the right.

## 2. Fits which content
Cloud versus local, hosted versus self-run, privacy and data flow explainers, cost and latency comparisons.

## 3. Ground
Warm off-white paper with a thin technical-drawing feel, on canvas. A single bus line runs across the frame joining a server rack on the left and a chip on the right, drawn as clean line art with flat fills. Packets are small rounded pills that move along the bus.

## 4. Colours and type
Palette to start from: #F2EFE9, #DDD7CC, #18181B, #059669, #DC2626.
Oxidised red for queues, copies and meters on the hosted side; mint green for the local path.
Typography: a mono for readouts, a grotesk for titles.
Fonts to use: "DM Mono" for readouts, "Space Grotesk" for titles.

## 5. Signature motion
Packets travel the bus at a steady speed so the eye can follow one across cuts. The hosted queue fills slot by slot, then shows a retry timer. A ghost copy of a packet peels off upward over 0.8 s. A serrated receipt pulls out of a meter, line by line. The chip's shield closes like an iris over 0.6 s.

## 6. Beats
Hook: both destinations in view, "one request" in the middle. Explaining: push into one side, one problem per beat (wait, copy, meter). Number: a three-part readout at the end, such as queue time, privacy share, cost per use. Ending: wide view again with the packet resting inside the shielded chip.

## 7. Rules
- Hosted always on the left, local always on the right.
- Follow the same packet across every cut.
- Each readout is two short words or a number with unit.
- State what the numbers leave out (hardware, power).
- Keep the lower caption lane clear.

## 8. Avoid
Real provider logos, cloud clip-art, dark hacker themes, unsourced figures shown as fact.

Adapted from doorlessai/explainer-video (MIT).
