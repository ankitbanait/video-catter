# Video Catter, Round 5: product audit and clean-up

Date: 5 Dec 2026. Branch `round4-fixes`. Nothing committed or pushed.

Scope: the owner's request to look at the whole app as a product manager, UI researcher, UX designer and video editor
before the GitHub push; compare with Edits (installed on this Mac) and CapCut (online); test with real footage
(`Motels_M1.mp4`, 9:16, 1:21, Indian-accented English with some Hindi); then fix.

Marks: **M** = measured in the Dev build, **R** = reproduced, **V** = seen in the owner's screen recording,
**E** = seen in Edits, **C** = CapCut (web research, not installed).

Window used for every check: 1370 x 900 (the size in the owner's recording).

## 1. What the two reference apps do that Video Catter does not

| Area | Edits (E) | CapCut (C) | Video Catter before Round 5 |
|---|---|---|---|
| Top of the window | One bar, about 50 px, merged with the traffic lights: name, saved state, search, Export | One thin row: menu, saved state, name, Export | Three rows: macOS title bar, app bar (52 px), editor header (46 px) |
| Bottom | Nothing | Nothing | 28 px status bar that repeats the toasts |
| Timeline toolbar | One row, icons only, tooltips | One row, icons only, tooltips | Two rows (about 90 px), text buttons; first row repeats the rail and the inspector |
| Inspector, nothing selected | "Select a clip" | Project details | Canvas, Length, Clips and a sentence of instructions |
| Inspector, clip selected | Cards: Transform, Sound, Speed, Opacity, Mask, Adjust, Utilities. No help text | Tabs Video / Audio / Speed / Animation / Adjust | 5 tabs, the 5th (Audio) cut off; file name, Start / End / Length, a paragraph of help, 3 reset/copy buttons |
| Captions panel | Language, template grid (about 30 animated styles), one Generate pill | Language, one Generate button; styles in the inspector after | Two dropdowns ("Hinglish · Aap kaise hain?"), 3 stacked buttons, 12 look-alike chips |
| Labels | 1-2 words | 1-2 words | Sentences |

## 2. Findings

### A. Space and layout

| # | Finding | Evidence | Fix |
|---|---|---|---|
| A1 | The picture is tiny. With a 9:16 video the preview picture was 92 x 163 px while the timeline had 459 px, most of it empty | M | Timeline takes only the height its tracks need; the preview gets the rest |
| A2 | Three stacked top rows cost about 100 px before the preview starts | M, V | One top row in the editor. The logo sits on top of the left rail; search becomes a compact field in that row |
| A3 | Status bar (28 px) repeats what toasts already said ("1 file imported", "Changes saved locally.") | M, V | Hidden in the editor; saved state stays under the project name |
| A4 | Two toolbar rows above the timeline. Row 1 repeats the rail (Media, Text, Music, Sound effects, Voice-over, Captions) or the inspector (Speed, Colour, Flip, Freeze frame, Replace...) | M, V | One row of icons with tooltips: Split, Delete, Snap, Skim, track height, add track, tracks, zoom, fit. Clip actions stay in the inspector and the right-click menu |
| A5 | Inspector tabs overflow: strip is 266 px wide, content 319 px; "Audio" starts at the right edge and can only be reached by scrolling sideways | M, V | Tabs share the width equally; no sideways scroll |
| A6 | Blue focus outline around the whole timeline region | V | Removed for pointer focus (kept for keyboard focus) |
| A7 | Filmstrip on the clip shows 5 thumbnails with wide blank gaps | M, V | Thumbnails tile the whole clip |
| A8 | A project made from a file takes the raw file name (`hf_20260904_105728_faec…`), which truncates in the header and wraps to 3 lines on Home | V | Names clamp to one line everywhere |

### B. Text and buttons

| # | Finding | Evidence | Fix |
|---|---|---|---|
| B1 | Clip inspector opens with "Motels_M1.mp4 · 81.56 s", Start / End / Length fields, "Recording is 1:21.5 long. Type a time (1:30 or 90), or press an edge on the timeline twice to extend it fully.", "Restore full length" | M, V | Removed from view. Timing moves into a closed "Timing" section at the bottom for people who type numbers |
| B2 | "Reset video settings", "Copy settings", "Paste settings" as stacked full-width buttons | M, V | One small icon row in the inspector header |
| B3 | Project panel: "Select a clip, text or sound on the timeline to change it here." | M | Removed |
| B4 | Audio panel: "Voice and music play in preview. Noise reduction and level balancing are applied at export." and similar helper lines in Media, Text, Effects | M | Removed, or kept as a tooltip where the fact matters |
| B5 | Long button names ("Generate captions", "Import Script", "Import SRT / VTT", "Save caption", "Delete caption", "Split at playhead", "Merge with next") stacked full width | M, V | One primary "Generate"; import in a "..." menu; caption editor uses an icon row |
| B6 | Toasts sit on the picture ("Frame frozen for 2 s. Change its length in the clip panel.") | V | Shorter, and placed at the bottom of the window, off the picture |
| B7 | Home repeats itself: "Record screen" / "New video" buttons and the same two as "Start something" cards | M | One set |

### C. Captions

| # | Finding | Evidence | Fix |
|---|---|---|---|
| C1 | **Auto language breaks on Indian English.** The engine hears Hindi (p = 0.67) and loops on garbage: 5 segments for the whole video, one of them 30 s long, text like "randam murtal na yoors". Took 82-108 s. Forcing English gives 39 good lines in 9-12 s | R (outside the app with the same engine and audio), V | Auto checks the result (very long or empty lines, repeated characters, slow run) and retries in English; the language list becomes Auto, English / Hinglish, Hindi |
| C2 | Long captions run off the frame instead of wrapping | V | Wrap inside the safe area, 2 lines at most |
| C3 | Line breaks leave orphans ("hai.", "ever.", "Program.") | R | Break on sentence ends and pauses; never leave a 1-word line next to a full one |
| C4 | "Spoken language" plus "Caption script: Hinglish · Aap kaise hain?" reads as a debug option | M, V | One "Language" menu |
| C5 | Templates look alike and dated: text is about 3% of frame height; Clean, Karaoke, Highlighter and Two-tone are nearly identical; blue highlight is hard to read; "Pop word" overlaps words ("at thereception") | M (contact sheet on the real footage) | New set drawn as a 3-column grid of live previews; bigger default size; bold stroke/shadow styles; "Pop word" fixed |
| C6 | Captions burned into the export match the preview | M | No change |
| C7 | Export with captions took 43 s against 10.7 s without: the fast path's self-check failed (PSNR 7.9) and the slower path ran | M | To investigate after the layout work |

### D. Tools pages

| # | Finding | Evidence | Fix |
|---|---|---|---|
| D1 | All tools: every tile is the same grey box; descriptions are cut with "…"; "Create" label floats alone | M | Category colour on the icon, two-line descriptions, clear section headers |
| D2 | Two different page layouts for tools (file tools: centred column; instant tools: fields with different baselines, result far to the right, large empty gap above the buttons) | M | One layout: input on the left, result on the right, one action bar |
| D3 | Top bar is 70 px tall outside the editor | M | Same compact bar as the editor |

## 3. Order of work

1. Layout: A1-A6 (the owner's main complaint: space for the preview and timeline).
2. Text and buttons: B1-B6.
3. Captions: C1-C5.
4. Tools pages: D1-D3, then A7, A8, B7, C7.
5. Rebuild, run the whole journey again on the real footage at 1370 x 900.

## 4. Decisions for the owner (nothing downloaded without a yes)

- **Caption fonts.** Decided 5 Dec 2026: yes, and Google Fonts may be used. Done, see section 6.
- **Speech model.** The bundled model (small, quantised) hears "models" for "motels". A larger model (about 550 MB to 1.5 GB) would be more accurate and slower; it would be an optional download.

## 5. Status (5 Dec 2026, after the second pass; third pass in section 7)

Checked in the Dev build at 1370 x 900 with `Motels_M1.mp4` unless noted. Nothing committed.

| # | Status | Evidence |
|---|---|---|
| A1 | Done | Preview picture 92 x 163 px before, 288 x 512 px after (same window, same video). Timeline height follows its tracks; dragging the divider still fixes it, double-click returns to automatic |
| A2 | Done | One 46 px row in the editor. Mac window buttons seen in real screenshots: in the top row on Home, above the left rail in the editor. In full screen the gap left for them closes |
| A3 | Done | Status line hidden in the editor |
| A4 | Done | One row of 8 icons. Flip, Freeze frame and Replace were added to the right-click menu so nothing was lost |
| A5 | Done | Tabs read Basic, Speed, Colour, Animate, Audio and all fit |
| A6 | Done | No outline around the timeline |
| A7 | Done | 10 frames per clip, no bars beside portrait frames, tiled across the clip |
| A8 | Done | Project names stay on one line on Home and in the editor header; the full name shows on hover |
| B1 | Done | File name line hidden; Start / End / Length inside a closed "Timing" section at the end; help paragraph removed |
| B2 | Done | Reset, Copy, Paste are small buttons, not full-width |
| B3 | Done | |
| B4 | Done | Audio panel and the Screen recorder page (one line left: how to stop) |
| B5 | Done | Captions: Language, Generate, "more" menu with the two imports. Caption editor: Save, Styles, Delete, Split, Merge in rows |
| B6 | Done | Messages show at the bottom of the window; two were shortened |
| B7 | Done | Home: the two header buttons and the sub-line are gone; the "Start something" cards sit at the top |
| C1 | Done | Auto: 38 correct lines in 9 s (before: 5 broken lines in 82-108 s). Language is read at up to four places (this file: English 3, Hindi 1); a broken result is redone in English |
| C2 | Done | Cause was C1; long words now wrap as well |
| C3 | Done | Lines rebuilt from words: sentence ends, pauses, commas; no one-word lines on this file. 9 new tests in `tools/transcript_test.cjs` |
| C4 | Done | One menu: Auto, English, Hinglish, Hindi |
| C5 | Done | 24 templates in a 3-column grid; each brings its own font and colour. Eight Google Fonts added for them (see 6). Export matches the preview (checked with Bold and Comic) |
| C6 | No change needed | |
| C7 | Done | Export with captions: 43.5 s before, 20.5 s after (1:21, 1080 x 1920, on the final build). Cause: the editor's left rail was being drawn into the transparent captions layer, so the fast path's self-check scored PSNR 7.9 and the slow path ran. Now PSNR 36.2, fast path used, frames at 4 s, 34 s and 70 s correct |
| D1 | Done | Colour per group, two-line descriptions, section labels |
| D2 | Done | All 80 tools opened: 79 pages share one layout and nothing runs off the page; Screenshot opens the recorder window, as designed. Fixed on the way: a "Pages" dropdown that did nothing (Remove sound, Remove photo location, PDF to Markdown), a date field that was larger than its neighbours (Time zone converter), and the PDF editor page, which had its own older header |
| D3 | Done | 48 px top bar outside the editor |

Also looked at in the second pass: light theme in the editor (correct), Settings (canvas tiles now fit their labels), Styles, Screen recorder page.

Tests: see section 7 (10 of 11 scripts pass here; the eleventh runs only on Windows).

## 6. Caption fonts (owner said yes on 5 Dec 2026: Google Fonts may be used)

The fonts are files inside the app (`src/fonts/`), with each licence beside them. Nothing is loaded from the internet when the app runs.

| Font | Used by template | Size | Licence |
|---|---|---|---|
| Montserrat Black | Bold, Gradient | 50 KB | OFL |
| Poppins ExtraBold (has Hindi letters) | Pop, Highlight, Reveal | 155 KB | OFL |
| Anton | Impact | 171 KB | OFL |
| Bebas Neue | One word, Block | 61 KB | OFL |
| Bangers | Comic (new) | 41 KB | OFL |
| Archivo Black | Shadow (new) | 33 KB | OFL |
| Baloo 2 ExtraBold (has Hindi letters) | Sticker (new) | 91 KB | OFL |
| Permanent Marker | Marker (new) | 30 KB | Apache 2.0 |

About 630 KB in all. All eight also appear in the font list for captions and text.

Fixed while checking every template on the real footage: the Sticker outline swallowed the spaces between words; Shadow and Gradient
were hard to read on a light picture; Handwritten had a wide gap between its two lines (an older rule fixed every caption at 1.45 line
spacing, so the display templates now use their own).

Checked: all 24 templates in the preview at 1370 x 900; export with Bold (Montserrat) and Comic (Bangers) through the fast path
(about 20 s, PSNR 36.2). Hindi letters were checked in the third pass (section 7).

Files: `src/clean-r5.css` (new), `src/clean-r5.js` (new), `src/editor.js`, `src/main.cjs`, `src/runtime.js`, `src/shell.js`,
`src/engines/transcript.cjs`, `src/engines/media-preview.cjs`, `src/engines/titles-v11.js`, `src/fonts/` (19 new files), `src/index.html`, `src/bootstrap.js`, `tools/transcript_test.cjs`.

## 7. Third pass (5 Dec 2026): what had not been checked, and the larger speech model

Checked in the Dev build at 1370 x 900. Nothing committed.

### Speech model (owner said yes: a larger model may be used)

Compared on `Motels_M1.mp4` (1:21, Indian English with Hindi and Gujarati phrases), on this Mac (Apple M5):

| Model | Size | Time | Result |
|---|---|---|---|
| ggml-small-q5_1 (the one shipped before) | 190 MB | 7 s | Mostly right, but "motel" is heard as "model" four times, "they roughly own" as "they're roughly on", "a Patel. Aur yeh" as "a patel or yeh" |
| ggml-medium-q5_0 | 539 MB | 19 s | Best. "a Patel", "Aur yeh stereotype nahi hai, yeh statistics hai", "Kanji Bhai Desai", "Hilton and Marriott", "Gujju uncle" |
| ggml-large-v3-turbo-q5_0 | 574 MB | about 28 s (timed while other work ran) | Turns the Hindi line into English and adds errors ("race back", "Hilton and Marriere") |

Chosen: medium as "Best", small stays as "Fast". The Captions panel has an Accuracy menu under Language (Best / Fast); the choice is
remembered. Best is the default on a Mac. Fast is the default on Windows, because the Windows speech engine is slower; Best can be
picked there. The language is always found with the small model (quick), then the chosen model writes the captions. Styles narration
timing uses the same choice. A build without the larger file falls back to Fast and hides the menu.

In the app, on the real footage: Best 38 lines in 21 s, no overlaps, no one-word lines; Fast 38 lines in 9.5 s. One phrase is still
wrong with Best ("Kem cho, Nevada!" is heard as "Kem chane wada?"). The app is now about 1.0 GB (was 540 MB).

Files: `src/main.cjs` (`speechModelsR5`, `speechInfo`), `src/preload.cjs`, `src/editor.js`, `src/shell.js`, `src/clean-r5.css`,
`.github/workflows/windows.yml` (downloads the model, tests both). The model file sits in `vendor/resources/speech` (not in git);
SHA-256 `19fea4b380c3a618ec4723c3eef2eb785ffba0d0538cf43f8f235e7b3b34220f`.

### Found and fixed

| What | Before | After |
|---|---|---|
| Captions panel with a clip selected | The older, longer layout came back (two language menus, three buttons) | Same short panel in both states |
| Hindi in the display templates | Montserrat, Anton, Bebas Neue, Archivo Black, Bangers and Permanent Marker have no Hindi letters, so Hindi fell back to a thin system font | Hindi falls back to Poppins ExtraBold or Baloo 2 ExtraBold; frames looked at in all display templates |
| Clean up audio | Saved WAV at 192 kHz (9 MB for 12 s) | 48 kHz (2.3 MB) |
| Compress PDF on a Mac | A text-only PDF came out slightly larger | Saved unchanged with a note, as on Windows; otherwise the note gives before and after sizes |
| Remove pauses with nothing to remove | "Processing could not finish" with a Report button | "Nothing was saved", no Report button. Same for other "choose a file first" kinds of message |
| Saving over a file that is open in the app | "Choose a new output file. Originals are protected." | "That file is open in Video Catter, so it cannot be replaced. Save with a different name." |
| Join videos | "Drop a video here" | "Drop videos here" |
| PDF tool file names | "Video Catter editpdf.pdf", "Video Catter split.pdf" | Named after the source: "docA-edited.pdf", "docA-pages.pdf", "docA-signed.pdf" |
| PDF editor form | Uneven fields and long labels | One even grid; the bar no longer stays on "Importing 1 / 1" |
| Screen recording | The first two frames, and so the thumbnail, showed the recorder's countdown window | The recorder's window leaves the picture before recording starts (first frames checked) |

### Run for real

- All 44 file tools on real files (video, audio, photos, PDFs): every one saved its output. Checked the outputs: sizes, lengths,
  page counts, picture sizes, no sound after Remove sound, password works after Protect and Unlock, text read from scanned pages,
  watermark, signature, background removal, contact sheet and thumbnail looked at.
- All 34 in-window tools with sample input: all correct, nothing ran off the page. Checksums match `shasum` and `md5`.
- PDF editor with a 5-page PDF: reorder, delete, rotate and add text; the saved file has the right pages and rotation.
- Screen recording: 5 s of the whole screen, saved as MP4 (2940 x 1912) and opened in a new project.
- Styles: Paper collage film from a pasted script, no AI. Questions, plan (5 shots), render (25 s), review, approve, open in the
  editor (5 clips with their sound). Film is 1080 x 1920, 21.9 s, narration and captions present.
- Light theme on 17 screens (Home, Projects, All tools, a file tool, three in-window tools, PDF editor, Record, Styles, a style film,
  Settings, editor with Media, Captions and Clip panels, Export): looked at each, and an automatic contrast check found no text under 3:1.
- Export of the real footage with Bold captions on the final build: 18.7 s, frames at 7 s, 19.6 s and 30 s correct.

### Tests

`transcript_test`, `connector_http_test`, `connector_paths_test`, `connector_targets_test` (needs Python 3.11 or newer; run with
`VV_PYTHON` pointing at Python 3.12, which was already on this Mac), `export_plan_test`, `gemini_test`, `keyframes_test`,
`styles_api_test`, `styles_test` and `startup_check` pass. `win_tools_test` is a Windows-only test (it runs qpdf.exe and the Windows
helpers) and runs in the Windows build on GitHub, so it was not run here.

### Still not checked

- Windows. The Windows build has not been made since Round 4; see the owner's note on how to test it.
- Recording with the microphone, the camera circle, a window or a selected area (only a whole-screen recording without sound was made).
- Styles with an assistant or an API key writing the plan and adding pictures (only the no-AI route was run).
- The Best speech model on Windows (speed unknown there).
- Left as they are: Remove green screen saves ProRes 4444 (489 MB for 12 s) and GIF is large (42 MB for 12 s at the default size);
  both are what those formats cost.

Test items left in the Dev build's project list: two "Recording-..." projects and "Why Patels own half of the motels in America (v1)",
plus that style film under Styles.
