# Isometric Card Flight

Kind of video: Product demo.

## 1. One line
Fly real product screenshots as tilted isometric cards through a shallow 3D space, with bold copy on bright colour cards, settling flat on the key screen. Use for software and app promos with rich UI.

## 2. Fits which content
SaaS and app launches where the product UI is the proof: dashboards, calendars, booking flows, editors.

## 3. Ground
- Background: Soft sage #C9DCD2 or the brand's lightest tint
- Cards: Rounded 24 px cards in 3 to 4 saturated colours, e.g. coral #F07A4C, cobalt #2F5BEA, sun #F4C542, pink #EC5C8E; screenshots on white cards with soft shadow
- Layout: Cards tilted about rotateX 55°, rotateZ -40° in flight; one card at a time owns the frame

## 4. Colours and type
Palette to start from (vary it to suit the topic, keep the contrast): #C9DCD2, #F07A4C, #2F5BEA, #F4C542, #EC5C8E.
Typography: Large lowercase grotesque, 2 to 3 short lines per card, tight leading
Fonts to use: "Space Grotesk", "DM Sans".

## 5. Signature motion
- Cards enter from below the frame on an isometric path (700 to 900 ms, ease-out) with a 120 ms stagger.
- The hero card rotates from tilted to flat and scales up to fill 70 to 80% of the frame in 600 ms; hold 1 to 1.5 s.
- Screens stack and fan in depth: each layer 30 to 60 px apart on z, sliding at slightly different speeds.
- Transitions are card swaps: the current card flies out along the same diagonal as the next one arrives.
- End on a flat logo card with tagline, still for 1.5 s.

## 6. Beats
The first beat shows the signature move at once. Each middle beat carries one idea from the narration with its own moment of this motion. The last beat holds the pay-off for at least one second.

## 7. Rules
- Hero screenshot is flat and legible for at least 1 s.
- card colours repeat consistently.
- no card corner cropped during its hold.
- copy readable at 1×.

## 8. Avoid
Fake metrics inside screenshots, steep angles that make UI unreadable on the hero card, more than four card colours, spinning cards.

Adapted from nexu-io/openmotion, library skill openmotion-isometric-card-flight (Apache-2.0).
