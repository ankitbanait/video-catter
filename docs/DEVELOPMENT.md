# Building Video Catter

You don't need any of this to use the app. Read [SECURITY.md](../SECURITY.md) before changing the code.

## Layout

| Path | What | In git |
|---|---|---|
| `src/` | The app's code: `main.cjs` (main process), `editor.js` (editor + timeline), `shell.js` (home, tools, settings), `runtime*.js`, `engines/` (export, tools, timeline models), `recorder/`, `ai/`, `connector/`, fonts, music | Yes |
| `package.json` | App name, version and dependency list | Yes |
| `tools/` | Scripts to restore, pack, build and test | Yes |
| `SECURITY.md` | Security rules for changing the app, and what to upload with a release | Yes |
| `vendor/` | Third-party libraries, Electron runtime, native tracker / PDF tool, Whisper speech model (~640 MB) | No: restore from the DMG |
| `dist/` | Build output | No |

## First-time setup

Restores `vendor/` from the release DMG. Your `src/` is never overwritten:

```bash
python3 -I tools/restore_from_dmg.py "/path/to/Video Catter-<version>-arm64.dmg"
```

Reference links (Home > Link) use the yt-dlp program, which ships inside the app. A DMG older than 0.21 does not have it, so fetch it once. The script downloads one file from the yt-dlp release on GitHub (about 38 MB) and keeps it only if it matches the hash pinned in the script:

```bash
python3 -I tools/fetch_ytdlp.py
```

yt-dlp is in the public domain (The Unlicense).

## Build

Dev build: named "Video Catter Dev", with its own data folder (`~/Library/Application Support/Video Visor Dev`), so it never touches real projects:

```bash
python3 -I tools/build.py
```

Release build (uses the real data folder), with a DMG:

```bash
python3 -I tools/build.py --release --dmg
```

A build takes about 10 seconds. Builds are signed with the "Video Catter Self-Signed" certificate when it is in this Mac's keychain (ad hoc otherwise, or with `--adhoc`), so macOS keeps permissions such as Screen Recording across updates. To skip the first-launch warning for everyone, sign and notarise with the company's Developer ID (once: `xcrun notarytool store-credentials PROFILE`):

```bash
python3 -I tools/build.py --release --dmg --identity "Developer ID Application: Company (TEAMID)" --notarize PROFILE
```

The version is written only in `package.json`. To tell installed copies about a new version, set `"updateFeed"` there to an https URL of a JSON file such as `{"version":"<version>","url":"https://…/Video Catter.dmg","notes":"…"}`.

## Checks and helper tools

| Command | What it does |
|---|---|
| `python3 -I tools/preview/serve.py 8766` | The app in a browser with a stand-in backend; then `await (await import('/__preview/qa.js')).run([0, 20])` in its console runs the regression checks in batches |
| `VV_BENCH=1 VV_BENCH_ONLY=export,audio,tools "dist/Video Catter Dev.app/Contents/MacOS/Video Catter"` | Real-engine checks in the Dev build (export speed, sound mix, file tools, recovery…; see `src/bench.cjs`) |
| `python3 -I tools/theme_dark.py` | Regenerates the dark theme and minimum text size from the stylesheets; run after changing CSS |
| `python3 -I tools/dead_code.py` | Lists functions nothing calls (`--remove` deletes them) |
| `tools/preview/contrast.js` | In the preview console: lists text with too little contrast on the current screen |

## Not recoverable from the DMG

These are kept as compiled binaries in `vendor/` and work as they are. Changing them would need their original source or a rewrite:
- `vendor/resources/native-bin/visor-utilities` (blur tracking, PDF text, OCR, background removal)
- `vendor/resources/speech/whisper-cli` and its model

The third-party libraries in `vendor/node_modules` are the exact versions that shipped. Updating them later needs Node.js and npm.
