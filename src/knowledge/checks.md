# Checks before a film is called done

Run every check that applies (Video Catter measures these with check_film, and on every style render and video export). Report each as passed, failed (with the time and the fix) or skipped (with why).
Never report a skipped check as passed.

| Check | Passes when |
|---|---|
| Hook | something moves in the first second; the hook is on screen by 1.5 s (reels) or 3.5 s (explainers) |
| Frozen picture | no stretch longer than 2.5 s (reels) or 3.5 s (other films) without visible change, captions band left out |
| Blank frames | no black or flat frame in the middle of the film; no frame more than 60 percent pure white or black |
| Text inside | every text box inside the safe zone and at least 14 px inside the frame |
| Text overlap | text boxes overlap by at most a third of the smaller box |
| Text size and contrast | captions at least 48 px and other text at least 28 px on 1080 wide; contrast at least 3:1 |
| Caption band | with captions on a vertical film, scene text stays out of 76 to 90 percent of the height |
| Reading time | each line on screen at least 0.4 s + 0.2 s per word |
| Face | captions and graphics cover at most 3 percent of a face box |
| Variety | never the same beat kind three times running; something new at least every 3 s |
| Loudness | -14 LUFS integrated (+/- 1.5), true peak at most -1 dB, no clipped samples |
| Dead air | no silence inside speech longer than 0.4 s (reels) or 0.8 s (other films); no silence at the start longer than 0.3 s |
| Cut words | the transcript of the cut equals the planned words; no clipped first or last word |
| Captions | captions match the re-transcribed audio within 8 percent |
| Sources | every number, name and claim on screen has a source or is marked as an example |
| Licences | every sound, picture and font in the film has a known licence |

The playbook for the kind of video (playbooks/presets.json) can tighten these: its own hook time, pacing and
loudness win.

Sources: codepawl/creator-generalist, blotato/contentskills, doorlessai/explainer-video, kurbaitaev/ghost-editor,
alchaincyf/huashu-art-motion, Neelshah1810/Claude-Video-Skills, doorlessai/stickman-video-director (all MIT).
