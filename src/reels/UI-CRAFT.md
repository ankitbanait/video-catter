# Premium interface motion

These rules apply to every product, app and interface style. They are what makes an interface film look like a
product launch instead of a screen recording.

1. Design the rest pose of each beat first. Decide where every part ends: its size as a share of the frame, its
   corner radius, its light and shadow. Then animate toward that pose. The rest pose is the target; the motion is
   the path into it.
2. Build the interface as separate layers: shell, surface, icon, label, highlight, shadow and pointer. Content is
   clipped inside its control (`overflow: hidden` or a clip path). A panel grows by revealing more of itself, never by
   stretching its text.
3. Give materials real depth. Continuous rounded corners. A lighter 1 to 2 px lip on the top edge and a darker lower
   edge. An inner shadow inside recesses. A soft contact shadow under raised parts that tightens as they land. Glass
   is a backdrop blur, a tinted fill, a bright 1 px rim and one specular sweep that travels. On a dark stage, light
   the hero with one coloured pool behind it that falls off to near black at the edges. On a light stage, use
   off-white and shadows tinted with the accent colour.
4. Shoot it like a product with a long lens. Use a small perspective (CSS `perspective` 1600 to 2400 px, or a narrow
   Three.js field of view). Open a beat at a slight angle (10 to 25 degrees of yaw or pitch) and ease to almost
   square on the landing. Push in, arc or track. Never zoom a flat screenshot. Within a beat the camera eases through
   its targets without stopping.
5. Overlap the tracks. Write each beat as three to five tracks with their own start and end times that overlap: at
   the middle of a beat at least three things are moving. Repeat an action across a row with a stagger of 0.07 to
   0.13 s. A wave spreads with a delay that grows with distance from its source.
6. Spring only what would really spring: a released key, a landing card, a widget opening. Overshoot by 3 to 6 percent
   of scale or width, or by 4 to 6 degrees, rebound once and rest. Use `VideoScene.spring(k, overshoot)`. Straight
   edges and text never wobble.
7. The pointer is an actor. It arrives on a curved path and slows down before it stops. The hovered control answers as
   the tip arrives (it lifts 2 to 4 px, brightens or changes colour) and lets go when the tip leaves. A press squeezes
   the control to 93 to 97 percent over about 0.12 s; the release springs back past 100 percent. The result of the
   click starts on the release. The tip sits exactly on the control at the click. After the click it moves aside so the result reads. One
   pointer only, and it never covers the word being read.
8. Numbers roll. A changing number rolls digit by digit through a fixed-height mask, units first, with the decimal
   point and currency sign fixed. A number and its bar or ring come from one value so they always agree. A progress
   bar keeps its left end pinned.
9. Reveal through masks. Labels rise through a baseline mask, menus unfold from their top edge, a field widens from
   its caret, a card hinges up from its lower edge. Nothing pops into or out of existence: what leaves shrinks back
   into its source or slides behind a mask.
10. One light event per beat: a pulse along the seams or the rim, a glint across a glass lip, or a ripple out from the
    press. It travels, then fades.
11. Settle, then hold. Each beat ends with its rest pose readable for 0.3 to 0.6 s while the background keeps living.
    The last beat holds for 0.8 to 1.2 s with only a slow float or a drift of light.
12. Small labels, corner marks and interface text obey the safe area like everything else.
13. Restraint is the premium part. One accent colour, one type family in two weights, icons of one stroke weight,
    generous empty space. Type at rest is sharp: blur only while it is moving fast.
14. Fit the narration. One beat carries one sentence. The click, the landing or the number arriving falls on the
    stressed word.
15. Before you return the scene, picture each beat at four moments: its start, the click, the middle of the spring and
    the rest pose. Nothing is clipped by mistake, only one highlight is moving, and every label reads.
