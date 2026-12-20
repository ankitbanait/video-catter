# Liquid metal wavefield

Kind of video: Tech explainer.

## 1. One line
The whole frame is a slowly rippling iridescent metal surface that settles from turbulence into clean interference waves under quiet glass cards.

## 2. Fits which content
Research announcements, AI model releases, physics and signal topics, premium deep-tech launches.

## 3. Ground
A full-frame fragment shader on a Three.js plane: layered noise warps a height field, normals give metallic shading with cyan, violet and magenta thin-film colour at the slopes and pearl highlights at the crests. Later the field morphs into two-source wave interference, then into a calm horizontal swell. Text sits on translucent dark glass cards in DOM.

## 4. Colours and type
Palette to start from: #050816, #00F5D4, #7B2CBF, #FF007F, #F8FAFC.
Abyss blue for troughs, cyan for crests and positive bars, violet and magenta for the sheen.
Typography: a crisp geometric sans, very bold and tight for the title; a mono for metrics; captions light and small.
Fonts to use: "Sora" for titles, "DM Mono" for metrics.

## 5. Signature motion
The field breathes slowly; nothing jerks. A morph value moves from turbulence to interference over 4 to 5 s. Two emitter rings drawn on top pulse in lockstep with the shader's wave sources. Benchmark cards rise 20 px and fade in over 0.6 s, 0.2 s apart, their bars filling over 1 s. Section cuts are a soft pale cyan flash.

## 6. Beats
Hook: dark surface wakes into silk ripples and the title resolves in the centre. Explaining: the two wave sources appear, each labelled with one idea. Number: three glass cards with figures and filling bars over a standing-wave pattern. Ending: the field calms into a wide mirror swell under the closing title.

## 7. Rules
- Lots of negative space; at most three cards on screen.
- Cards are translucent so the surface shows through.
- Shader noise is driven by time only, and uses WebGL 1 safe functions.
- Emitter rings must sit exactly over the shader's sources.
- Captions small and light over a soft dark gradient at the bottom.

## 8. Avoid
Busy dashboards, opaque panels over the shader, harsh flashes, real benchmark names presented as real scores.

Adapted from doorlessai/explainer-video (MIT).
