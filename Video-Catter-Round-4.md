# Video Catter · Round 4: full test, timeline review and plan

Tested 5 Dec 2026 on Video Catter 0.15.0 (the GitHub release DMG, byte-identical to Downloads), MacBook with Apple M5, macOS 26.6.

## How this was tested

- **Install:** fresh install from the DMG with the "downloaded from the internet" flag, and this app's macOS permissions reset first, so the first launch and recorder were a true first run.
- **Real editing:** I drove the real app the way an editor would, with mouse clicks, drags, the Space/S/Backspace/⌘Z keys, right-click menus and every editor tab. The test media was:
  - a 17 s talking clip with real speech
  - 4K60 b-roll with no audio
  - an iPhone HEVC `.mov`
  - a 9:16 clip
  - a photo
  - a 10-minute 480 MB file
  - music, a PDF and a quiet voice MP3
- **Measurements:** I timed smoothness inside the app (frames per second, freezes, preview-vs-timeline sync) rather than judging by eye.
- **Export check:** I exported a 42 s project and checked the file itself: streams, frames at key moments, and audio sync after a cut (cross-correlated against the source).
- **File tools:** I ran every video, image, audio and PDF tool through the app's own tool engine.
- **Code audit:** a separate read of the timeline code. Every audit claim below says whether I **reproduced it in the app**, confirmed it only **in code**, or found it **not reproduced**.

Two things I first logged and then **threw out on recheck**, so they don't waste your time:
- **"Preview freezes on the last frame":** this was caused by my own probe calling an internal function wrongly.
- **"Zoom can't reach frame level":** wrong. Max zoom gives 240 to 320 px per second (8 to 10 px per frame), which is enough.

Severity: **P0** blocks or breaks a first-time user · **P1** wrong result or clearly broken feel · **P2** friction · **P3** polish.

---

## 1. Install and first run (the first impression)

| # | Sev | What happens | Evidence |
|---|---|---|---|
| I-1 | P0 | **macOS blocks the first launch.** The app is signed ad hoc (no Apple Developer ID), so Gatekeeper rejects it: "Video Catter Not Opened" → System Settings → Open Anyway → password. Most beginners stop here and assume malware. | `spctl` says *rejected*; Privacy & Security shows "Video Catter was blocked". |
| I-2 | P0 | **Screen recording permission is a dead end.** On first Record, the recorder says "turn on Video Catter in Screen & System Audio Recording, then quit and reopen". But **Video Catter is not in that list**, so the user can't find it unless they know to press "+" and add it by hand. The only buttons are "Open System Settings" and "Check again", and "Check again" can never succeed without a restart. There is **no Quit & Reopen button**. This is exactly what you hit. | `10-recorder-permission.jpg`, `11-not-in-screen-recording-list.jpg` |
| I-3 | P1 | **Permissions will likely reset on every update.** With ad hoc signing, each new build has a new code identity, so macOS stops trusting the old Screen Recording/Microphone grant. The old entry can stay switched on yet not work. | Follows from I-1. Re-test once signed. |
| I-4 | P2 | **The DMG window gives no guidance.** It has no background, arrow or "drag here" text, and the app icon sits to the *right* of Applications (the Mac convention is app left, arrow, Applications right). | `12-dmg-window.jpg` |
| I-5 | P2 | **The recorder contradicts itself.** The Record page says "System audio is not recorded", but the recorder has a "Mac sound (system audio)" tick box, and the macOS permission text says it records Mac sound. | Record page vs recorder window |
| I-6 | P3 | **Raw recorder copy.** It shows "Capture sources could not be loaded." (a raw error), the window title is "Record something clear", and the recorder window cuts off its last option. | `10-recorder-permission.jpg` |
| I-7 | P2 (security) | **Release build accepts debugging switches.** It accepts `--remote-debugging-port` and `--inspect`, so anyone can run code inside the app, with its screen and microphone access. Turn these off with Electron fuses in release builds. | Reproduced (that's how I measured the timeline) |

**Fix for I-2 (your request):** on first Record, ask macOS properly, so the app gets added to the list. Then show a dedicated dialog: *"Allow screen recording. 1) Click Open System Settings, 2) switch on Video Catter, 3) click Quit & Reopen."* The **Quit & Reopen** button should restart the app itself (`app.relaunch(); app.exit()`). The app should also re-check permission when its window regains focus, and if the grant has landed but needs a restart, show only the Quit & Reopen step.

**Fix for I-1/I-3:** sign and notarise with an Apple Developer ID ($99/year). `tools/build.py` already supports `--identity` and `--notarize`. This one change removes I-1 and I-3 and makes I-2 much smoother. Until then, the DMG should carry a one-screen "How to open the first time" image.

---

## 2. Timeline (your main concern)

What already works well:
- Playing one clip is a steady 60 fps.
- Scrubbing on the ruler is 60 fps and frame-accurate.
- 4K60 b-roll plays with 1 dropped frame in 6 s.
- A 10-minute file imports instantly and the editor stays at 60 fps.
- Delete ripples on the main track.
- Undo and redo work.
- Autosave survives a relaunch.

The problems:

| # | Sev | What happens | How verified |
|---|---|---|---|
| T-1 | P1 | **Preview plays footage you cut out.** If a cut removes less than 0.25 s (a trimmed "um", a small trim), preview keeps playing the removed part. The export is correct, so **preview and export disagree**. Cause: during playback the video is only re-synced once it drifts more than 0.25 s. | Reproduced: trimmed 0.12 s; the preview never jumped. Export audio checked at exactly +0.12 s. |
| T-2 | P1 | **Detached audio goes out of sync after a trim.** Detach a clip's audio, then trim the clip's start by 10 s: the video moves on but its audio doesn't, so speech is **10 s out of sync**. Reordering or trimming the end has the same problem. | Reproduced (video starts at source 110.2 s, audio still at 100 s). |
| T-3 | P1 | **Transitions stutter in preview.** A 0.5 s dissolve rendered only 9 frames (about 18 fps) with a 317 ms freeze, because both videos are paused and re-seeked every frame. | Reproduced and measured. |
| T-4 | P1 | **Every cut to a different file hitches.** The picture freezes for about 66 ms (4 frames) at each change of file, because one video element swaps its source at the cut and nothing preloads the next clip. | Reproduced and measured. |
| T-5 | P1 | **Photos are stuck at 5 s or less.** You can shorten a photo but never lengthen it, and the clip panel has no Duration control, so slideshows are impossible. | Reproduced (the trim stops at 5 s). |
| T-6 | P1 | **Split refuses with nothing selected.** S with nothing selected says "Select the clip to split". CapCut and Edits split the main clip under the playhead. Beginners will think S is broken. | Reproduced |
| T-7 | P1 | **Split refuses near clip edges.** Split won't cut within 0.25 s of a clip edge ("at least 0.25 s from its ends"), so you can't cut a short word or breath. | Reproduced |
| T-8 | P1 | **No Cmd/Ctrl+scroll or pinch zoom on the timeline.** Zoom is only the small slider. | Reproduced (no change) |
| T-9 | P1 | **Zoom doesn't keep the playhead in view.** With the playhead at 8 s, zooming in leaves the view at 0–3 s and the playhead off-screen. | Reproduced (`05-zoom-loses-playhead.png`) |
| T-10 | P2 | **Adding a clip hides the media bin.** After **Add**, the bin is replaced by the Clip panel, so adding 5 files takes 5 extra "back" clicks. The same panel swap happens whenever a clip is selected. CapCut keeps media on the left and settings on the right. | Reproduced (`04-add-replaces-media-bin.png`) |
| T-11 | P2 | **Lanes change per tab.** The Captions lane vanishes in the Audio tab, and the Effects lane appears only in Effects. The timeline should look the same everywhere. | Reproduced |
| T-12 | P2 | **The timeline is too short.** Adding Captions + Text pushes A1/A2 half off the bottom. Lanes have fixed heights, the timeline can't be resized, and a toast sits on top of the lanes. | Reproduced (`03-music-lane-cut-off-toast.png`) |
| T-13 | P2 | **The transition "+" is a 19 px target sitting on the clip edge.** Missing it by a few pixels selects the clip instead. | Reproduced (`06-transition-plus-button.png`) |
| T-14 | P2 | **Titles land at the start of the clip under the playhead (3.4 s), not at the playhead (5.0 s).** | Reproduced |
| T-15 | P2 | **The waveform is unreadable.** Speech shows as faint grey dashes with an orange line through the middle, so you can't see where words or pauses are. | Seen in every screenshot |
| T-16 | P2 | **The scrub bar under the preview moves in 0.1 s steps** (3 frames), so it can't land on an exact frame. | Code (`index.html` `step=".1"`) and in the app |
| T-17 | P2 | **Music and voice-over don't shift when a main clip is trimmed, duplicated or pasted.** They only follow delete, insert and reorder. | Code audit; not yet reproduced in the app |
| T-18 | P2 | **The main-clip trim handle skips the lock check and has no cancel.** Locked titles and captions can move, and an interrupted drag (app switch) leaves a half-done trim. | Code audit |
| T-19 | P3 | **Multi-select drag can overlap neighbours**, which then jump to new tracks. **Paste** puts video clips after the selection but other items at the playhead. | Code audit |
| T-20 | P3 | **Every edit makes about 5 full copies of the project**, undo keeps 50 of them, and **each zoom step rebuilds the whole timeline** (8–10 ms per step with one clip, more with captions). This will feel heavy on long, caption-heavy projects. | Code audit; zoom cost measured |
| T-21 | P3 | **The playhead jumps to 0:00 after Magic Edit is applied.** | Reproduced |

Claims from the audit that I **did not reproduce**:
- **"Autosave writes on every click":** seeking didn't rewrite the project file.
- **"Space presses the focused button":** it doesn't.

---

## 3. Editor features

| # | Sev | What happens |
|---|---|---|
| E-1 | P1 | **Captions are drawn on top of titles** in both preview and export, with no collision avoidance. (`01-…png`, `02-export-frames.png`) |
| E-2 | P1 | **Whisper invents captions for non-speech.** A 12-second "(Bell)" caption was made for a music/tone clip and **burned into the export**. Drop bracketed or parenthesised non-speech tags, or anything over a music-only clip. |
| E-3 | P2 | **Caption words go missing.** The line text says "video in just 5 minutes" but its word list drops "5", so word-highlight styles skip it. Lines also break mid-phrase ("how to edit a / video"). |
| E-4 | P2 | **Magic Edit cuts normal breathing pauses.** It flags every 0.6–0.7 s sentence pause, which makes speech sound rushed. Default to about 1.0 s and add a "Pause length" slider. |
| E-5 | P2 | **Only one music track.** It's stored as a single slot (`state.music`), so you can't have intro music and outro music. |
| E-6 | P2 | **The music library uses raw browser players** that read "0:00 / 0:00" until loaded (looks broken), with a "⋮" menu that offers Download. There are only 12 loops and no search or mood filter. (`09-…png`) |
| E-7 | P2 | **9:16 from 16:9 has no blurred-background option** (the standard Reels look), and Fit fills the bars with dark navy instead of black or blur. That navy also shows up in exports. There's also no auto-reframe to keep the speaker centred. (`08-…png`) |
| E-8 | P2 | **"New video project" opens a file picker straight away**, with no name or shape choice. Each import silently creates "talk_1080p 2", "talk_1080p 3"… |
| E-9 | P2 | **Imports are copied in full into the app's data folder** (59 MB for a 54 MB clip), so disk use doubles and the space is only freed from Settings → Storage. |
| E-10 | P3 | **"Fit" appears twice:** as a preview-zoom dropdown and as canvas framing, which is confusing. |
| E-11 | P3 | **Toasts show twice** (centre toast and status bar) and sit on top of timeline lanes. |
| E-12 | P3 | **Export is about 1.75x real time at 1080p on an M5** (42 s in 24 s), because every frame is drawn through the page. Older Macs will be much slower. Export picture and sound were otherwise correct. |

## 4. File tools

All tools I ran produced files:
- frame grab, trim, GIF, compress
- background removal, image convert, resize
- audio clean-up
- PDF compress, PDF to image, summary, Markdown, split, watermark

Problems:
- **F-1 (P2): Saving fails after a previous tool used the same file name.** Every tool suggests `<name>-edited.<ext>`. If an earlier tool already saved that name, saving fails with **"Choose a new output file. Originals are protected."**, even though that file isn't an original. Use tool-specific names (`-trimmed`, `-compressed`, `-no-bg`) and only protect the user's real imports.
- **F-2 (P2): Trim and GIF need typed seconds.** You type "Keep from (seconds)", with no preview and no drag handles. (`07-…png`)
- **F-3 (P3): Missing tools beginners expect:** crop to 9:16, rotate, speed, mute, merge (see section 7).

---

## 5. UI: why it reads as "made by AI", and the fix

These are the usual signs, all present here:
- **Generic hero and copy:** a blue gradient banner with glossy sphere art, plus a sentence-case slogan ("Record, edit and share clear videos.") and "Your work, ready to continue."
- **Uppercase, letter-spaced labels:** CREATE and EVERYDAY TOOLS, which wraps onto two lines.
- **Same-everything cards:** equal icon tiles in rounded squares with grey copy, too much rounding everywhere, and blue-on-navy throughout.
- **Template-ish copy:** "Record something clear" and "Make it count".
- **Default browser controls:** the audio players and checkboxes.
- **Clashing fonts:** a monospace path field next to sans text.
- **Badly used space:** cards don't fill the grid (Home leaves a third of the row empty) and the left panel squeezes templates into 2 narrow columns with clipped text.

**unslop** (heydamir/unslop, CC BY 4.0, a Claude Code skill) is exactly the tool for this. Its rules, applied to Video Catter:
- **One graphite neutral ramp, not navy:**
  - panels #0f0f10
  - page #141415
  - cards #19191b
  - raised #232325
  - text #ededed, #a1a1a6 and #85858b
- **One accent, used rarely:** playhead, selection and the primary button only. Hairline borders at 6–10 % white. Depth from surface steps, not shadows or glows.
- **Type:**
  - weights 400/500 only
  - sentence case everywhere (no CREATE / EVERYDAY TOOLS)
  - timecodes and durations in a tabular mono (Geist Mono / JetBrains Mono)
  - one interface face (Geist or Inter)
- **Shapes:**
  - 4 px spacing grid
  - radius about 8 for buttons, 12 for cards, 14–16 for panels
  - nested radius = outer minus padding
  - rows 32–36 px
- **Icons:** one line set (Lucide is already bundled), 16 px, stroke 1.5, muted colour, no sparkles on AI features.
- **Motion:** one curve, cubic-bezier(.22,1,.36,1), 120–180 ms, animating transform and opacity only. No pulses or bouncy scale.
- **A "world" for the brand:** an edit bay. Possible signatures are timecode keycaps for shortcuts and a small red tally-light dot for "recording / unsaved".
- **Licence:** CC BY 4.0 means credit Damir Sokolovsky and link the repo if you copy rules or code.

**Proposed layout change (CapCut/Edits style):**
- **Left: Media / Text / Audio / Effects / Transitions** as one icon rail plus a library panel, which always stays.
- **Centre:** the preview.
- **Right:** an **inspector** that shows whatever is selected.
- **Bottom:** a **resizable** timeline.

This removes T-10 and T-11 and gives the preview more height.

---

## 6. Timeline: bring it to CapCut / Edits level

From the CapCut desktop, Edits for Mac and Resolve Cut research, in order of impact:

1. **Make preview match export.**
   - Fix T-1: on any jump in source position, seek immediately.
   - Fix T-4: preload the next clip in a second video element and swap at the cut.
   - Fix T-3: play both transition videos rather than seeking them every frame.
   - Drive the playhead from the video's own frame clock.
2. **Fix audio linking.** Detached and linked audio follow their clip on trim, move and reorder (T-2, T-17). Add a link/unlink toggle (CapCut uses `~`).
3. **Make split forgiving.**
   - S / ⌘B splits the main clip under the playhead when nothing is selected, and ⌘⇧B splits every lane.
   - Allow cuts down to 1 frame from an edge.
   - Add Q / W to delete left or right of the playhead (with ripple).
4. **Make zoom feel natural.**
   - ⌘/Ctrl+scroll and trackpad pinch, centred on the cursor (or on the playhead for the slider and keys).
   - ⇧Z to fit.
   - Zoom by changing the timeline width only, not rebuilding it.
5. **Make editing feel live.**
   - A hover "skim" line that previews the frame under the mouse (CapCut's S key).
   - A snap guide line that flashes when edges meet.
   - Trim handles with a 10 px+ hit zone and a live duration badge ("3.2s").
   - A dragged clip lifts with a shadow while neighbours slide aside (about 150 ms).
6. **Layout.**
   - A taller main track (64–72 px) with filmstrip thumbnails, and 28–36 px overlay, text and audio lanes.
   - Overlay lanes above, audio below, made automatically on drop and removed when empty.
   - A resizable timeline height with vertical scroll.
   - The same lanes in every tab.
7. **Beginner helpers.**
   - A "+" at the end of the main track.
   - "+ Add music" and "+ Add text" rows in empty lanes.
   - A larger "+" between clips for transitions.
   - Visible Undo/Redo buttons on the timeline toolbar.
   - An "Undo" button inside the toast after delete, ripple or Magic Edit.
8. **Clip basics.**
   - Photo duration (T-5).
   - Freeze frame, Replace clip (keeps length), Reverse, Volume per clip shown as a line on the waveform.
   - A readable waveform (T-15).
   - Speed with a duration readout.
9. **Performance groundwork.**
   - Draw the lanes on a canvas, or at least only update what changed.
   - Cache thumbnails and waveform peaks per zoom level.
   - Keep assets out of undo snapshots (T-20).
   - Optional proxy (low-res working copy) for 4K on older Macs.

---

## 7. Tools library, organised like JellyKit

You asked for the tools to be grouped the way JellyKit does it, with everything except Careers. I read JellyKit's live sidebar (5 Dec 2026). It has 13 groups and 559 tools:

| JellyKit group | Tools | Examples |
|---|---|---|
| Images | 98 | compress, resize, convert, crop, batch, redact, watermark, mockups, remove background, green screen |
| PDF | 59 | merge, split, rotate, compress, sign, redact, page numbers, N-up, booklet, Word/HTML to PDF |
| Data | 38 | CSV↔JSON, CSV cleaner, JSON viewer/diff, YAML, CSV to SQL, statistics |
| Developer | 107 | JSON/SQL/XML formatters, Base64, JWT, regex, UUID, hashes, cURL, case converters |
| Text | 51 | word count, sort/dedupe lines, find and replace, Markdown, extract emails/hashtags |
| Design | 23 | colour converter, gradients, shadows, contrast checker, palette, SVG optimiser |
| ~~Career~~ | ~~3~~ | ~~résumé, cover letter, job keywords~~ (left out, as you asked) |
| Files | 13 | create/extract ZIP, batch rename, duplicate finder, encrypt file |
| Utilities | 81 | unit converter, aspect ratio, QR/barcode, calculators, time zones, timers |
| Business | 22 | invoice, receipt, quote, margin/markup, ROAS/CPM/CTR |
| Social | 18 | Instagram/X/LinkedIn/YouTube image sizes, thumbnail, hashtag organiser, thread splitter |
| Security | 9 | password/passphrase, SHA-256, EXIF viewer/remover |
| Media | 37 | trim, compress, crop, rotate, speed, mute, extract audio, normalise, remove silence, recorders |

**Licence:** JellyKit publishes no source licence, so its tools are a checklist only. No code is copied. Video Catter builds its own on ffmpeg, sharp, the PDF helper and small MIT-licensed libraries.

### Proposed structure in Video Catter

The sidebar works like JellyKit's: **Home · Recent · Favourites**, then the groups, each showing its count and "Show all N". **⌘K** searches every tool. Dropping a file on Home suggests the tools that fit its type.

```
Create            Video · Audio · Image · PDF · Social        (creator tools; JellyKit "Media" is split into Video and Audio)
Everyday tools    Text · Data · Design · Files · Security · Utilities · Business · Developer
```

- **Create** is where today's 30 tools go, plus the media gaps: speed, rotate, mute, crop to 9:16/1:1/4:5 with blurred background, normalise, remove silence, fades, join, compress to a target size, contact sheet, green screen, thumbnail maker, mockups and stitch.
- **Everyday tools** are small, fully offline utilities. Most need no ffmpeg at all: they run as plain JavaScript in the window and are quick to add.
- Each tool page has the same frame: drop zone, options, a live preview where possible, then Save. "Runs on this Mac, nothing uploaded" is shown, as JellyKit does.

### How to make 500+ tools practical

1. **One tool registry.** Each tool is a small manifest: id, name, group, icon, description, inputs (file types or text), options and engine. The sidebar, search, Recent, Favourites and tool page are all generated from it. Today `shell.js` hard-codes `toolData` plus an allow-list in `card()`. That has to go first, because otherwise every tool means editing three places.
2. **Five engines cover almost everything:** ffmpeg (video/audio), sharp (images), the PDF helper, a pure-JS text/data runner, and a calculator/form runner for Utilities and Business.
3. **Ship in waves.** The structure and all group pages ship in the next build. The tools arrive by group, so nothing is listed before it works.

| Wave | Contents | Count (approx.) |
|---|---|---|
| Next build | Registry, sidebar groups, ⌘K, Recent/Favourites, drop-to-suggest; the Create gaps listed above; Social sizes; Text, Security and the most-used Utilities (unit, aspect ratio, QR, time zone, percentage) | ~90 |
| Build after | Images (filters, batch, mockups, favicon), remaining PDF, Data, Design, Files | ~200 |
| Later | Developer, Business, remaining Utilities | ~200 |


The Create-group tools with the most value to a beginner, in the order I would build them:

| Tool | Why | Effort | How |
|---|---|---|---|
| Crop for Reels/Shorts (9:16, 1:1, 4:5) with blurred background | The most common beginner task | S (M with auto-reframe) | ffmpeg crop/scale/boxblur; face tracking via the existing tracker |
| Remove silence (as a standalone tool) | Biggest time-saver for talking heads | S | Engine already exists (Magic Edit) |
| Normalise loudness (-14 LUFS for YouTube/Reels) | Consistent volume | S | ffmpeg `loudnorm` |
| Thumbnail maker (YouTube 1280×720, frame + big text + cut-out) | Every creator needs one | M | Frame grab, sharp, existing background removal |
| Speed change (keep pitch), mute, rotate/flip, merge clips | Basic fixes without the editor | S each | ffmpeg `setpts`/`atempo`, `-an`, `transpose`, concat |
| Compress to a target size ("under 25 MB") | Email, WhatsApp, Discord | S | Two-pass bitrate from target size |
| Audio quick fixes (fade, join with crossfade, extract) | Voice-over clean-up | S | ffmpeg `afade`/`acrossfade` |
| Screenshot frames (browser/phone/Mac window) and stitch | Fits the existing screenshot tool | S | sharp composite |
| Contact sheet / frame grid | Quick review, posts | S | ffmpeg `tile` |
| Green-screen remover | Popular effect | M | ffmpeg `chromakey` + `despill` |

---

## 8. Trimmed a long recording by mistake and can't extend it back (your report, reproduced)

**Test:** an 11:00 screen recording with the camera circle, built the same way the recorder builds it. I dragged the clip's end back to 2:00, then dragged it out again as far as the window allows, three times.

| Drag | Clip length |
|---|---|
| After trimming | 1:59.8 |
| 1st drag out to the window edge | 2:04.9 |
| 2nd | 2:09.4 |
| 3rd | 2:14.0 |

Each full drag gives back only about **4.5 seconds**, so getting back to 11:00 would take more than 100 drags. The footage is not lost (`limit` is still 660 s, and the camera circle follows correctly), but the user can't get it back. Screenshots: `qa-round-4/13…` and `14…`.

**Causes, all in `editor.js`:**
1. **The timeline always fits the project exactly to its width.** The track surface is `visible width × timelineScale`, and the zoom slider's minimum is "fit". After the trim, 2:00 fills the whole lane, the clip's end sits at the right edge, and there's no empty space after it to drag into. The pointer can only travel the few pixels left before the window edge.
2. **The scale is frozen during the drag.** The end handle uses `scale = total()/laneWidth` from the start of the drag, and `relayoutMainV15(base)` keeps that base. The timeline doesn't grow or auto-scroll when you reach the edge, as it does in CapCut, Premiere and Final Cut. When you let go, it re-fits again, so the next drag is just as short.
3. **At "fit" zoom, the last clip's end handle is under the timeline's vertical scrollbar.** `#vt-tracks` shows 1253 px, but the surface is 1266 px, sized without counting the 17 px scrollbar. The handle (x 1331 to 1339) is hidden: my first two trim attempts hit the scrollbar and did nothing, and I had to scroll right 13 px to reach it. That's why trimming the end feels unreliable before this bug even starts.
4. **There's no typed or one-click way back.** The Clip panel has transform, crop, fades, speed and audio, but no In/Out times or "Restore full length". The older panel had Source in/out fields, but the 0.15 panel replaced it. Undo works, but it also undoes everything done after the trim.

**Fixes (CapCut-style):**
- **Room after the end.** Always show empty timeline after the last clip: at least 15% of the visible width, and at least 10 s.
- **Grow and auto-scroll while trimming.** When the pointer nears either edge, scroll and extend the surface continuously, faster the further past the edge it is, and keep the scale steady until release.
- **Show what's hidden.** While trimming, draw the unused footage as a faded extension, with a "+8:46 available" badge and a stop at the true end of the source.
- **One-click recovery.** Double-clicking an edge extends the clip to the full source on that side. The Clip panel gets **Start / End / Length** fields and a **Restore full length** button. Right-click on the clip gets the same "Restore full length".
- **Scrollbar:** size the surface from `#vt-tracks.clientWidth`, or use `scrollbar-gutter: stable`, so no handle is ever hidden.
- **Safety for long recordings:** if one drag removes more than 50% of a clip longer than 2 minutes, show a small toast: "Trimmed 9:00 · Undo".

---

## 8b. Dragging text on the preview: the title jumps away from the pointer (your recording, reproduced and root-caused)

**What you saw** (your recording, frames in `qa-round-4/16…`): when you drag a title on the preview, it doesn't stay under the pointer. At 0:07 the pointer is on the left of the preview while the title is on the right. At 0:08 the pointer is outside the preview while the title is mid-frame.

**Measured** (title "A clearer way to work", grabbed 60 px from its left edge, position sampled during the drag):

| | Pointer → where the grabbed point actually is |
|---|---|
| Today | **+152 px right and +35 px down** from the pointer as soon as the drag starts, i.e. half the box size (box 299×68 px) |
| With the fix (tested live) | **0 px, 0 px**, and the title lands exactly where it was dropped |

**Cause:** one CSS rule. `design-v22.css` line 45 gives every pressed button a "press" effect:
```css
#visor-app button:not(:disabled):active { transform: translateY(.5px) scale(.985); }
```
Every title and element on the preview is a `<button class="ed-layer">`, centred by `.ed-layer { transform: translate(-50%,-50%) }` in `style.css`. While the mouse is held down, the button rule wins, because an id selector beats a class. The centring is dropped for exactly as long as you drag, so the title shifts by half its width and height. Wide title boxes (62% of the canvas) make the jump large. The drag maths in `dragElementV29` is correct; only the display during the drag is wrong.

**Fix (one rule, tested in the running app):**
```css
/* layers on the preview keep their centring while pressed */
#visor-app button.ed-layer:not(:disabled):active { transform: translate(-50%, -50%); }
```
Better long-term: make preview layers `<div role="button">` instead of real buttons, and centre with the separate `translate` property, so no button styling can ever move them.

**Smaller follow-ups:**
- The whole box is kept inside the frame, so a wide title stops before its text reaches the edge while the pointer keeps going. Allow dragging partly off-frame (snap at the edges, as CapCut does), and size boxes to their text.
- Show a light outline and a centre crosshair while dragging, plus a position readout (x/y %), so placement is precise.

---

## 9. Long explainer export (10+ minutes): what's going on, and making rendering fast

### 9.1 What I tested

I made 11-minute recordings in the recorder's own format: H.264 MP4 with a keyframe every second, saved by stream copy, plus a 720p camera video. I built the explainer the same way the recorder does (screen on V1, camera circle linked on V2) and exported to MP4 1080p 30 fps.

| Source | Result | Time for 11:00 | Speed | Peak memory |
|---|---|---|---|---|
| 1920×1080 screen + 720p camera | ✓ correct file, 11:00.03, sound OK | 6 min 43 s | 1.64× real time | ~1.6 GB |
| **2940×1912** (Retina, like your real recordings) + camera | ✓ correct file, 11:00.03, 1660×1080, sound OK | **13 min 23 s** | **0.82× real time** | ~1.6 GB |

**I could not make it fail on this Mac.** Your earlier failure left no record, because failed exports are never written to `diagnostics.log` (section 11). So below is what the code and these measurements point to, with the evidence level for each.

### 9.2 Why long explainers are slow, and why they can fail

1. **The camera circle sends every frame down the slowest path** (confirmed).
   - `export-direct.cjs` line 33 (`for (const v of state.overlays…) add(hard, …)`) marks every video overlay as "hard". The camera link covers the whole recording, so all 19,801 frames were drawn by a hidden browser window: 0 direct frames.
   - Per frame, that means seeking two videos, drawing the page, capturing it, converting it and piping it to ffmpeg: **about 28 ms draw + 10 ms capture + 6 ms seek** per window. The direct ffmpeg path built in 0.15 is never used for explainers, which is the exact case people record.
2. **Retina recordings make it about 2× slower** (measured). The window has to decode and scale 2940×1912 frames every time it seeks. Recordings are saved at full Retina size even though most exports are 1080p.
3. **The 20-second watchdog** (code). If any single frame takes over 20 s, the export stops with "The export stopped responding while drawing frame N". A seek deep into a long variable-frame-rate file, a GPU stall or a busy Mac can trip it, and on a 20,000-frame export one bad frame is enough. There is no retry.
4. **Nothing keeps the Mac awake** (code). There is no `powerSaveBlocker` in the app. A 10-minute explainer takes about 7 to 15 minutes to export, and a MacBook left alone can sleep or nap in that time. Likely, not proven.
5. **No resume.** A failure at 95% means starting again from 0%, and the pieces already rendered are deleted (`fs.rm(dir)` in `finally`).

### 9.3 Making rendering and loading fast

| # | Change | Expected effect | Effort |
|---|---|---|---|
| R1 | **Camera circle via ffmpeg.** Decode the screen and camera directly, cut the circle with a pre-made alpha mask (`alphamerge`), lay a pre-rendered border/shadow PNG on top, then `overlay`. Window drawing is only for frames that have titles or other graphics. | Explainers go from ~1.6× to **5.2× real time: 2 min 7 s instead of 13 min 23 s for the 11-minute Retina explainer (6.3× faster), measured on this Mac** (frame: `qa-round-4/15…`) | M |
| R2 | **Decode with `-hwaccel videotoolbox`** in direct pieces and the overlay path. | Lower CPU; Retina decode stops being the bottleneck | S |
| R3 | **Smart copy.** Stretches with no change (plain cuts at keyframes, same size) are copied, not re-encoded. Recordings have a keyframe every second, so most cuts qualify. | Trimmed recordings export in seconds | M |
| R4 | **Record at the export size** (option, default "1080p" for screens wider than 1920), or make a 1080p proxy in the background after recording. | 2.7× fewer pixels to decode everywhere: preview, scrubbing, export | S |
| R5 | **Keep the Mac awake** with `powerSaveBlocker.start('prevent-app-suspension')` during export, recording and edit copies, and show "Mac will stay awake until the export finishes". | Removes a failure cause | S |
| R6 | **Retry a slow frame once** before failing, and raise the watchdog for the first seek. | Removes most "stopped responding" failures | S |
| R7 | **Resume.** Keep finished pieces (they are already cached by content in `render-cache/`) and restart from the failed piece. Offer "Try again: continue from 9:40". | A failure no longer costs the whole render | M |
| R8 | **Render while editing.** In the background, pre-render finished pieces with the existing piece cache, so Export only has to join them. | Export feels instant for long projects | L |
| R9 | **Loading.** Make timeline thumbnails and the waveform once per file, in a worker, and cache them. Only make an edit copy when the keyframe spacing needs it (already true for recordings). Start playback from the original while the copy is made. | Long recordings open and scrub without waiting | M |

---

## 10. Feature comparison with CapCut and Edits

Sources: official CapCut pages and help centre, Meta and Instagram announcements, the App Store listing (Edits v457, 23 Nov 2026), and launch coverage of **Edits for Mac (5 Nov 2026)**, which is now a free desktop competitor. Video Catter's column comes from the code and this round's testing. "Partly" means it exists but is limited.

### 10.1 Text: no plain text layer (your report, confirmed)

Text & graphics offers only template groups: Titles, Lower thirds, Chapters, Callouts, Numbers and Icons. There's no "Add text". `titles-v11.js` and `editor.js` contain no plain-text entry, and the panel shows none (screenshot `13…`, left panel).
- **CapCut:** Text → **Add text** puts a "Default text" box on its own track at the playhead.
- **Edits:** with nothing selected, the bottom bar's **Text** does the same.

**Proposal:**
- An **"Add text"** button sits first in Text & graphics, and **T** is its keyboard shortcut. It places plain white text with a soft shadow at the playhead, lasting 3 s, already in typing mode.
- The inspector gets **Font** (including custom font import), **Size**, **Colour**, **Stroke**, **Shadow**, **Background box** with padding and radius, **Spacing**, **Line height**, **Alignment** and **Opacity**. Animation has In / Out / Loop tabs with a speed setting.
- **Save as my style**, so it reappears at the top of Text & graphics.
- The existing templates stay below as "Styled titles".

### 10.2 Gap table

| Area | Feature | CapCut | Edits | Video Catter | Priority |
|---|---|---|---|---|---|
| Timeline | Trim and extend freely, with room after the end and auto-scroll | ✓ | ✓ | ✗ (section 8) | **P0** |
| | Magnetic main track and linked overlays/audio | ✓ | partly | ✗ (T-2, T-17) | P0 |
| | Preview matches export | ✓ | ✓ | ✗ (T-1) | P0 |
| | Slip (change which part shows, same length) | ✓ | ✓ | ✗ | P1 |
| | Trim in a source viewer before adding | ✓ | ✓ | ✗ | P1 |
| | Freeze frame | ✓ | – | ✗ | P1 |
| | Reverse | ✓ | – | ✗ | P2 |
| | Replace clip, keeping its length and effects | ✓ | ✓ | ✗ | P1 |
| | Keyframes | ✓ | ✓ | ✓ | – |
| | Speed curves | ✓ | ✓ | ✓ (audio dropped) | P2: keep pitch |
| | Proxies for heavy footage | ✓ | – | ✓ edit copies | – |
| Text | **Plain "Add text"** | ✓ | ✓ | ✗ | **P0** |
| | Full text styling and saved styles | ✓ | ✓ | partly (template options) | P0 |
| | Text animations In/Out/Loop | ✓ | ✓ | partly (template motions) | P1 |
| | Custom font import | ✓ | ✓ | ✗ | P1 |
| | Auto captions with styles | ✓ (Pro gating unclear) | ✓ free | ✓ | – |
| | Bilingual or translated captions | partly | ✓ | partly (translate tool) | P2 |
| | Text-to-speech | ✓ | – | ✗ | P2 |
| Audio | Music library | ✓ | ✓ | ✓ | – |
| | Sound effects library | ✓ | ✓ | ✗ | P1 |
| | Auto-ducking | ? | ✓ | ✓ | – |
| | Enhance voice / noise reduction | ✓ Pro | ✓ free | ✓ | – |
| | Beat markers and cut-to-beat | ✓ | ✓ | ✗ | P2 |
| | Voice effects | ✓ | ✓ | ✗ | P3 |
| | Volume keyframes | ✓ | ? | ✗ | P2 |
| Visual | Filters and LUT import | ✓ | ✓ (Mac) | ✗ (4 sliders only) | P1 |
| | Colour wheels and curves | ✓ | ✓ (Mac) | ✗ | P3 |
| | Green screen (chroma key) | ✓ | ✓ | ✗ | P1 |
| | Video background removal | ✓ Pro | ✓ free | images only | P2 |
| | Masks and blend modes | ✓ | partly | partly (camera shapes) | P2 |
| | Stickers, emoji, GIFs | ✓ | ✓ | ✗ (icons only) | P2 |
| | Flip/mirror any clip | ✓ | ✓ | camera only | P1 |
| | Transitions | many | many | a few | P2 |
| AI | Remove pauses and fillers | ✓ | – | ✓ pauses (Magic Edit) | P1: add fillers |
| | Auto reframe to 9:16 with subject tracking | ✓ | – | ✗ | P1 |
| | Long video → shorts | ✓ | – | ✗ | P2 |
| | Prompt editing ("make it tighter") | ✓ EditPilot | ✓ assistant | partly (Draft with AI) | P2 |
| Record | Screen and camera recorder | ✓ desktop | camera only | ✓ (best of the three for explainers) | – |
| | Teleprompter | ✓ mobile | ✓ storyboards | ✗ | P2 |
| Export | 4K / 60 fps, no watermark | ✓ | ✓ | ✓ | – |
| | Long exports fast | ✓ | ✓ | ✗ (section 9) | P0 |
| | Direct posting (YouTube/Instagram) | partly | ✓ | ✗ | P3 |
| UX | Context toolbar: nothing selected → "add" bar; clip selected → clip tools | ✓ | ✓ | ✗ (panel tabs only) | **P0** |
| | Asset tabs left, inspector right | ✓ | ✓ (Mac) | ✗ (section 5) | P0 |
| | Hover preview of effects, transitions and fonts | ✓ | – | ✗ | P1 |
| | Custom keyboard shortcuts | ✓ | ✓ | fixed set | P2 |
| | Templates for a whole video | ✓ | ✓ | ✗ (titles only) | P2 |

### 10.3 Where Video Catter already leads

These are worth keeping front and centre:
- Screen + camera explainer recording with cursor-following zoom.
- Magic Edit pause removal.
- Brand style.
- PDF and file tools in the same app.
- Everything runs on the Mac, with no account and no paywall.

CapCut puts captions, background removal, audio enhancement and auto-adjust behind Pro, while Video Catter has them free. Edits is free but built around Instagram.

---

## 11. Report a problem: let users send their logs

**What happens today:** `diagnostics.log` only records edit copies, export timings, console errors and a few startup events. **Failed exports, tools and recordings are not logged at all.** The error goes back to the window as a message and disappears, which is why your 10-minute export failure left no trace. There is also no way for a user to send anything. Help → contains only "Keyboard Shortcuts".

### Step 1: log what goes wrong (needed before reporting is useful)

- Every job (export, queued render, tool, import, edit copy, recording save) writes one start line and one end line. The end line carries the result or error, the stage, the frame number, elapsed time and the last 30 lines of ffmpeg output.
- Each line includes a **session id**, the app version, macOS/Windows version, the chip and the RAM.
- Turn on Electron's `crashReporter` with uploads off, so crash dumps are kept locally and can go into a report.
- Rotate the log at 5 MB and keep two old files. Write home-folder paths as `~`.

### Step 2: "Report a problem"

**Where users find it:** Help → Report a problem…; a **Report this problem** button on every error message (export failed, tool failed, recording failed); and Settings → Support.

**The dialog:**
1. "What happened?" text box. When opened from an error, it is filled in with the error.
2. Checkboxes with a plain explanation of each, and a "See what's included" preview:
   - Logs and system details (on by default)
   - The project file, **without media** (on when the error came from the editor)
   - A screenshot of the window (off by default)
   - Crash reports (on if any exist)
   - An option to hide file names
3. Contact email (optional), so you can reply.
4. **Send** → shows a report id, e.g. `VV-7K3Q`, that the user can quote. **Save as file…** writes the same `.zip` to the Desktop for offline sending.

**Where reports go (your decision):**

| Option | Effort | Notes |
|---|---|---|
| A. Small upload endpoint (e.g. a Cloudflare Worker that stores to R2 and emails you) | M | Best experience: one click and a report id. Size-limited, rate-limited, with no keys inside the app. **Recommended.** |
| B. Save the .zip, then open a mail draft to your support address | S | Works offline, but the user has to attach the file by hand, since `mailto` can't attach |
| C. Prefilled GitHub issue | S | The repo is public, so logs would be public. Only for the text, never the zip |

I recommend A with B as the offline fallback. Users would see nothing they didn't choose to send.

---

## 12. AI connection: checked end to end

| Route | What's there | Live test (5 Dec) | Verdict |
|---|---|---|---|
| **MCP connector** (Settings → Connect an AI assistant) | A stdio bridge (`connector/bridge.cjs`) forwards to a local server on 127.0.0.1 with an access key. Permissions: read / edit / render, plus an allowed-folders list. Buttons: "Add to Claude Desktop" and "Show manual setup". | Switched on, then ran the real bridge as Claude Desktop does. `initialize` OK (protocol 2025-06-18). `tools/list` returned **22 tools**. `list_projects` and `list_presets` returned real data. Switched back off afterwards. | ✓ Works |
| **API** (Settings → Draft with AI) | Adapters for Anthropic (default `claude-opus-5-5`) and OpenAI. Keys are stored encrypted with the keychain. The app sends text only (instruction, clip list, transcript). | No key is saved, so only the code was reviewed. The key check calls `models()`. Errors are shown in plain words and never include the key. | ✓ Built, not live-tested (needs your key) |

**Gaps found:**
1. **Antigravity is not offered.** Antigravity reads `~/.gemini/config/mcp_config.json` with the same `mcpServers → {command, args, env}` shape as Claude Desktop, so an **"Add to Antigravity"** button can reuse `claudeEntry()`. Add the same for **Claude Code** (`claude mcp add video-visor -- …`) and **Codex** (`~/.codex/config.toml`, `[mcp_servers]`). The Settings card becomes "Connect: Claude Desktop · Claude Code · Antigravity · Codex · Other (manual)". Each shows a status: connected / not set up / app moved.
2. **No Google (Gemini) API provider.** Add one next to Anthropic and OpenAI. It matters for Styles (section 13), because generated videos need an **image model**. Claude has none, so the API route needs OpenAI or Google for pictures, while any of the three can do the planning.
3. The MCP tools can only edit what already exists: draft, titles, captions, render. There are no tools for styles, generated assets or review notes. Section 13 adds them.
4. The connector is off by default and has no allowed folder, which is right for privacy. The Styles flow should switch it on with one clear consent step instead of sending users to Settings.
5. Minor: if the bridge is started without `--connection`, it looks in `~/Library/Application Support/Video Catter/`, but the app's data folder is `…/video-visor/`. The setup button passes the path, so only hand-made setups are affected.

---

## 13. Styles studio: make a whole video in a chosen editing style (proposal)

### 13.1 What you asked for
- A section of **editing styles**, each with a looping GIF/video preview.
- Pick one, answer a few questions (topic and script first), and the app makes the **whole video**.
- Then **review inside the app**: notes at timestamps and drawn annotations → send → an updated version, until you approve.
- Both AI routes, **MCP** (Claude, ChatGPT/Codex, Antigravity) and **API keys**, so it works inside the app.
- Start with **Paper collage**, built on collage-skill + HyperFrames (MIT / Apache 2.0; section 13.2b), with vox-director as an optional AI-generated variant. Later: more animated styles of our own, talking-head/face edits, and your own style files (`.md`).

### 13.2 Which style sources we can use (licences checked 2026-12-05)

You dropped lemo-animi. I checked the two repositories you sent as replacements by reading each repo's `LICENSE` file, its README and its file list on GitHub.

| | **vox-director** (Alisa0808) | **onetake** (feitangyuan) | lemo-animi (dropped) |
|---|---|---|---|
| What it makes | Paper-collage explainer or ad from one topic: beat map, style bake-off, collage keyframes, motion, narration, music, captions. Also re-styles an existing talking-head video (A-roll), builds around one photo (C-roll), or adds an AI presenter. | One continuous-camera motion film (product launches, feature demos): HTML composition, motion-blur render, a continuity checker, sound from the film's events. | Hand-made-material animation (tin toy, papercraft and 6 more) |
| Licence | **MIT** | **PolyForm Noncommercial 1.0.0** | CC BY-NC 4.0 |
| Commercial use | **Yes.** We may use it, change it and ship it inside Video Catter, including in a paid app. The only condition is to keep the copyright notice and MIT text (an "Open-source licences" screen is enough). | **No.** The README says "Commercial use is not permitted". The author sells "onetake Pro" ($79 one-time) as a commercial licence for making films, but that does not clearly allow building it into another app. | No (licence needed) |
| Bundled files | Scripts, prompt guides, example `beats.json` files, 4 showcase MP4s. **No fonts or music bundled**: captions use the Mac's Arial and music is generated. | Templates, looks, a gallery and samples under the same noncommercial licence | ~1.7 GB samples |
| Watch out for | (1) **Needs a paid cloud AI.** Every stage calls models on **Atlas Cloud** (Nano Banana 2 for images, Gemini Omni Flash / Kling / Seedance for video, xAI TTS, MiniMax music) using the user's own key. The code has a provider interface ("subclass Provider + one registry entry"), so we can add Google, OpenAI or others. Outputs follow each model provider's terms. (2) It stamps **"Made with Atlas Cloud · vox-director"** by default; it's one setting, so we turn it off and credit the project on the licences screen. (3) Don't call the style **"Vox"** in the app (it's Vox Media's brand); use "Paper collage". (4) Real-people and brand content uses Kling; follow its content rules. | Not usable without a separate deal with the author | n/a |

**Decision:**
- **Use vox-director** as the base for the first Styles pack ("Paper collage": explainer, ad, talking-head re-style, photo-to-story).
- **Don't use onetake** in the app. Its ideas (one continuous camera, music-led timing, a continuity check) can inspire our own style written from scratch, but none of its code, templates or looks can be copied. Alternatively, ask the author for a licence that allows bundling it.

**Fit with "everything local except Styles" (section 15):**
- vox-director is only scripts (about 200 KB) plus Python with Pillow, so the on-request download is small. The 1.7 GB sample pack from the lemo plan is no longer needed.
- The heavy work runs on the AI service the user picks. The final assembly runs locally with the ffmpeg already bundled in Video Catter.

### 13.2b Recommended picks: free for commercial use (searched and checked 2026-12-05)

I searched GitHub for paper-cut/collage and motion-graphics projects and short-listed about 15. For each one I read the actual `LICENSE` file and the README, and checked what it depends on (render engine, voice model, paid AI). **Two picks:**

**1. Paper cut: [prakhar2603/collage-skill](https://github.com/prakhar2603/collage-skill)**
- **Licence:** MIT. Use, change and sell inside Video Catter; keep the notice.
- **What it makes:** two paper-collage looks:
  - **Engraving reel**: 9:16, synced to your voice. Vintage engravings with white sticker edges, magazine-cut letters, crumpled paper, red/blue/yellow paper shapes; each piece lands on the word that names it.
  - **Documentary collage**: 16:9. Black-and-white photo cutouts with red sticker borders, torn paper, maps, tags and an eye-dive transition.
- **Why it's the best fit:**
  - **No paid tools and no API keys.** It animates everything in code on HyperFrames and ffmpeg.
  - It cuts subjects out with the Mac's built-in "lift subject".
  - Voice comes from your recording, the free local Kokoro model (Apache 2.0) or macOS `say`.
  - That matches your "local-first" rule better than vox-director, which needs a paid Atlas Cloud key for every image and clip.
- **Watch out for:**
  - It is young (18 stars, v2 from November 2026), so expect to harden it.
  - It downloads public-domain or freely licensed pictures from Wikimedia Commons and writes a `CREDITS.txt`. Some of those need attribution, so we show credits on export.
  - Its animation code loads **GSAP** (see the warning below).
  - Don't call the look "Vox" in the app.

**2. Motion graphics: [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes)**
- **Licence:** Apache 2.0 (about 96k stars, updated daily).
- **What it is:** the engine the collage skill already runs on. It has:
  - a renderer (HTML → MP4 with ffmpeg);
  - a timeline studio;
  - agent skills;
  - **210 ready blocks**: lower thirds, kinetic titles, charts, bar-chart race, code reveals, light leak, lens flare, glitch, chromatic split, halftone, liquid glass, logo outros and more;
  - **WebGL shader transitions** (glitch, light leak, cinematic zoom, domain-warp dissolve, flash through white).
- **Why:**
  - One engine powers both picks.
  - The shader transitions are exactly what section 17.4 needs for the new Glitch / Light leak / Zoom punch set.
  - Electron already ships Chromium, so it renders inside Video Catter without an extra browser.
- **Watch out for:**
  - A few blocks are named after other companies' products (ChatGPT, Claude, Instagram, HeyGen, macOS look-alikes). Leave those out or restyle them.
  - Its shader transitions also run on GSAP.

**GSAP warning (applies to both picks):**
- GSAP is free, even commercially. However, its licence (Webflow, "Standard License", April 2025) **prohibits use "in tools that allow users to build visual animations without code"** that compete with Webflow's animation builder.
- A video editor where people pick animated titles and transitions could be argued to fall under that.
- Two safe choices:
  - **(a) Ask Webflow in writing** whether Video Catter is fine.
  - **(b) Swap GSAP for Anime.js (MIT) or the browser's own Web Animations.** HyperFrames supports these directly ("Use GSAP, CSS, Lottie, Three.js, Anime.js, WAAPI…"), and the collage kit's helpers are small enough to port.
- **I recommend (b)** for anything shipped inside the app.

**Checked and not recommended:**

| Project | Why not |
|---|---|
| feitangyuan/onetake | PolyForm Noncommercial: no commercial use |
| lemo-animi | CC BY-NC: no commercial use |
| nexu-io/openmotion | Apache 2.0 code, but it's a full cloud product (18,000+ files) with dozens of separate sub-licences, GSAP throughout and a Higgsfield licence in one skill. Useful as a reference (its "Motion.md" shot format is a good idea), not to bundle. |
| Remotion-based skills (cyberlesterr/paper-collage-video, majiabin2020 paper-cutout skill, iart-ai/motion-skills) | Remotion needs a paid company licence once a business has more than 3 employees |
| Jane-xiaoer/paper-collage-ad-codex | MIT, but it relies on paid Gemini/Seedance/Kling calls and IndexTTS-2, whose bilibili licence passes extra terms on to everyone downstream |
| bangtutorial/bang-motion (MIT, 3.5k stars) | Good, but built on GSAP + Puppeteer and duplicates what HyperFrames gives us |
| Anil-matcha, voxeasy, sadekxD and others | No licence file at all, which means no rights to use |
| holy-templar/vox-animated-ad-mcp | AGPL-3.0: would force Video Catter's own code open |

**vox-director (MIT)** stays an option for an **AI-generated** collage style later (paid per generation with the user's own key). The two picks above are the free, local, ship-in-the-app route.

### 13.3 How it would look

```
Sidebar:  Styles                                   (name options: "Styles", "Style studio", "Make in a style")
Tabs:     Animated · Real footage · Talking head · My styles
Card:     6-second looping preview · name · "Good for / Not for" chips · length range · "Uses AI: images + narration"
```

1. **Pick a style.** Hover plays the loop; clicking opens the style page with the full sample film.
2. **One set of questions, defaults filled in:** topic, script (paste one, or "write it for me"), length (20/40/60/120 s), shape (9:16 / 16:9 / 1:1), narration (voice, language), captions on/off, title cards, and which AI to use (shown with an estimated cost or time).
3. **Plan checkpoint (cheap, before any images).** Story beats with seconds, a shot list and the image list. You approve, edit or regenerate the plan.
4. **Generation, with live progress per shot:** characters → backgrounds → action sheets → animation → sound → render. Each shot appears on the strip as soon as it's done, and you can stop at any point.
5. **Review room (inside the app):**
   - The film above its shot strip.
   - Pause and press Enter to add a note pinned to time, frame and shot.
   - Draw a box, an arrow or freehand on the frame.
   - Notes can target "this shot" or "whole film".
   - **Send** → the AI replies under each note with what it changed and makes **v2**. Only the shots that changed are re-rendered.
   - Version switcher with A/B compare; **Approve** → final.
6. **Open in editor.** The approved film arrives as a normal Video Catter project, **one clip per shot**, with narration, music and captions on their own tracks. You can still trim, retitle or re-time by hand. vox-director alone gives you a flat MP4; this is the advantage of doing it inside an editor.

### 13.4 How it works underneath
- **Style package**, one folder per style:
  - `style.json`: name, category, preview, questions and defaults, good for / not for, pipeline
  - `STYLE.md`: the instructions, the same idea as a SKILL.md
  - prompt templates, plus assets (LUTs, fonts, sound packs)
  - **Your own `.md` style files can be imported** as "My styles"; the app asks for a preview and a category.
- **One job model** shared by both routes. A job holds the plan, shots, generated images, renders, versions and review notes, saved in the project, so nothing is lost if the app closes.
- **Route 1: MCP (agent mode).** Claude Desktop/Code, Codex or Antigravity connect to Video Catter. New connector tools: `list_styles`, `get_style`, `start_style_job`, `save_plan`, `add_generated_image`, `set_shot`, `render_shot`, `render_film`, `get_review_notes`, `reply_to_note`, `publish_version`. The assistant does the thinking and makes the images with its own tools (Codex image generation, Gemini in Antigravity). It runs on the user's existing subscription. This is the cheapest route for you to build and run.
- **Route 2: API keys (in-app mode).** Video Catter runs the same loop itself: an LLM (Anthropic, OpenAI or Google) for the plan and revisions, an **image API (OpenAI or Google; Claude has no image model)** for sheets and backgrounds, and TTS for narration. Cost is metered by those services, so show an estimate before starting and a running total.
- **Local engine, shared by both routes:** cut sheets into cells, time on twos/threes, camera moves, contact shadows, grade, foley and score mix, ffmpeg render. Python runs in a **uv-managed environment downloaded only when the user chooses to enable Styles** (section 15), so the installer stays small.
- **Review notes** use the same format whichever route made the film: time, frame, shot, text and drawing as SVG. The agent or the API loop reads them the same way.

### 13.5 Execution plan
| Step | What | Size |
|---|---|---|
| S0 | **Licence**: vox-director is MIT, so no permission is needed. Keep its copyright notice on an "Open-source licences" screen, turn off its watermark, and name the style "Paper collage" (not "Vox"). | XS |
| S1 | Job model, style package format, Styles gallery, question form, review room (notes, drawing, versions, approve) | L |
| S2 | MCP route: new connector tools, plus "Add to Claude Code / Codex / Antigravity" | M |
| S3 | Paper collage style from vox-director: add a provider for the user's own Google/OpenAI key next to Atlas Cloud, keep the two approval gates (beat map, style bake-off), assemble with our ffmpeg, output as an editable project. Downloaded on request (section 15). | M-L |
| S4 | API route: Gemini provider, image adapters (OpenAI, Google), TTS, cost estimate | M |
| S5 | Real-footage styles (paper-collage motion edit, talking-head reframing and face retouch) built on the existing editor engines | L |

**Suggested first milestone:** S1 + S2 with one animated style through Claude Desktop or Codex. It proves the whole loop (questions → plan → images → film → notes → v2 → editable project) before investing in the API route.

To try vox-director end to end on this Mac I'd need an **Atlas Cloud API key** that you enter yourself (it's paid per generation). Or, once the Google/OpenAI provider is added, a key from one of those. Installing it is just copying the scripts and `pip install pillow`.

---

## 14. Making the whole app fast: research and measurements

Sources: Electron's performance guide and "A faster Electron" post; Chrome's WebCodecs guide; Descript's engineering write-up on its WebCodecs rebuild; Remotion's docs; LosslessCut/smartcut; FFmpeg docs and trac. My measurements are on this Mac (Apple Silicon), 5 Dec.

### 14.1 What the app does today (measured)

| Item | Today |
|---|---|
| Electron | **45.2.1**. It already includes the "faster Electron" startup work (V8 code cache, preload bytecode cache, -40% main startup), so **no upgrade is needed for that**. |
| Startup scripts | `bootstrap.js` loads **24 scripts one after another**: the editor, plus `runtime-v5` to `v14`, `editor-v16`, and engines from several versions. They are not bundled or minified, and the panels are not lazy-loaded. |
| Icons | The full **Lucide set, 476 KB**, loads at startup. The app uses a few dozen icons. |
| Bundled ffmpeg | **6.0** (2023). It has VideoToolbox decode/encode, `alphamerge`, `xfade`, `ass` and `drawtext`. It lacks `scale_vt` (6.1+) and `overlay_videotoolbox` (7.x), which keep frames on the GPU. |
| App size | **557 MB**: Electron 250 MB, **Whisper model 190 MB**, ffmpeg 44 MB, app.asar 51 MB (your own `src/` is about 6 MB), sharp/libvips 18 MB. |
| Export, explainer 11:00, 1080p source | 6:43, 1.64× real time. Per frame: draw 28 ms, capture 10 ms, seek 6 ms. |
| Export, explainer 11:00, **Retina 2940×1912** source | **13:23, 0.82× real time**. Per frame: draw 70 ms, seek 20 ms. |
| Same explainer done fully in ffmpeg (fix R1, benchmark) | **2 min 7 s, 5.2× real time** (6.3× faster than today), same Mac and same files |

### 14.2 Exports: what to build, best value first

| # | Technique | Gain | Effort / risk |
|---|---|---|---|
| X1 | **Graphics as ffmpeg overlays.** Camera circle via mask + `alphamerge`. Titles, captions and callouts are drawn **once** per change as transparent PNG/WebM and laid on with `overlay`; crossfades use `xfade`. The browser window only draws what ffmpeg can't. | Measured above. Most projects then never touch the slow path | M. Moving-graphics animations need a short transparent WebM per element |
| X2 | **Proxies with short keyframe spacing** (1080p, 1 s GOP) made in the background for anything over 1080p or with sparse keyframes | Seek cost scales with keyframe distance, and Retina decode is 2.7× the pixels. Helps preview **and** export | S. Uses the existing edit-copy queue |
| X3 | **Smart copy.** Untouched stretches are stream-copied, and only the GOP around each cut is re-encoded (the LosslessCut "smart cut" approach) | A trimmed recording exports in seconds | M. Codec and profile must match for joining |
| X4 | **Update the bundled ffmpeg to 7.x/8.x** for `scale_vt` and `overlay_videotoolbox`, keeping frames on the GPU from decode through scale/overlay to encode. On Windows: `d3d11va` decode with NVENC/QSV/AMF encode, chosen by detection with a software fallback | Lower CPU and faster 4K | S to M. Check colour on HDR (FFmpeg ticket #10884) |
| X5 | **WebCodecs compositor in a worker** (VideoDecoder → OffscreenCanvas/WebGL → VideoEncoder) for whatever must still be drawn, replacing `capturePage` and the BGRA pipe | Descript reports **2 to 3× faster 4K exports** from this move | L. Titles have to be drawn on canvas, not as HTML/CSS |
| X6 | **Robustness:** `powerSaveBlocker` during export; retry a slow frame once; resume from finished pieces; run ffmpeg jobs in a `utilityProcess` so a crash can't take the window down | No lost 15-minute exports | S |
| X7 | **ETA by measured cost per piece type** (copy / ffmpeg / window), from ffmpeg `-progress` | The "time left" figure becomes honest | S |

X5 is the long-term direction, because the same engine can then drive the preview, as Descript did. X1 to X3 bring most of the gain without a rewrite.

### 14.3 Smooth preview and timeline

| # | Technique | Fixes |
|---|---|---|
| P1 | **Two pooled `<video>` elements.** The next clip is loaded and seeked in the hidden one, then swapped at the cut, instead of changing `src`. | The 66 ms hitch at cuts and the dissolve freeze (T-3, T-4) |
| P2 | **`requestVideoFrameCallback`**, using `mediaTime` for sync and `presentedFrames` to detect drops; overlays are drawn on the frame callback | Preview showing cut footage and audio drift (T-1, T-2) |
| P3 | **Proxies (X2)** for preview playback and scrubbing | Retina scrubbing |
| P4 | **Timeline drawn on canvas** (or virtualised DOM, so only visible clips exist). Thumbnails and waveform peaks are made in a worker and cached on disk per file. | Timeline smoothness and long-project lag (T-20) |
| P5 | **Web Audio scheduling** for music and narration, with video following the audio clock | Detached-audio sync |

### 14.4 Startup and responsiveness

| # | Change | Gain |
|---|---|---|
| A1 | **Bundle with esbuild**: one minified renderer bundle, dead versioned files removed, panels code-split with dynamic `import()` | Fewer, smaller scripts at start. The Electron guide's top advice. |
| A2 | **Icons: only the ones used** (tree-shaken Lucide) | -470 KB parsed at every start |
| A3 | **Show the window on `ready-to-show`** with a drawn skeleton; load projects, music library and AI settings after first paint | It feels instant |
| A4 | **Keep the main process free**: no sync fs; probing, edit copies and ffmpeg in a `utilityProcess` | No stalls while importing |
| A5 | **Measure every release**: a startup and export benchmark in CI (the repo already has `bench.cjs`), failing if it gets slower | Speed doesn't regress |
| A6 | **Electron Fuses** (`OnlyLoadAppFromAsar`, asar integrity, `RunAsNode` off) | Security hygiene. Note: the MCP bridge currently uses `ELECTRON_RUN_AS_NODE`, so it must move to a small helper first. |

---

## 15. Keep the app light: Styles downloads on request, everything else stays built in

**Your rule:** only the new **Styles studio** is downloaded, and only when the user asks for it. **Everything else stays inside the app and works offline from the first launch**: speech model, captions, Magic Edit, music, fonts, ffmpeg, tools.

**How the Styles download works**
- The Styles section is always visible. Before download it shows the gallery with **preview loops, which are small and bundled**, plus a card: "Styles studio needs a one-time download · engine X MB + Y GB per style pack · Download / Not now". Nothing heavy ships in the installer.
- **Download engine** fetches the animation engine (a Python environment set up with uv, plus the pipeline code) into the app's data folder.
- **Get this style** fetches each style pack (scripts, prompt templates, LUTs). The Paper collage pack is small, a few hundred KB plus a Python environment; there is no large sample library any more.
- Downloads come from your own GitHub Releases or CDN, with **pinned versions and SHA-256 checks**. They resume after interruption, show progress and space needed, and have Remove buttons in Settings → Styles. The app bundle is never modified, so code signing stays valid.
- Without the download, every other part of the app is unaffected.

**Making the built-in app smaller, with nothing made optional:**
- Load only the icons used, instead of the full 476 KB Lucide set.
- Bundle and minify the 24 startup scripts into one, and remove dead versioned code.
- Audit what fills the 51 MB `app.asar` (your `src/` is ~6 MB) and drop unused dependencies.
- Keep the 190 MB Whisper model bundled as now. It's needed offline for captions and Magic Edit.

---

## 16. Proposed order of work

| Phase | What | Fixes / sections |
|---|---|---|
| **0. Urgent fixes (next patch)** | **Text drag offset** (one CSS rule, section 8b). **Trim recovery**: room after the last clip, auto-scroll while trimming, end handle never under the scrollbar, Start/End/Length fields, "Restore full length", double-click edge to extend. **Plain "Add text"** with full styling. **Export safety**: keep the Mac awake, retry slow frames, log every failure. | 8, 8b, 10.1, 9.2, 11 |
| A. First run | Developer ID signing + notarisation; permission dialog with Quit & Reopen; DMG background; turn off debug switches in release; consistent recorder copy | I-1…I-7 |
| B. Fast, reliable export | Camera circle and graphics via ffmpeg (measured **6.3× faster**); proxies for Retina recordings; smart copy; newer ffmpeg; resume after failure; honest ETA | 9.3, 14.2 |
| C. Trust the preview | Preview equals export; two pooled video elements; frame-callback sync; audio linking on trim/move; music/voice-over follow trims | T-1…T-4, T-17, T-18, 14.3 |
| D. Timeline feel | Magnetic main track (if you agree); forgiving split + Q/W; ⌘-scroll/pinch zoom centred; skim line; snap guides; duration badge; photo duration; resizable timeline; same lanes everywhere; bigger targets; readable waveform; canvas-drawn timeline | T-5…T-16, T-19, T-21, 10.2 |
| E. New look + context toolbar | Graphite theme, type and spacing from unslop; media-left / inspector-right; context "add" bar vs clip tools like CapCut and Edits; hover previews; new Home | Section 5, 10.2 |
| F. Report a problem | Job logging, crash dumps, Report dialog, upload endpoint + save-as-zip | 11 |
| G. Tools library | Tool registry, JellyKit-style groups (no Career), ⌘K, Recent/Favourites, first ~90 tools | 7 |
| H. Captions, audio, effects | Caption fixes; sound-effects library; filters/LUTs; green screen; flip any clip; freeze frame; replace clip; custom fonts | E-1…E-7, 10.2 |
| I. AI connections | "Add to Claude Code / Codex / **Antigravity**" alongside Claude Desktop; Gemini API provider | 12 |
| J. Styles studio | Paper collage on collage-skill (MIT; chosen in Phase J); gallery, questions, plan checkpoint, review room with timestamp notes and drawings, versions; MCP route first, API route second; downloaded only on request | 13, 15 |
| **0b. Consistency (with Phase 0)** | Audio clip click (PM-1), wrong labels (PM-4), then one Audio inspector and one Video inspector (PM-2, PM-3) | 17 |
| L. Inspector, navigation, transitions | Card inspector, one left rail, track heights, new transitions set, effects track, editor search | 17.3-17.5 |
| K. Startup and size | One bundled renderer script, lazy panels, used icons only, `ready-to-show`, utilityProcess for ffmpeg, benchmark in CI | 14.4, 15 |

**Decisions for you:**
1. Buy an Apple Developer ID now (fixes the biggest first-run problems), or ship the DMG instructions first?
2. Go with the layout change in section 5 (media left, inspector right, context toolbar)?
3. Should the timeline be magnetic like CapCut (main track never has gaps) with linked overlays, or keep free placement?
4. Which section 7 tools are in the next release (my suggestion: the "Next build" wave)?
5. Where should problem reports go: an upload endpoint (recommended) or save-as-zip + email only?
6. Styles: first pack on collage-skill + HyperFrames (free, local), with GSAP swapped for Anime.js; vox-director later as a paid AI variant? (section 13.2b)
7. Do you have (or want) an Atlas Cloud key to test vox-director end to end, or should I first add a Google/OpenAI provider so it works with a key you may already have?

**Housekeeping:**
- Screenshots are in `qa-round-4/`. Test files are in `../test-media/`, outside the repo, about 1.7 GB including the 11-minute sources.
- QA exports are in `~/Movies/Video Catter/`: "QA explainer 11min.mp4" (710 MB) and "QA retina explainer 11min.mp4" (486 MB).
- My test projects are still in the app: talk_1080p ×3, long_10min, explainer_screen_11min ×2 and retina_screen_11min. Your "Recording-1795443079960" was only read, never changed.
- The connector was switched on for the test and is off again.
- In **Edits** I created "New project 1" (talk_1080p.mp4 + music.mp3) and moved its windows onto the built-in display. Delete the project in Edits if you don't want it.

## 17. Product audit: consistency, placement, transitions (your request)

I tested this in the installed app with a project that has 3 main clips (video, photo, iPhone HEVC), one video layer, a detached clip audio, music, a voice-over and a title. I opened every panel and recorded what each one offers. I then did the same in **Edits** (installed on this Mac: same media, clicking through its inspector and panels) and compared both with CapCut desktop research (sources are in the research notes; anything that only one blog claims is marked unverified there).

### 17.1 Audio: four kinds of audio, four different sets of options (confirmed)

| Option | Music | Voice-over | Clip audio (on V1) | Detached clip audio | Edits (any audio) | CapCut (any audio) |
|---|---|---|---|---|---|---|
| Volume | Global slider for all music | Global slider for all voice | Per clip | Per clip | Per clip (dB) | Per clip |
| Fade in / out | No | No | Yes | Yes | Yes | Yes |
| Reduce noise | Global checkbox | Global checkbox | No | No | Per clip, 0-100 % | Per clip |
| Balance / normalise | Global checkbox | Global checkbox | No | No | n/a | Per clip ("Normalize loudness") |
| Enhance voice | No | No | No | No | Per clip, 0-100 % | Per clip |
| Duck under voice | Global checkbox | n/a | No | No | n/a | n/a |
| Speed | No | No | Via clip speed | No | Yes (on audio too) | Yes |
| Audio effects | No | No | No | No | Audio FX (video clips) | Voice changer |
| Cut silences | No | No | No | No | Yes (Utilities) | n/a |

Results:
- **Detached audio shows only Volume, Fade in, Fade out and Remove** (`qa-round-4/18-detached-audio-panel.png`). Music and voice-over get a global "Audio" page instead of a per-clip panel, and the noise/levels checkboxes there apply to the whole project, not the clip you clicked.
- The old Audio page code still carries the text "settings demo, no audio playback" (`editor.js` line 69). It is **not shown** in the current app (checked), but it should be deleted with the old panel.
- **New bug: clicking the middle of an audio clip does not select it.** The amber volume line is a 10 px strip across the middle third of the 30 px block (block y 707-737, strip y 714-724). Pressing on it starts a volume drag and stops the click, so the panel stays on whatever was selected before. Clicking at y 731 (under the line) opens the "Audio clip" panel straight away. This is why it looked as if detached audio couldn't be selected. Fix: a press that doesn't move should select the clip; only a vertical drag changes volume; show the strip only on hover or when the clip is selected (that is how Edits and CapCut behave).
- **Fix: one Audio inspector for every audio item.** Music, voice-over, detached audio, audio inside a video clip, a video layer's audio, sound effects. The same three tabs everywhere, like Edits:
  - **Basics:** Volume (dB, keyframable), Fade in, Fade out, Speed with "keep pitch".
  - **Clean up:** Reduce noise (amount), Enhance voice (amount), Even out loudness (normalise to -14 LUFS for social), Cut silences.
  - **Mix:** "Lower when someone talks" (ducking) per clip, Voice effects (later), Beat markers (later).
  - Project-wide controls stay on the Audio tab as "Apply to all music" / "Apply to all voice" shortcuts that write into each clip, not as a separate hidden setting.

### 17.2 Video: main clip, video layer and photo each offer different options (confirmed)

| Option | Main clip (V1) | Video layer (picture-in-picture) | Photo | Edits video | CapCut video |
|---|---|---|---|---|---|
| Position / scale / rotation / opacity | Yes (keyframe diamonds) | Size, X, Y, opacity; **no rotation** | Yes | Yes + align buttons | Yes |
| Crop | Yes | No | Yes | Yes | Yes |
| Shape / border / shadow | No | Circle, rounded, border, shadow | No | Mask | Mask, stroke |
| Flip | No | Left-right only | No | Both | Both |
| Speed | Yes (presets + ramps) | **No** | n/a | Yes + curves | Yes + curves |
| Colour | Exposure, contrast, saturation, warmth | **Inside the layer panel, separately** | Yes | Adjust, white balance, HSL, wheels, Auto | Basic, HSL, curves |
| Animation in | Slow zoom, Slide in, Pop in, Zoom in here | **No** | Same as clip | Effects "In and out" | In / Out / Combo |
| Audio | Volume + fades | Separate linked audio clip | n/a | Sound card in the same inspector | Same |
| Fades (picture) | Yes | Yes | Yes | via transitions | via animation |

Also seen:
- **The legacy clip panel (`panelV6`) still has its own "Animation" select (None / Gentle zoom / Fade in)** next to the 0.15 animation buttons. Two systems for the same thing.
- **The video-layer panel shows "Back to Audio"**, and the colour page reached from it shows both "Back to Clip" and "Back to Audio". The back label comes from the last tab, not from where you came from.
- **Fix: one Video inspector for every visual item**, with the same sections in the same order. Extras appear only when they apply (for example Shape only on layers, Duration on photos):
  1. **Transform**: position, scale, rotation, opacity, align buttons, flip both ways, crop.
  2. **Speed**: presets, ramps, keep pitch.
  3. **Colour**: Auto, then the four sliders, then "More" (white balance, HSL).
  4. **Animation**: In, Out, Loop, each with a duration.
  5. **Style**: shape, border, shadow, mask (layers and main clip alike).
  6. **Audio**: the same Audio inspector as 17.1, as a section, not a separate panel.

### 17.3 Placement and look (seen in the app, `qa-round-4/17-editor-overview-inspector-scroll.png`)

| # | Issue | Why it matters | Suggestion |
|---|---|---|---|
| P-1 | The clip inspector is one long scroll. Transform alone fills the whole visible height, so Audio, Speed and Colour are 3-4 screens down, or hidden behind "Change" buttons. | Beginners never find speed or volume. | Collapsible cards like Edits (Transform, Sound, Speed, Opacity, Mask, Adjust), each with tabs inside. Open the card that matches what was clicked (clicking audio opens Sound). |
| P-2 | Each slider has its label, the slider and a number box on three separate lines. | Uses 3× the height of Edits. | Put label, value and slider on one row; the value is editable in place. |
| P-3 | The left rail has 9 icons with no labels, and the top bar repeats the same areas as tabs (Main, Text & graphics, Captions, Audio, Effects, Transitions). | Two navigations for one job; "Main" means nothing to a new user. | Keep one labelled left rail, like Edits: Media, Audio, Text, Captions, Voice-over, Effects, Transitions, Filters, Adjust, Sound FX. Labels show when the window is wide, and as tooltips when it is narrow. |
| P-4 | The player bar has "Canvas", "16:9 · Fit" and a "Fit" dropdown side by side, and five unlabelled icons on the right. | Three controls for one setting; the icons need guessing. | One "16:9 ▾" chip that opens the canvas menu. Icons get tooltips with shortcuts; rarely used ones move into a "…" menu. |
| P-5 | The timeline is about 480 px tall with 5 tracks, so A2 is cut off and the voice-over row is hidden until you scroll. | You can't see your whole edit. | Track height presets (S/M/L) plus a draggable divider; audio rows thinner than video. |
| P-6 | The clip name and amber volume line sit on top of the waveform. | Hard to read, and the line steals clicks (17.1). | Name at top-left on a small chip; volume line only on hover or selection. |
| P-7 | Inspector colour, transform and audio settings use different control styles (checkbox list, sliders, buttons). | Looks assembled rather than designed. | One control set: segmented tabs, one-row sliders, toggles at the card header (Edits' Sound card has a toggle in its header). |
| P-8 | There's no tool search inside the editor. Edits has a "Search tools" box at the top of the inspector. | Power users jump straight to "speed", "noise", "glitch". | Reuse the top-bar search (already there) to search editor actions too: type "noise" and it opens Clean up for the selected clip. |
| P-9 | Every panel lacks favourites and recents. Edits has Saved / Recent / All on transitions and effects. | Creators reuse the same 3 transitions. | Add a bookmark star and a Recent tab to Transitions, Effects, Titles and Captions styles. |

**Simple for beginners, deep for power users:** each card shows 2-4 main controls with sensible defaults. "More" opens the rest (keyframes, HSL, curves, exact numbers). The "Auto" buttons (colour auto, audio clean-up auto) are the first thing a beginner sees. Keyboard shortcuts appear in tooltips.

### 17.4 Transitions: keep the best, cut the dull ones, add trendy ones

**Today:** 18 transitions, all built from CSS moves and fades with no motion blur, flash, glitch or easing curve (`engines/editor-model-v5.js` `transforms()`). 12 of the 18 are the same three moves in four directions (slide, push, wipe × left/right/up/down).

**Edits has 51** (counted in the app): Dissolve, Zoom, Fade, Reveal, Flicker, Pan up/down/left/right, Zoom out, Blur, Shake, Flare, Wipe up/down/left/right, Clock wipe, Circle in/out, Exposure, Zoom shake, Spin, Swirl, Slide up/down/left/right, Slide bounce, Zoom bounce, Horizontal/Vertical stretch, Zoom ripple, In and out, Pan around, Cube, Scanner vertical/horizontal, Rotate warp, Ripple, Quick pan, Datamosh, Light wipe, Oval in/out, Pixel, Slideshow, Checkerboard, Blink, Morph, Ishift. Each preview plays on real footage, with Saved / Recent tabs.

**CapCut** groups them into Trending, Basic, Camera, Overlay, Light effect, Glitch, Blur, Distortion, Slide, Split, Mask and Social media. The ones tutorials use most for viral edits are White flash, Pull in/out, Zoom shake, Glitch/RGB split, Whip pan (swipe with motion blur), Spin, Blur, Pixelate and Strobe, usually 0.2-0.5 s.

**Proposed set: 16, in 4 groups** (direction is a setting on the transition, not 4 separate tiles):

| Group | Keep / add | Transition | How it looks |
|---|---|---|---|
| Basic | Keep | **Cut** | None |
| Basic | Keep | **Dissolve** | Cross fade |
| Basic | Keep | **Dip to black / white** (one tile, colour setting) | Fade through colour |
| Basic | Add | **Flash** | 2-3 frame white flash with exposure burst; the most-used CapCut transition |
| Motion | Merge | **Slide** (direction setting; push on/off) | Replaces 8 slide/push tiles; add motion blur and an ease-out |
| Motion | Add | **Whip pan** (direction setting) | Fast slide with heavy directional blur; the "swipe" in every viral edit |
| Motion | Add | **Zoom punch** (in / out) | Scale 1→1.3 with radial blur, cut at the peak; replaces Zoom in / Zoom out |
| Motion | Add | **Spin** | 90-180° rotation with blur |
| Motion | Add | **Shake** | Short camera jolt on the cut; pairs with beat cuts |
| Glitch | Add | **Glitch** | RGB channel split, horizontal slice offsets, 4-8 frames |
| Glitch | Add | **Pixelate** | Mosaic out, mosaic in |
| Glitch | Add | **Datamosh-lite** | Smear/blend of the old frame into the new one (the Edits name, our own look) |
| Light | Add | **Light leak / film burn** | Warm overlay that peaks at the cut |
| Light | Add | **Blur** | Gaussian blur out and in |
| Shape | Merge | **Wipe** (direction setting, soft edge) | Replaces 4 wipe tiles |
| Shape | Add | **Circle reveal** | Iris in/out; good for tutorials and reveals |

**Removed or merged:**
- the 12 directional tiles (Slide/Push/Wipe × 4) become 2 tiles with a direction setting;
- "Zoom in / Zoom out" are replaced by Zoom punch;
- "Fade through white" merges into Dip to colour.

That takes it from 18 tiles to 16 tiles with roughly 3× the range.

**How to build them so preview equals export:**
- **Filters on the existing layers:** Flash, Blur, Whip pan and Zoom punch only need CSS filters (`blur()`, `brightness()`) plus an eased progress value on top of today's `transforms()`. The export window draws the same page, so they appear in both. Small change.
- **One WebGL pass:** Glitch, Pixelate, Datamosh-lite, Light leak and Circle reveal need a small shader on a canvas between the outgoing and incoming frames. That is about 6 tiny fragment shaders, in the style of the open-source GL Transitions set, which is MIT-licensed and has glitch, pixelize, burn and circle equivalents. The canvas is part of the page, so export keeps matching.
- **Easing:** every transition gets an ease-in-out curve. Linear movement is the main reason the current ones feel cheap.
- **Panel:**
  - Previews loop on a sample clip, like Edits.
  - Hovering previews the transition on your own cut.
  - Bookmark star, Recent tab, and search.
  - Default duration 0.4 s, range 0.1-2 s.
  - "Apply to all" stays.
  - A "Random from favourites" option for montage edits.
- **Export speed:** transitions are short "hard" ranges, so the fast direct-ffmpeg path (section 9) still covers everything between them.

### 17.5 Effects worth adding (CapCut and Edits both lead with these)

1. **Camera:** Shake, Zoom pulse on beat, Slow push-in.
2. **Retro/glitch:** RGB split, VHS, film grain, light leak.
3. **Light:** flash/strobe, glow, lens flare.
4. **Body/subject:** a blur-background or spotlight that follows the person (we already have tracking blur, so reuse that tracker).
5. **Stylise:** black-and-white pop, colour pop, cinematic bars.

Put them on their own effect track, where they cover every clip below and are trimmed like a clip (CapCut's model), or on a single clip. Edits groups them into For you / In and out / Motion / Styles / Outlines, which is a good model for our tabs.

### 17.6 Edits MCP (checked)

Edits has a built-in automation server: Settings → Automation → "Enable Automation Server", port 19501, endpoint `http://127.0.0.1:19501/mcp`. It has an access token with Copy / Regenerate, and one-click "Connect an AI client" buttons for **Claude Code**, **Codex** and **Muse Code** that copy a ready-to-paste command (`claude mcp add --transport http --scope user edits …`). Without the token it answers "unauthorized" with plain instructions for the AI on where the user finds the token.

I did not use the token, because it was only visible on screen and you hadn't given it to me. If you paste it, I can list its tools and compare them one by one with ours.

**What to copy for Video Catter (adds to section 12):**
- a **streamable HTTP endpoint** next to the stdio bridge, so Claude Code, Codex and Antigravity can connect with one URL;
- a **"Connect an AI client" list with one Copy button per client**;
- **token Copy / Regenerate**;
- a helpful "unauthorized" message that tells the AI what to ask the user for.

### 17.7 Fix list from this audit (added to the order of work)

| ID | Fix | Size |
|---|---|---|
| PM-1 | Press on an audio clip selects it; volume line only drags vertically and only shows on hover or selection | Small |
| PM-2 | One Audio inspector for all audio (music, voice-over, detached, in-clip, layer audio): Basics / Clean up / Mix; per-clip noise, enhance, normalise, ducking, speed | Medium |
| PM-3 | One Video inspector for main clip, layer and photo: Transform, Speed, Colour, Animation, Style, Audio; remove the legacy `panelV6` animation select | Medium |
| PM-4 | Fix the "Back to …" labels to point where you came from; delete the old Audio page code | Small |
| PM-5 | Inspector as collapsible cards with one-row sliders; open the card that matches what was clicked | Medium |
| PM-6 | One labelled left rail; drop the duplicate top tabs; one canvas chip in the player bar | Medium |
| PM-7 | Timeline track heights and a draggable divider | Small |
| PM-8 | Transitions: the 16-transition set, easing, direction settings, WebGL pass, favourites/recent/search, looping previews | Medium-large |
| PM-9 | Effects track plus the first 10 effects | Large |
| PM-10 | Editor actions in the search box | Small |
| PM-11 | HTTP MCP endpoint + "Connect an AI client" copy buttons (Claude Code, Codex, Antigravity) | Small-medium |

## 18. Fixes made (branch `round4-fixes`, 2026-12-05)

Each fix was tested in a Dev build (`tools/build.py`, its own data folder) with the 11-minute explainer used in this report. Nothing is committed yet.

| # | Fix | What changed | Checked in the app |
|---|---|---|---|
| 1 | **Text drag offset** (8b) | The "press" effect no longer applies to layers on the preview (`design-v22.css`). | Same drag as section 8b: the grabbed point stays under the pointer (**0 px** off; was +152 px, +35 px). |
| 2 | **Trim recovery** (8) | **Real root cause found while fixing:** the filmstrip pictures inside a clip are images, and the browser started dragging the image after a few pixels, which silently ended the trim. That, not only the narrow window, is why each drag gave back about 4.5 s. Images on the timeline can no longer be dragged. Also added: empty room after the last clip (ruler continues into it); auto-scroll while trimming at a steady scale; a faded strip showing the unused footage; a tip "2:32.1 · +8:27.8 available"; press an edge twice to extend to the full recording; Clip panel **Start / End / Length** fields and **Restore full length**; the same item on right-click; the scrollbar can no longer cover the end handle; a note after trimming over half of a clip longer than 2 minutes. | 11:00 trimmed to 2:03, then one drag held at the edge brought it back to 7:51 (before: about 4.5 s per drag). Pressing the edge twice restored 11:00, and one ⌘Z undid it. Typing End 2:00 and Start 15 gave 0:15–2:00. Restore full length from the right-click menu worked. The camera circle followed. |
| 3 | **Add text** (10.1) | A plain-text preset (white, soft shadow, fades in and out). **Add text** is first in Text & graphics, and **T** adds it at the playhead for 3 s with the words selected, ready to type. New **Text style** controls for every text layer: stroke colour and width, letter spacing, line height, opacity; plain text also gets box padding and corners (the box is the existing panel colour). **Save as my style** puts the style at the top of Text & graphics (right-click a style to remove it). Templates stay below as "Styled titles". | T added "Your text" on its own Text track and typing replaced it. Stroke, spacing, box colour, rounded corners and 85% opacity all rendered. A saved style re-applied every setting to new text. |
| 4 | **Export safety** (9.2, 11) | The Mac stays awake during every export (`powerSaveBlocker`). A frame that stops responding is tried twice more, in every export window, before the export stops. Every failed or cancelled export is written to `diagnostics.log` with the frame, format, size, length and elapsed time; retries are logged and counted in `export-timing`. | Export with one frame forced to hang (a Dev-only setting): it retried and finished (180 frames, 1 retry logged). Before the change the same test failed at frame 40, and that failure is now in the log. macOS showed the app holding a "no idle sleep" assertion while exporting. |
| 5 | **Audio clip click** (PM-1) | Pressing the volume line also selects its clip. The line can only be grabbed on a hovered or selected clip and is hidden otherwise (faint when the volume isn't 100%). | Clicking the middle of an audio clip, right on the line, now selects it and opens its panel. |
| 6 | **Back labels** (PM-4) | A panel opened from another panel goes back to that panel. One opened from the timeline goes back to its natural tab (video to Main, sound to Audio) instead of the last tab used. The "settings demo" text is removed from the old Audio page code; the rest of that code goes with PM-2. | Video layer after visiting Audio: "Back to Main" (was "Back to Audio"). Clip → Colour: "Back to Clip", then "Back to Main". |
| 7 | **One Audio inspector** (PM-2) | Clicking any sound opens one inspector, titled for what it is (Music, Narration, Clip sound, Layer sound, Detached sound, Audio clip), with three tabs. **Basics:** volume 0-200% with a dB readout, fades, and speed for audio clips (keeps the pitch; clip sound follows the clip). **Clean up:** reduce noise %, enhance voice %, even out loudness, now per sound instead of one switch for the whole project. **Mix:** "Lower when someone talks" on any music or extra sound. The Audio tab switches now set every voice or music sound at once and say so. Preview and export use the same per-sound settings; the audio preview refreshes when they change. | Music clip and the video's own sound each opened the right inspector with all three tabs. Settings were stored on the clip; 1.5x speed shortened a 30.0 s song to 20.0 s. An 8 s export with clean-up on finished in 7 s with no errors, at -14.8 LUFS against -16.0 LUFS with clean-up off. Found and fixed during testing: an old panel rule deleted every paragraph, which hid the inspector notes. Not yet checked by ear. |
| 8 | **One Video inspector** (PM-3) | A clip, a photo and a video layer now open one inspector with a tab strip in the same order: **Transform, Speed, Colour, Animation, Style, Audio**, showing only the tabs that apply (clip: Transform, Speed, Colour, Animation, Audio; photo: Transform, Colour, Animation; video layer: Transform, Style, Audio). Speed and Colour are tabs instead of pages behind "Change" buttons, and the Audio tab is the PM-2 Audio inspector inside the clip or layer. Clicking a clip's sound on the timeline opens the clip on its Audio tab; clicking its picture goes back to Transform. Moving between tabs keeps "Back to Main". Photos get a **Duration** field. The old `panelV6` Animation select (None / Gentle zoom / Fade in) is deleted. | Clip: all five tabs showed the right controls; Speed and Colour kept the title "Clip" and "Back to Main". The clip panel went from one 1,868 px column to tabs of 430-930 px. Camera layer: Transform and Style, and changing the shape kept the Style tab open. A layer made from a clip with sound showed an Audio tab. Photo: three tabs, Duration 5 s to 8 s, ⌘Z undid it. |
| 9 | **Photos stuck at 5 seconds** (found while testing PM-3) | Dragging a photo's end edge could not make it longer than 5 s, because the photo's 5-second starting length was stored as its maximum, and export refused a photo longer than that ("Invalid clip range"). A photo's end edge is now never capped, its stored length grows with it, and export accepts it. | Dragging the photo's edge: 5.0 s to 7.9 s (before: stayed at 5.0 s); undo and redo worked. A 6 s video plus the 7.9 s photo exported to 13.9 s, and the frame at 13.5 s is the photo. |
| 10 | **Screen Recording dead end** (I-2) | The recorder's permission box now has numbered steps (Open System Settings, switch on Video Catter or add it with +, Quit & Reopen) and a real **Quit & Reopen** button that restarts the app. Open System Settings first asks macOS for the screen, so the app is listed. The box re-checks when the window comes back into focus; if access was just switched on, it shows only the Quit & Reopen step. The window grows to fit the box instead of cutting off the last options, and the empty sources area says why it is empty. | Seen in the Dev build while access was denied (screenshot). Quit & Reopen restarted the app (new process, editor back). The window grew from 604 px to fit 809 px of content. Not yet checked: whether macOS adds the app to the list on a Mac that has never been asked. That needs a clean Mac or resetting the Dev app's permission, which I left to you. |
| 11 | **Debug switches in release** (I-7) | Release builds now switch off Electron's NODE_OPTIONS and `--inspect` fuses and turn on the app.asar check (`tools/build.py`, also on the Dev build with `--harden`). A release build started with `--remote-debugging-port` or `--inspect` restarts itself without them. Run-as-Node stays on, because the Claude connector bridge needs it. | Hardened Dev build: the app starts with the asar check on. `--inspect` on the app opened no port. With release rules, `--remote-debugging-port` opened no port and the app restarted and kept running. NODE_OPTIONS injection was ignored. The bridge still ran with ELECTRON_RUN_AS_NODE. Not tested: running the app after altering app.asar. |
| 12 | **DMG guidance** (I-4) | `build.py --dmg` now adds a background: "Drag Video Catter into Applications" with an arrow and, while the app is unsigned, "Opening it the first time" steps (Done, Privacy & Security, Open Anyway). A Developer ID build gets the background without that note. Finder sets the window: app on the left, Applications on the right, 96 px icons. The image is drawn by `tools/dmg_background.swift`. | Background images checked. The DMG builds and contains the background. **The window layout was not applied here:** Finder needs permission for Terminal to control it, and that prompt was not answered, so the build fell back to a plain window. Allow it once (System Settings > Privacy & Security > Automation) and rebuild. |
| 13 | **Recorder wording** (I-5, I-6) | The recorder title is now "Record" (was "Record something clear"). "Capture sources could not be loaded." is now "Couldn't list your screens and windows. Click Refresh to try again." The Record page now calls it "Mac sound", the same as the recorder's tick box. | Seen in the recorder window. |
| 14 | **Slow export with a camera circle** (R1, X1) | A video layer that stays still (no keyframes, full opacity, one fixed shape) is now drawn by ffmpeg: it crops and scales the clip, cuts the circle with a soft-edged mask and lays it over the footage. The browser draws the border, shadow and other graphics once per stretch, not once per frame. Moving, faded or keyframed camera layers still use the old path. | 11-minute explainer: 1080p export 6:43 before, 80.6 s now (5.0x); Retina source 13:23 before, 91.8 s now (8.7x). Output is 11:00.03 with sound; the camera stays in sync at 600 s. The check frame against the full browser render is 31.0 to 31.3 dB; the circle may sit up to 1 px off. |
| 15 | **Start over after a failure** (R7) | Finished parts of an export are kept in `render-resume`. Exporting again with the same edit and settings continues from there; the error message says so. Changing the edit or settings starts fresh. Leftovers older than 3 days are removed; a finished export removes its own. | Cancelled at 40 s, then exported again: 10,805 of 19,801 frames were reused and the second run took 41 s instead of about 80 s. |
| 16 | **ETA jumped around** (X7) | The time left is worked out from each kind of part's own speed once it has done at least a second of frames, so it no longer starts at hours or swings. | Samples during a run: "0:54 left" at 1.5 s, then 0:32, 0:28, 0:23 ... 0:01 at 33.8 s; the run ended at 34 s. |
| 17 | **Cancel took up to 26 s** | Cancel now stops every running ffmpeg part within a quarter of a second and reports "Export cancelled." | Cancelled at 40 s: the export stopped at 41.3 s. |
| 18 | **Preview played footage you cut out** (T-1) | The preview player now notices any jump in the source position, however small, and seeks at once. Small drift during normal playback is still left alone, and a slow start is closed by playing up to 8% faster, so playback doesn't stall. | Clip cut by 0.12 s: the preview now lands on the new source position at the cut (error 0.00 s; before, it kept playing the removed 0.12 s and stayed behind). No frame showed cut footage across 4 cuts. |
| 19 | **Hitch at every change of file** (T-4) | A second, hidden player loads the next clip about 2.5 s before the cut, starts it just before the cut, and the two swap at the cut. This also covers cuts within the same file. | Before: a 100 to 167 ms freeze at each change of file and 83 ms at a same-file cut, then 0.17 s behind for the rest of the clip. After: no gap longer than the source's own frame spacing (50 ms at 25 fps), within 0.05 s of the timeline from the first frame. Paused scrubbing after swaps: one visible player, right file, exact frame at 13 positions. Colour settings carry over to the swapped player. |
| 20 | **Transitions stuttered** (T-3) | Both sides of a transition are loaded before it starts and play instead of being paused and re-seeked every frame. | 1 s dissolve: 60 frames drawn in 1 s (was about 18 fps with a 317 ms freeze); each side within 0.02 s of where it should be. Export of the same project is unchanged (12.90 s for a 12.88 s timeline, sound included). |
| 21 | **Preview went blank after import (new)** | Found while testing: when the app finishes the "edit copy" of an imported video, it switches the file behind the same address, and a player mid-stream failed ("could not open"), staying blank until the project was reopened. The app now tells the page when a copy is ready, and every player of that file reloads at its current time. | Reproduced before the fix. After: imported a new file, played straight away; the copy finished after 2 s and playback carried on at the right time with no error. |
| 22 | **Detached sound out of sync after a trim** (T-2) | A clip's detached sound, and a layer's own sound, are now trimmed, moved and reordered with their footage, and removed with it. In the sound's inspector, "Stays in sync with its clip" can be switched off to keep it where it is. Imported sound slides as before. | Detached the sound of a clip and trimmed 9.95 s off its start with the handle: the sound now starts at source 9.95 s with the same length (before: it stayed at 0 s, 10 s out of sync). The trim end, reorder, duplicate and delete cases were checked in a unit test. The switch was checked in the inspector. |
| 23 | **Music and narration ignored trims** (T-17) | Music and narration now move with the footage they start on for every edit, including trim, duplicate and paste, not only delete, insert and reorder. | Narration that started 2.68 s into the second clip stayed 2.68 s into it after two trims of the first clip (20 s to 10.05 s to 7.45 s). |
| 24 | **Trim handle ignored locks and could not be cancelled** (T-18) | Items on a locked track now stay where they are when footage is trimmed, moved or removed, for every edit. Esc, switching apps or a cancelled pointer during a trim puts the clip back ("Trim cancelled."). | With the titles track locked, a title stayed at 5.7 s through a trim while the detached sound followed. Esc and an app switch mid-drag both restored the clip; a normal release still trims. |
| 25 | **Split needed a selection and refused near edges** (T-6, T-7) | S (or ⌘B) with nothing selected splits the main clip under the playhead. A split may now leave a piece as short as one frame (was 0.25 s). ⇧⌘B splits everything under the playhead. | Key presses in the app. S with nothing selected split at 1.0 s. A split 0.05 s from a clip edge worked, and the export of that project matched the timeline (10.93 s). ⇧⌘B split a clip and a title together. |
| 26 | **Q / W** (new) | Q deletes the part of the clip before the playhead and W the part after it; the gap closes and everything after follows. | Q at 0.5 s and W at 1.0 s trimmed the clip as expected; the message says how much was deleted, with ⌘Z to undo. |
| 27 | **Zoom lost the playhead; no ⌘-scroll or pinch** (T-8, T-9) | The slider and + / − keep the playhead where it is on screen (or bring it to the middle if it was off-screen). ⌘ or Ctrl + scroll and trackpad pinch zoom around the pointer. ⇧Z fits the whole video. | Playhead at 8 s stayed at the same screen position through slider zoom from 1× to 5×. With ⌘-scroll in, pinch in and ⌘-scroll out, the time under the pointer stayed at 4.125 s (±0.003). |
| 28 | **Titles started before the playhead** (T-14) | Titles from the library, T and icons now start exactly at the playhead (library titles used to start 1.6 s earlier, other text 0.3 s earlier). | T at 5.0 s and 6.3 s placed text at 5.0 s and 6.3 s. |
| 29 | **Scrub bar moved in 0.1 s steps** (T-16) | The bar under the preview lands on whole frames. | Code change; dragging the bar is not measured. |
| 30 | **Playhead went to 0:00 after Magic Edit** (T-21) | After removing pauses (and after the restructured Magic Edit), the playhead stays on the same footage. | Unit check: a playhead at 15 s with 4 s of pauses removed before it moves to 11 s; one in the next clip moves the same way. Not run through the full Magic Edit flow. |
| 31 | **Lanes changed with the tab** (T-11) | A lane shows when it has something on it, in every tab (the Effects tab used to add an empty Effects lane). Dropping a title on any lane puts it on a text track at that time. | Lanes listed in all six tabs: the same in each. |
| 32 | **Timeline too short; toast over the lanes** (T-12) | The timeline could already be resized by its top edge, but nothing showed it; the edge now has a visible grip. Messages now show at the top of the preview instead of over the timeline. | Dragged the timeline from 300 to 459 px; the size is remembered. The message showed at the top of the preview. |
| 33 | **Small targets** (T-13) | The transition "+" is 24 px with an invisible 6 px margin that also counts as a hit (was 19 px), and trim handles are 12 px wide (were 8 px). | Seen in the app. |
| 34 | **Unreadable waveform** (T-15) | Bars are scaled to the clip's loudest point (square-root, so quiet speech still shows) at 85% opacity, and the clip name sits on a small dark label. | Screenshot: words and pauses are visible on the speech clip. |
| 35 | **Paste placed things in different places; dragged items pushed neighbours to new tracks** (T-19) | Paste puts everything at the playhead: clips at the nearest clip edge, other items keeping their timing relative to each other. When moved items overlap something, the moved item takes a new track and the neighbour stays put. | Pasted a title at 7 s and a clip at 5 s: the clip went in at the 5.88 s clip edge and the later title moved along with it. The track rule was checked in a unit test. |
| 36 | **Skimming** (new) | A thin line follows the pointer over the timeline. With **Skim** on (next to Snap), the preview shows the frame under the pointer; moving away puts the playhead frame back, and a click moves the playhead. Off by default. | With Skim on, pointing at 7.77 s showed the second file's frame (2.89 s); leaving restored 2 s; clicking moved the playhead to 4.87 s. |
| 37 | **Looked "made by AI": navy everywhere, upper-case labels, mixed type** (section 5) | Dark theme moved to one graphite ramp (page #141415, panels #0f0f10 / #19191b, raised #232325, text #ededed / #a1a1a6) from unslop by Damir Sokolovsky (CC BY 4.0, credited in `design-v23.css`). 181 blue-tinted dark colours across five stylesheets became neutral greys of the same brightness; accents and red/green states were left alone. Headings use weight 500; upper-case labels are now sentence case ("Create", "Everyday tools", "My styles"); timecodes and durations use DM Mono (bundled, OFL) with even-width digits; one motion curve. The file path field in Settings uses the interface font. | Screenshots of Home, Settings and the editor in dark and light. |
| 38 | **Media bin closed when you selected or added something** (T-10, section 5) | The editor now has three columns: the library on the left stays open, the preview is in the middle, and an inspector on the right shows whatever is selected (Close or Esc returns it to a short project summary: canvas, length, number of clips). Switching library tabs keeps the selected item open on the right. The inspector can be resized and remembers its width. | With a clip selected, clicking Add on a source added it as a fifth clip and the library stayed open. All six tabs open in the library; a clip's sound opens the Clip inspector on its Audio tab; the transition button, Speed and Colour open in the inspector; a colour slider still saves (`adjustments.exposure`). Large preview hides both sides. At 1100 × 760 the columns are 240 / 540 / 260 px and the player controls fit on one row. |
| 39 | **No context toolbar** (10.2, P0) | The timeline bar starts with tools for the moment. Nothing selected: Media, Text, Music, Voice-over, Captions. A clip: Speed, Colour, Duplicate, Detach audio (when it has sound). Text: Edit text, Duplicate. A sound or video layer: Duplicate. Split and Delete stay where they were. | Each set appeared for its selection. Text added from the bar opened in the inspector, Edit text put the cursor in the text box, and Duplicate made a copy (it goes right after the original when there is room, otherwise on a new track). |
| 40 | **No hover previews** (10.2, P1) | Hovering a transition plays it at the chosen cut in the player, on a loop. The font list in the text and caption panels shows each name in its own face, and hovering one shows it on the selected text. Nothing is saved or added to undo until you click; moving away puts everything back. | Hovering Cross dissolve played the dissolve around the 2.92 s cut; moving away restored no transition, the playhead at 12.88 s and an unchanged undo list. Hovering DM Serif Display showed the serif on the title (screenshot); leaving restored DM Sans with no undo step; clicking Oswald saved it with one undo step. Hovering effects and title templates is not done. |
| 41 | **Three controls for the canvas** (P-4) | The player bar has one "16:9" chip that opens the canvas settings (the "Canvas" button and the "16:9 · Fit" text are gone); Fit stays. When the preview column is narrower than 700 px, the Fit menu and the less-used view buttons hide (Large preview stays); under 560 px the chip hides too (the inspector's project summary has it). | Seen at 1400 and 1100 px wide. |
| 42 | **Home: glossy hero, slogan, cards that leave gaps** (section 5) | Home starts with a title row and two actions (Record screen, New video), then recent projects in a grid that fills the width and shows only whole rows, then four start cards (Record an explanation, Edit a video, Draft with AI when AI is on, Fix or convert a file), the drop area and your tools. No hero art or slogan. | Screenshots in dark and light: 5 projects in one row at 1400 px, 3 start cards filling the row. |
| 43 | **Clip names unreadable on light theme (new)** | Found while testing: the dark name label added in Phase D sat on light-blue sound blocks with dark text. It is now a light label in light theme. | Checked in light theme: the label is white at 82% with near-black text. Not re-photographed. |
| 44 | **Playback after the layout change** | Checked that the two side panels don't redraw during playback: they change once, when play starts. | Playback measurement, 6 runs with Phase E and 3 runs of a build without it: both show the same first-run stutter after launch and then clean runs (0 frames off in all four clips, longest gap 67 ms after the start). |
| 45 | **No job log** (11.1) | Every export, tool run, import, transcription, tracking, speed change, silence search, AI run, audio preview, relink, storage clean and restore writes one line when it starts and one when it ends, with how long it took. A failure line has the last 30 lines of the error, the frame number when FFmpeg gives one, and a short stack. Each line carries a session id; the first line of a session has the app, macOS and Electron versions, chip, cores and memory. Your home folder is written as `~`. The log rotates at 5 MB and keeps two older files. | Measured: a queued 720p export logged job-start (4 clips, 13 s, MP4, 720p, 30 fps) and job-end (ok, 1758 ms). A tool call that fails logged job-start and job-failed with the error, time and a stack with `~` paths. Session-start line seen with macOS 26.6.0, Apple M5, 16 GB. Rotation not exercised (the log is 16 KB). |
| 46 | **Crashes leave nothing to send** (11.2) | Crash reports are kept on this Mac only (upload is switched off). Crashes of the window or helper processes, and unexpected errors in the main process, are written to the log. | Measured: the crash handler runs and reports upload off. No real crash was caused; a sample dump file was picked up by the report (row 47) and then deleted. |
| 47 | **No way to report a problem** (11.3) | "Report a problem" opens from Help → Report a Problem…, from Settings → About → Support, from the "Report this problem" button on every "Could not complete" message (which fills in the error and ticks "This project"), and from a failed job in the render queue (which fills in the export error). You write what happened and choose what goes in: logs and system details, this project without media, a picture of the window, crash reports, and "Hide file and folder names" (names like Client interview.mp4 become file-1.mp4 everywhere). An optional email. "See what's included" lists every file with its size and shows the report text. Save as file… writes a .zip with a report number (VV-XXXX) where you choose and shows it in Finder. | Measured: all four entry points opened it (Help item clicked through the menu, Settings button with a real click, a forced recorder error, and a failed job added to the render queue for the test and then removed). The queue link was not photographed. Saved a report with everything ticked: report.json, logs, project.json, screenshot.png and the sample crash dump; no home paths anywhere; file names replaced in the message, log and project. Found and fixed while testing: the dialog was wider than the window's dialog box and scrolled sideways. Screenshot taken. |
| 48 | **Where reports go** (11.3, decision 5: B) | After Save as file…, the dialog offers Write email: it opens your mail app with the subject "Video Catter problem report VV-XXXX", the report number, what you wrote, and a line naming the file to drag in (Finder is already showing it; a mail link cannot attach files itself). If `supportEmail` is set in package.json the email is addressed to it; there is none yet, so the To field is empty. Nothing is uploaded; an https `reportEndpoint` would add a Send button later. | Measured with the mail app call caught instead of opened: the link had the subject, report number and message as above. The address path is code only (no `supportEmail` yet). |
| 49 | **Dialogs could open off screen (new)** | Found while testing: on a long, scrolled page (Projects), every dialog was centred on the whole page and could open below the visible area with its buttons cut off. Dialogs now sit over the window. | Measured on Projects scrolled 800 px: the report dialog sat at 38-830 px of an 868 px window, and the saved message at 298-570 px with Write email visible (screenshot). |
| 50 | **One tool list** (7, Phase G) | All tools now come from one list (`tools-registry.js`): name, group, file kinds, options and search words. The side bar, group pages, All tools, the top search, ⌘K, Recent, Favourites and drop-to-suggest are all built from it. Groups follow JellyKit without Career: Create (Video, Audio, Image, PDF, Social) and Everyday tools (Text, Security, Utilities). A tool can sit in more than one group (Fade is in Video and Audio). | Measured in the Dev build: 80 tools shown in 8 groups; the Audio page lists 10 tools including Change speed, Remove pauses and Fade from Video; Back from Fade returns to Audio. |
| 51 | **Finding a tool** (7) | ⌘K opens a search box over any page (arrow keys and Return to open, Esc to close). The top search box uses the same ranking: name matches first. 30 older tools got search words (file formats such as mp4, heic, jpg). | Measured: "pdf" lists the 7 PDF tools first; "mp4" finds Trim, Video compressor and Video format converter; "heic" finds Image converter; "hash" then Return opens the first result. Before the fix "mp4" found nothing. |
| 52 | **Recent and Favourites** (7) | All tools starts with Favourites (star on any tool card) and the last 12 tools used. Both are kept on this Mac. | Measured: starring QR code maker and Even out loudness shows them under Favourites with filled stars, still there after a restart; Recent lists tools in the order used. |
| 53 | **Drop a file, see what you can do** (7) | Adding a file on Home opens "What do you want to do?": Edit in the video editor, plus the tools that fit that kind of file. | Measured with talk_1080p.mp4: the dialog offers the editor and 10 video tools (Crop for Reels, Trim, Remove pauses, Compress to a size ...). |
| 54 | **18 new media tools** (7, Next build) | Crop for Reels & Shorts, Change speed, Remove sound, Rotate or flip, Join videos, Compress to a size, Contact sheet, Remove green screen, Remove pauses, Fade in & out, Even out loudness, Thumbnail maker, Social sizes, Remove photo location (EXIF), Rotate photo, Audio converter, Audio volume, Join audio. All run with FFmpeg or sharp on this Mac. | Measured, 33 of 33 checks pass: speed 2x makes 17.37 s into 8.73 s; 9:16 output is 1080x1920; an 8 MB target gives 7.3 MB; Remove pauses cut 2 pauses (2.7 s); loudness lands at -16.3 LUFS for -16 and -14.9 for -14; +6 dB moves -29.6 to -23.6 LUFS; green screen MOV and WebM have clear corners and a solid centre; EXIF camera, date and GPS are found and removed. In the app, all 17 file tools ran through the real tool page and saved. |
| 55 | **34 instant tools** (7, Next build) | Text (14), Social (4), Security (5) and Utilities (11) tools run inside the window with no file processing: word count, case change, find & replace, sort, dedupe, extract emails/links, compare text, slug, lorem, post length, thread splitter, hashtags, chapters, password, passphrase, strength check, text and file hashes, units, aspect ratio, percent, time zones, dates, QR codes, file size, timecode, stopwatch, colour and random picker. Results can be copied or saved as a file. | Measured: all 34 open; 37 of 37 sample answers correct after fixes (for example SHA-256 of "abc", 100 C = 212 F, 1920x1080 at 1280 wide = 1280x720, 09:00 London = 14:30 Kolkata, 1:00:00 at 25 fps = 1,500 frames). A file hash matches `shasum` and `md5`; a saved QR PNG decodes back to its text with Core Image (7 of 7 QR versions decoded earlier). |
| 56 | **Bugs found while testing (new)** | Time zones: Chromium lists India as Asia/Calcutta, so Kolkata was missing and the tool showed "Invalid time zone"; current names are now used. Strength check rated "password123" Fair; common passwords with numbers on the end are now Weak. Compress-to-size math mixed MB and MiB. Opening a file list with no tool open threw an error. | Measured after the fix: Kolkata selectable and correct; "password123" is Weak, "instantly". |
| 57 | **Captions stay clear of titles** (E-1, Phase H) | When a caption would cover a title or lower third, it moves just above it (or below it if there is no room above). Preview and export use the same rule because the export draws the same page. | Measured: with a lower third at 86% height the caption's bottom is at 367 px and the title's top at 374 px (no overlap) in the preview; the exported 9:16 frame shows the same order. |
| 58 | **Non-speech tags removed** (E-2) | Whisper tags such as "(Bell)", "[Music]", "*laughs*" and the music note are dropped from captions. A line that is only a tag shows nothing; it is also left out of burned-in and separate .srt captions. | Measured: "(Bell)" at 6-8 s shows no caption in the preview and none in the export at 3.5 s; `transcript_test` passes with sample lines for each tag kind. |
| 59 | **Missing words and odd line breaks** (E-3) | Words Whisper leaves out of the word timings (such as "5") are put back with timing taken from their neighbours. Short joining words at the end of a line (a, the, to, of ...) move to the next line when the gap is 0.35 s or less. | Measured on the sample transcript: "5" is restored in place; "a" moves to the next line so the phrase stays together. |
| 60 | **Pause length for Magic Edit** (E-4) | Magic Edit has a Pause length choice: 0.7, 1 (default), 1.5 or 2 s and longer. The choice is remembered. Each cut leaves 0.15 s at both ends so breaths stay. | Measured on a test tone with gaps of 0.6, 0.9, 1.3 and 2.2 s: 0.7 s finds 3 gaps (the 0.9 s one included), 1 s finds 2 (0.9 s kept), 1.5 and 2 s find only the 2.2 s gap. |
| 61 | **Music and sound effects library** (E-5, E-6) | One "Music & sound" window with Music (12) and Sound effects (24) tabs, a search box, mood or category chips and an in-app player with progress for each row (no raw browser players). The first music goes on the music track; more music goes on its own lane at the playhead and ducks under speech; sound effects land at the playhead. 24 original sound effects were made for the app with FFmpeg (tools/make_sfx.py, no recordings) in 6 groups. "Sound effects" was added to the timeline toolbar. | Measured: searching "boom" finds Boom; Boing added at 3 s, "Clear morning" on the music track and "Quiet focus" at 5 s on lane A2; all three play and export. Bugs found and fixed: the search text carried over when the window was reopened (Music showed nothing); short sounds showed "0:00" (now "0.9 s"). |
| 62 | **Space around the picture** (E-7) | Canvas has "Space around the picture": Black, Blurred video (Reels look) or a Colour. Black is now true black, not navy. The blurred fill follows the clip's filter. | Measured: 16:9 footage in 9:16 shows the blurred fill in the preview and the export; a pink colour fills the screen with the canvas hidden. Bugs found and fixed: the fill went blank after seeking while paused; the Canvas select and the blur canvas shared one id, so the canvas styles squashed the select. |
| 63 | **Filters, LUTs, green screen, flip** (Phase H) | 15 filters (Vivid, Warm, Teal & orange, Black & white ...) with a strength slider, on clips and video layers. Import a LUT (.cube): it is fitted to a colour matrix and curves and the app says how close the match is. Green or blue screen keying with strength and spill removal. Flip from the toolbar or the panel. | Measured: preview and export agree on the teal filter (cyan 0,249,234 expected from the filter, 0,236,235 in the H.264 export) and the flip. LUT fit error out of 255: warm 0.2 to 0.3, black & white 0, hue swap 0, gamma 2.3, crushed blacks 1.5. Green overlay keyed with clear corners in preview and export. Filter tiles were uneven widths; fixed. |
| 64 | **Freeze frame and Replace clip** (Phase H) | Freeze frame splits the clip at the playhead and inserts a 2 s still of that frame, keeping position, crop, colour, filter, key and flip. Replace swaps the file and keeps length, position and effects; if the new video is shorter the app says so. Both undo in one step. | Measured: the still matches the 4.0 s frame (PSNR 43.8 dB, against 18 dB for a frame 1 s away); Replace with a 4 s file reports "the clip is now 4.0 s"; Cmd+Z restores the three original clips. |
| 65 | **Your own fonts** (Phase H) | "Import a font..." in every font list (TTF, OTF, WOFF, WOFF2, up to 25 MB). The font is copied into the app's data folder, appears in all font lists after a restart and is applied to the text you were editing. The export waits for fonts before drawing. | Measured: an imported font is applied to the lower third in preview and export, and is listed after a restart. Bug found and fixed: the text panel's font list was a fixed list, so imported fonts (and 6 bundled ones: Graphik, Space Grotesk, DM Serif Display, Oswald, DM Mono, Caveat) were missing from it. |
| 66 | **FFmpeg 9.1** (X4, approved) | The bundled FFmpeg 6.0 was replaced with 9.1 (notarised build, sha256 1f66e9a6...). Two changes were needed: FFmpeg 9 dropped `-filter_complex_script` (Remove pauses now uses the new option and falls back to the old one), and FFmpeg 7+ no longer writes BT.709 colour tags unless the frames carry them (now set in the filter chain and at the final mux). The old binary is kept in vendor/ffmpeg-6.0-backup. | Measured: pixels identical to 6.0; colour tags BT.709 / TV range in the H.264 stream; direct export 1080p with a title 3284 ms to 2728 ms, 1.5x speed 2403 ms to 2066 ms; window export about the same. All 33 Phase G tool checks pass with 9.1. |
| 67 | **Support email and signing** (decisions) | Problem reports go to the support address from `package.json` (`supportEmail`). Developer ID signing and the DMG are skipped by your choice; the build stays ad-hoc signed. | Code only for the address; the report window reads it. |
| 68 | **Toolbar names when narrow** (found while testing) | At narrow window widths the selection toolbar shows icons only and had no tooltips or accessible names. Every button now has a title and label. | Measured at 900 px wide: Speed, Colour, Duplicate, Detach audio, Flip, Freeze frame and Replace all have names. |
| 69 | **Add to Claude Code, Antigravity and Codex** (12 gap 1, Phase I) | Settings → Connect an AI assistant lists Claude Desktop, Claude Code, Antigravity and Codex, each with a status (Connected, Not set up, Not installed, Set up for a moved copy) and its own Add button and manual setup. Antigravity uses `~/.gemini/config/mcp_config.json` and Claude Desktop its own file (same JSON shape). Codex gets `[mcp_servers.video-visor]` and `[mcp_servers.video-visor.env]` tables in `~/.codex/config.toml`, and nothing else in that file changes. Claude Code is added with its own command (`claude mcp add --transport stdio --scope user ...`); if the command is not found, the app shows it ready to paste into Terminal. Every write keeps a copy of the previous file and refuses a file it cannot read. Formats checked against each app's docs and against the files on this Mac. | Measured: `connector_targets_test` passes 27 of 27 (other servers and settings kept, backups made, reinstall leaves one entry, Codex file read back with Python's `tomllib`, quotes, backslashes and accents survive, unreadable files refused). In the Dev build, with a test home folder, all four Add buttons worked; the bridge started from the written Antigravity and Codex entries answered initialize (2025-06-18), listed 22 tools and returned the real project list. |
| 70 | **Google (Gemini) for Draft with AI** (12 gap 2) | A third service next to Anthropic and OpenAI, through the Gemini REST API (no new package). The model list comes from your key (text models that support generateContent; image, speech and embedding models left out), so no model name is guessed. Tool calls, frames and Gemini 3 "thought signatures" are passed back as the API requires. The key is sent in the `x-goog-api-key` header, never in the address. | Measured: `gemini_test` passes 23 of 23 against a stand-in API that records requests: a full draft session ran three tools and finished; errors (wrong key, quota, unknown model, server busy with 2 retries, offline, Stop) give plain messages without the key. One real call to Google with a made-up key returned 400 and the app said "Google did not accept this API key". Not tried with a real key. |
| 71 | **Bridge finds the app's data folder** (12 gap 5) | Started without `--connection`, the bridge now looks in `video-visor` (the released app's folder), then `Video Catter` and `Video Catter Dev`, and uses `%APPDATA%` on Windows. | Measured: started bare, it reached the running Dev build and listed its projects. |
| 72 | **Found while testing** | The "Remember on this Mac" key checkbox floated above its label; it is a row again. The Draft with AI help text now names Google. | Seen in the Dev build after the fix. |
| 73 | **Styles gallery and downloads** (15) | New Styles page in the nav: tabs (Animated, Real footage, Talking head, My styles), a card per style with a looping preview that ships with the app (137 KB), what it is good and not good for, and Download. A style downloads only when you press Download: every file has a pinned version, size and SHA-256 in a download list; downloads resume where they stopped, show progress, check free space, and install into their own folder only when every file matches. A newer version shows "Update to x"; updating removes the old folder. Settings → Styles lists what is downloaded, with Remove and the credits. The list is read again after 10 minutes, so a new version shows without restarting. `tools/build_styles.cjs` builds the files for a GitHub Release. | Measured: `styles_test` passes 29 of 29 (resume asks only for the rest with Range, a changed file is refused and nothing is installed, a list pointing outside the pack folder is refused, Remove). In the Dev build against a test server on this Mac: Download (194 KB, 8 files), Update 1.0.0 → 1.0.1 (old folder gone), Remove in Settings ("No style is downloaded"), Download again; the preview loop plays in the card. The 10-minute re-read is code only. The download address (`stylesFeed`) is the `styles-1` release of github.com/ankitbanait/Vox-style (repo created, public, README only); the release and its files are not uploaded yet, so until then the gallery says "could not be read (404)". |
| 74 | **Paper collage style and its engine** (13) | Ported from collage-skill (MIT, credited). GSAP is replaced by our own seekable timeline, so every frame is drawn at an exact time. Two looks (Engraving: colour cutouts with sticker edges and ransom-letter words; Documentary: black-and-white cutouts with red borders and big paper titles), three shapes (9:16, 16:9, 1:1), 20 s to 2 min. Each shot is drawn in a hidden window and encoded on its own, so changing one shot re-renders only that shot and its neighbours (sheets slide over each other). Narration: a Mac voice, timed word by word with the app's Whisper; each shot's word lands when it is said; captions use the script's own words. Paper sounds are made with ffmpeg; the mix is levelled to -14 LUFS. Pictures with a plain background are cut out; others use macOS's own subject lift (`bin/lift`, built into the pack). A shot with no picture is led by its type (bigger word, no empty paper shape). | Measured in the Dev build: 9:16 Engraving with a Mac voice, 17.7 s film in about 21 s; 16:9 Documentary, 20.9 s in 20 s; 1:1 Engraving without narration, 20 s in 11.6 s. 1080x1920, 1920x1080 and 1080x1080 at 30 fps; -14.0 and -14.1 LUFS. Changing one shot re-rendered 2 of 5 shots. Frames checked, including one in the middle of a slide between shots. |
| 75 | **Questions, plan checkpoint, progress** (13) | One set of questions with defaults (topic or script, length, shape, look, narration and voice, captions, who writes the plan: from the script, your assistant, or your API key). The plan is shown shot by shot (narration, cut-out word, supporting line, pictures, paper colour) and can be changed; nothing is rendered until you press Approve plan. Rendering shows a strip with each shot's state. | Measured: render is refused before approval, from the app and from the assistant ("The plan is waiting for approval in Video Catter"). The plan the assistant wrote appeared in the app with its pictures; Approve plan moved it to Ready to render. The per-shot strip was not captured mid-render this phase. |
| 76 | **Review room** (13) | The film with a strip of shots marked "changed"; notes pinned to a time, for one shot or the whole film; draw on the frame with a note; versions with A/B compare (both films play in step); Approve. Notes from earlier versions stay listed with their answers. | Measured: a fresh drawing landed where it was drawn (527,414, 99x150 against 100x150 expected) and the layer matches the video exactly; A/B showed v2 and v1 at 0:11 together; Approve v2 set Approved and offered Open in editor. The answered note from v1 shows on v2 with the assistant's reply. |
| 77 | **Open in editor** (13) | The approved version becomes a normal project: one clip per shot, in order, in the film's shape, cut on the exact frame. | Measured: 5 clips of 3.87, 5.03, 4.47, 4.30 and 3.30 s for shots of 3.86, 5.02, 4.44, 4.28 and 3.30 s; the timeline is 20.9 s like the film; the editor opened at 16:9. |
| 78 | **Style package** (13) | Each style is a folder with `style.json` (looks, shapes, lengths, question defaults, palette, limits, credits) and `STYLE.md` (how an assistant plans in it, the plan format). Named "Paper collage", never after a channel. | Measured: `styles_test` reads `style.json` and checks the name; credits show in Settings → Styles and on each film. |
| 79 | **Assistant route over MCP** (13.4, 12 gaps 3 and 4) | 12 new tools (34 in all): `list_styles`, `get_style`, `start_style_job`, `add_generated_image` (a file in an allowed folder, or base64), `save_plan`, `get_style_job` (with a "next" hint), `set_shot`, `render_shot`, `render_film`, `publish_version`, `get_review_notes` (with drawings), `reply_to_note`. The assistant makes the pictures itself and adds them; the app never generates images. | Measured through the real stdio bridge against the Dev build (only its own data folder; no client settings touched): list → start (16:9, Documentary) → a file outside allowed folders refused → two pictures as base64 → render refused without a plan → plan saved → render refused before approval → approved in the app → render 20 s → v1 published → a note made in the app read by the assistant → shot changed → note answered → v2 rendered and published. Not tried from Claude Desktop, Claude Code, Antigravity or Codex themselves. |
| 80 | **API route** (13) | With your API key, the app asks your chosen service for the plan (STYLE.md as instructions, one `save_plan` tool) and later for changes from open notes ("Send notes for v2"); a plan that breaks the rules goes back with the reason, up to 4 turns; each note gets the service's one-line answer; then it renders and publishes. | Measured with a stand-in service: `styles_api_test` passes 12 of 12 (plan saved after one refused try with the reason sent back, script sent word for word, tokens logged, refusal read plainly, only the noted shot changed with ids kept, notes answered, assistant route told to ask its assistant). Not tried with a real key. |
| 81 | **Found while testing** | A shot with no picture showed an empty coloured circle; now type-led. Clips for the editor were cut at the keyframe before each shot, so they overlapped and the timeline was 23.5 s instead of 20.9 s; now re-encoded to the frame. After a new version the answered notes disappeared; now listed. The download list was kept for the whole session; now re-read after 10 minutes. A drawing was placed outside the frame (x -1444) because the layer was sized to the column; now sized to the video. Captions used Whisper's spelling ("color"); now the script's. | Each seen fixed in the Dev build, except the 10-minute re-read (code only). |
| 82 | **One page script, one style sheet** (14.4 A1) | The build joins the page's scripts into `app.bundle.js` and its 15 style sheets into `app.bundle.css` (one request each). Scripts are joined, not minified: a minifier (esbuild or terser) is a new package and was not downloaded. The separate engine files stay in the app because the main process loads some of them (`timeline-retime.js` and others); removing them stopped the app at startup, found and fixed during testing. | Measured: page scripts ready at 51 ms instead of 82 ms (median of 5 warm starts). |
| 83 | **Only the icons the app uses at startup** (14.4 A2) | `tools/icons_subset.cjs` (run by the build) writes `vendor/lucide-ui.js`: 239 of 2288 Lucide icons, 78 KB instead of 476 KB, with the same calls. The full set still ships and loads on its own: before an export, when the icon picker opens, when a project uses an icon outside the small set, and about 3 seconds after startup when the app is idle. | Measured: all 15 nav pages drew every icon with the small set (none missing); the icon picker loaded all 2288 and showed its tiles; exports gave the same results as before (PSNR 30.8 and 32.9 on the direct checks). First paint went from about 64 to 30 ms. |
| 84 | **Window shows when drawn** (14.4 A3) | The window is created hidden, with the background colour of your theme (the theme choice is now also kept in `ui-theme.json` so it is known before the page loads), and shown on `ready-to-show`, with a 4-second fallback. No white flash. | Measured: shown at 251 ms (was 291), workspace usable at 247 ms (was 331), warm medians. Cold start after a rebuild: 271 ms. A true cold start (`sudo purge`) was not run. |
| 85 | **Smaller app** (14.4 A6, 15) | The build leaves out what is never loaded: the full Lucide package (the app has its own copy), pdf-lib and pako source and duplicate builds, type definitions and source maps. | Measured: `app.asar` 54.2 MB to 13.0 MB. From the built app: a PDF made with pdf-lib, both AI clients start, sharp encodes a PNG, FFmpeg runs. |
| 86 | **Main process kept free** (14.4 A4) | The benchmark now reports how long the main process was blocked during each result, and each Tools run separately. A 73.8 s "stall" turned out to be macOS pausing the hidden benchmark window: the process used 43 ms of CPU in a 2.97 s gap; the benchmark now prints such gaps with the CPU used, so a pause is not mistaken for work. Found while testing: after each rebuild of this unsigned app, macOS asks whether it may read its keychain key, and the app froze at startup behind that prompt, because showing the AI settings asked the keychain. Now the keychain is read only when an API key is saved or used. | Measured: during save, export and all 13 tool runs the longest block was 12-26 ms; nothing needed moving to a separate process. After the keychain change a fresh build started without the prompt and responded at once (checked with a stand-in keychain: showing the settings read it 0 times, saving a key 1 time). |
| 87 | **Startup check** (14.4 A5) | `node tools/startup_check.cjs` runs the startup benchmark 5 times (plus one warm-up) and fails if a mark is more than 25% and 60 ms over `tools/startup-baseline.json`; `--save` stores new numbers. There is no CI for this project, so it is run by hand after a build. | Measured: passes against the saved baseline; with the baseline set lower on purpose it failed with exit 1 as it should. |
| 88 | **Found while testing** | A project saved without a name showed as "undefined" on Home; such projects are now called "Untitled video" when the app starts, and a project made without a name gets that name. | Seen fixed in the Dev build. |
| 89 | **One-row sliders** (PM-5, part) | A slider with a number box now sits on one row: the name on the left, the slider and number on the right (rows about 32 px instead of two lines). The number box is named after its own label for screen readers (it was read as "‹›"). | Measured in the Dev build: slider rows 32 px high, number boxes named "Strength %" and so on. The inspector's sections stay as tabs (from PM-3), not collapsible cards; the search actions (row 94) open the matching tab. |
| 90 | **One labelled left rail** (PM-6, P-3) | In the editor the app's own icon rail is hidden and one labelled rail runs down the left: Home, Media, Text, Captions, Audio, Effects, Transitions (Adjust and Style keep their old rule for when they show). The tabs that sat above the panel became this rail, so there is one set, not two. In a short window the rail shows icons only (names stay as tooltips); with the large preview it hides. | Seen in the Dev build: Home goes back to Home, every rail button opens its panel, hidden tabs stay hidden. |
| 91 | **Track heights** (PM-7) | A button in the timeline bar switches the rows between Small, Medium (the old size) and Large; the choice is kept on this Mac. | Measured: the video row is 40 px in Small and 100 px in Large; text, captions, effects, layer and audio rows change with it. |
| 92 | **Transitions** (PM-8, 17.4) | 16 transitions in four groups: Basic (Cut, Dissolve, Dip to colour, Flash), Motion (Slide or Push in four directions, Whip pan, Zoom punch in or out, Spin, Shake), Glitch (Glitch, Pixelate, Datamosh) and Light & shape (Light leak, Blur, Wipe in four directions, Circle reveal). Eased motion; settings for direction, push, colour and zoom under the chosen tile; duration in 0.05 s steps; search; Saved (star) and Recent rows; "Random from saved"; Apply to all; a tile plays its transition when you point at it. Old projects keep their transitions (Zoom in and Zoom out became Zoom punch). The effects are drawn with SVG filters and a canvas (pixelate), not WebGL. | Measured: a 17-clip benchmark export with all 16 at 0.8 s (27.2 s of 720p video) took 15-17 s; frames from the file show each transition. Preview frames checked one by one in a contact sheet. |
| 93 | **Effects track and the first 10 effects** (PM-9, 17.5) | The Effects panel has a library: Camera (Shake, Zoom pulse with BPM, Slow push-in), Retro (RGB split, VHS, Film grain), Light (Light leak, Strobe, with a note about flashing light) and Style (Black & white, Cinematic bars). Adding one puts a 3 s block on the Effects lane at the playhead; it moves, trims, splits and deletes like a zoom. Its inspector has the effect, Strength, BPM (pulse) and Delete, and its title is the effect's name. Effects stack and export. Pointing at an effect in the library plays it on the preview until you move away. | Measured: a benchmark export with all 10 effects at strength 80 (12 s, 720p) took 5.2-5.6 s; frames from the file show each effect (strobe flashing, black and white grey, bars 7.5% of the height). A camera zoom and an effect on the same stretch both apply. |
| 94 | **Editor actions in the search** (PM-10, P-8) | While a video is open, typing in the top search box (it now says "Find an action or tool") or in the ⌘K finder lists editor actions first, then tools: panels, Speed, Colour, Clean up sound, Volume and mix, Focus & zoom, Canvas size, Split, Delete, Undo, Redo, Export, Track height, Fit timeline, each effect and each transition. Return runs the first one for the selected clip, or the clip under the playhead. The editor stays open. | Measured: "noise" then Return opens the clip's Clean up tab (Reduce noise); "speed" opens its Speed tab; "glitch" lists the Glitch transition, RGB split and VHS; "vertical" finds Canvas size; on Home the search lists tools as before. |
| 95 | **Found while testing** | The Effects panel's Focus & zoom tile reopened a selected effect instead of the zoom panel; it now opens the zoom panel. The inspector's close button had a blank icon (it was never drawn); it shows its ×. | Seen fixed in the Dev build. |
| 96 | **Connect an AI client over HTTP** (Phase M, PM-11, 17.6) | The connector already answered MCP over HTTP at `http://127.0.0.1:<port>/mcp` with an access key (Copy address, Copy access key, New access key). Added: under each app's "Manual setup" an "Over HTTP" setup with its own Copy button, written from each app's docs: Claude Code `claude mcp add --transport http --scope user video-visor <address> --header "Authorization: Bearer <key>"`, Codex `url` and `http_headers` in `~/.codex/config.toml`, Antigravity `serverUrl` and `headers` in `mcp_config.json`. Claude Desktop keeps the helper program (it starts local servers itself). An app set up this way shows "Connected", or "Set up with an old address" when the port changed. A wrong or missing key now gets an answer that tells the assistant where the person finds the key, without the key in it. | Measured: new `tools/connector_http_test.cjs` (18 checks) runs the real connector in a throwaway folder: initialize, tools/list (34 tools) and a tool call over HTTP; wrong key, no key, a web page (Origin) and GET refused; the old key refused after "New access key"; each setup's text; HTTP entries read back as connected. In the Dev build, `list_projects` over HTTP returned the projects; the setups show in Settings → AI. The connector was switched back off with a new key afterwards. |

**Tests:** `connector_http_test` (18) passes. `connector_targets_test` still stops at its first Codex check because this Mac's Python 3.9 has no `tomllib` (11 checks pass before it), as before. After Phase L and M, `startup_check` passes (every mark within 7 ms of the baseline). `styles_test` (29) and `styles_api_test` (12) pass. `export_plan`, `keyframes`, `transcript` and `connector_paths` pass. `win_tools_test` can't run in this checkout because `node_modules` isn't installed (`pdf-lib` missing); it fails the same way without these changes.

**Not done yet:** Phase M: none of the three apps was connected for real over HTTP (Claude Code is not installed here; Codex and Antigravity were not opened), so the setups follow their docs and were checked as text. The setups hold the key in plain text in each app's settings, as those apps expect; Codex can instead read it from an environment variable (`bearer_token_env_var`), which is not offered. The address keeps its port between launches, but if that port is taken another is used and HTTP setups must be copied again. Phase L: no WebGL; transitions and effects use SVG filters and a canvas, so Datamosh is an approximation (smeared blocks, not real motion-vector glitches). Tile previews are a simple A/B card, not your footage. Effects are stored with the zooms and share the Effects lane; there is no beat detection (Zoom pulse has a BPM setting). The inspector's sections are tabs, not collapsible cards, and the audio inspector's sliders are still on two rows. There is no draggable divider between timeline rows. Phase K: scripts are joined but not minified (no new packages). Panels are not loaded on demand: with one joined script there is little left to gain (page scripts are ready in about 51 ms), so it was not done. Electron fuses are not set: turning off RunAsNode would break the assistant bridge, which runs the app as Node (`ELECTRON_RUN_AS_NODE`); the bridge would first need its own small program. There is no CI, so the startup check runs by hand. One of four export benchmark runs had the direct path's title check miss (it saw a frame before the graphics were drawn) and fall back to the slower window path for that part; the file was still right (PSNR 40.3 against the window-only export), and the cause was not found. Phase J: the Styles files are not uploaded yet: by your choice they go up together with the rest of the app work, as release `styles-1` on github.com/ankitbanait/Vox-style (run `node tools/build_styles.cjs` and attach everything in `dist-styles/`); until then the gallery shows "could not be read (404)". Tested with a server on this Mac. Only Paper collage exists; Real footage and Talking head tabs are empty and "My styles" (import your own) is not built. No picture search (Wikimedia) in the app: pictures come from you or your assistant; the API route plans but does not generate pictures. Narration is the Mac voice or your own recording, baked into the shot clips in the editor (not a separate voice track); Windows has no Mac voice. The API route and the assistant route were tested with stand-ins and the real bridge, not with a real key or from the assistants' own apps. Python is not used (the plan's Python tools were replaced by JavaScript); no new packages were downloaded. Phase I: Gemini is not tested with a real key (only a made-up key against Google's real API); image generation is left to the assistant (row 79). The Add buttons were tested on copies in a test folder, not by opening Claude Code, Antigravity or Codex with the entry; Claude Code was driven by a stand-in for its `claude` command, because it is not installed on this Mac. During testing the Dev build wrote the entry into your real Claude Desktop, Antigravity and Codex settings for about one minute, because the test-folder switch did not apply to the Dev build; all three files were checked (only the Video Catter entry had been added) and put back byte for byte from the app's own backups, and the switch was fixed. Phase H: auto-reframe that follows a subject (E-7) is not done; Crop for Reels and the blurred fill centre the picture. LUTs are approximated with a colour matrix and curves (the fit error is shown when importing; strong creative LUTs can differ by more than 6 levels). Green screen on the main track shows black behind it, not the track below; use it on a layer. The music library still has 12 tracks (search and moods added, no new music). Imported fonts belong to this Mac and are not packed into the project file. FFmpeg 9.1 has no `overlay_videotoolbox`, so GPU scaling and overlay are not wired into export (X4 partly done). In very small 9:16 previews (under about 180 px wide) title text falls below Chromium's 6 px minimum and can wrap differently from the export; the export is correct. Phase G: decision 4 was not answered, so the recommended "Next build" wave was built: 80 tools, not about 90; later waves (more image tools, Data, Design, Files, Developer, Business) are not built; Crop for Reels centres or blurs and does not follow faces; the timecode tool is non-drop-frame only; QR codes use error correction level M only. Phase F: reports are emailed by hand (decision 5, B) to the `supportEmail` address; errors shown only as a short notice (not a "Could not complete" message) have no report button; use Help → Report a Problem… for those; "Hide file and folder names" hides names that have a file extension and folders, not style or text names. Phase E: the six top tabs stay as the library's navigation (a labelled left rail, P-3, and the card inspector, P-1/P-2, belong to Phase L); track height presets (P-5); hover previews for effects and title templates; the font list has only the 7 bundled fonts; the app logo tile keeps its blue gradient. Phase D: the main track stays magnetic (clips close up unless you choose "Delete, keep gap"); say if you want free placement instead. Not done: a canvas-drawn timeline and fewer project copies per edit (T-20), clips lifting with a shadow while neighbours slide aside, "+ Add music" / "+ Add text" rows, and the media bin staying open after Add (T-10, which belongs to the Phase E layout). Phase C: the playhead still runs on the app's own clock, not the video's frame clock, and music and narration are not scheduled with Web Audio (14.3 P2, P5); the fixes above made the measured problems go away without them. Captions are stored against the source, so a locked captions track still follows its footage. Phase B: hardware decoding (R2), copying unchanged parts without re-encoding (R3) and smaller previews for Retina footage (R4, X2) are not done; the camera path removed most of the time they would have saved. A newer ffmpeg (X4) is now in (row 66). Phase A is done; Developer ID signing and notarisation (I-1, I-3) are skipped by your choice (no Developer ID); `tools/build.py --identity ... --notarize ...` is ready for it. Seen during testing: the Dev build's Screen Recording grant showed as denied after a rebuild changed its code, which is I-3. Phase 0b is done. Still open from the Video inspector plan: layers have no Speed, Colour or Animation tab yet, and the main clip has no Style tab (shape, border, mask); each needs preview and export support first. Clicking a layer's sound on the timeline opens it on its own, not on the layer's Audio tab. The clip's Audio tab has no "Prepare audio preview" button (it is on the sound's own inspector). Text animation has In / Out and speed but no Loop yet. Custom font import is done (row 65).
