# Video Catter

Local desktop video editor, screen recorder and file tools for Mac and Windows. Everything runs on your computer: recordings, edits and file tools stay local.

## Download and install

**Newest version for each system** (direct downloads):

| System | Version | Download |
|---|---|---|
| Mac, Apple silicon (M1 or later), macOS 14+ | 0.19.0 | [Video.Catter-0.19.0-arm64.dmg](https://github.com/ankitbanait/video-catter/releases/download/v0.19.0/Video.Catter-0.19.0-arm64.dmg) |
| Windows 10 or 11, 64-bit | 0.18.0 | [Video-Catter-0.18.0-win-x64-setup.exe](https://github.com/ankitbanait/video-catter/releases/download/v0.18.0/Video-Catter-0.18.0-win-x64-setup.exe) (installer) or [Video-Catter-0.18.0-win-x64.zip](https://github.com/ankitbanait/video-catter/releases/download/v0.18.0/Video-Catter-0.18.0-win-x64.zip) (portable) |

All versions and their notes are on the [Releases](https://github.com/ankitbanait/video-catter/releases) page.

**Quickest (Mac):** open Terminal, paste this line and press Return. It downloads the newest release, puts Video Catter in Applications and opens it, with no security warning to click through:

```bash
curl -fsSL https://github.com/ankitbanait/video-catter/releases/latest/download/install.sh | bash
```

The script is [`install.sh`](install.sh) in this repository: it installs only Video Catter, asks for no password and sends nothing anywhere.

**By hand:**

1. Download **Video.Catter-0.19.0-arm64.dmg** from [Releases](https://github.com/ankitbanait/video-catter/releases/latest).
2. Open the DMG and drag **Video Catter** onto **Applications**.
3. Open Video Catter from Applications. The app is not signed with an Apple Developer ID yet, so macOS blocks the first launch:
   - Click **Done** on the warning (don't move it to the Bin).
   - Open **System Settings → Privacy & Security**, scroll down, and click **Open Anyway** next to "Video Catter was blocked".
   - Open the app again and confirm **Open**. macOS remembers this, so you only do it once.

   **Or, in one step:** after dragging the app to Applications, run this once in Terminal, then open the app normally:

   ```bash
   xattr -dr com.apple.quarantine "/Applications/Video Catter.app"
   ```

   It removes the "downloaded from the internet" mark that macOS uses to block apps without a Developer ID.

**Requires:** a Mac with Apple silicon (M1 or later) and macOS 14 (Sonoma) or later. Intel Macs are not supported yet.

### Windows (preview)

Download **Video-Catter-0.18.0-win-x64-setup.exe** from the table above (or the portable **…-win-x64.zip**) and run it. The installer is not code-signed yet, so Windows SmartScreen may say "Windows protected your PC": click **More info → Run anyway**.

Windows 10 or 11, 64-bit. Every tool is on Windows too: the editor, recording, Screenshot, export, captions and all file tools. Background removal, text from images (OCR), PDF to image, PDF compress / protect / unlock / repair, PDF summary / compare / markdown and tracking blur use Windows versions (pdf.js, Tesseract, qpdf, an IS-Net cut-out model, and the MODNet person model for Cut out person) in place of the macOS helper, so results can differ slightly from the Mac.

---

## For developers

The sections below are for building Video Catter from this repository. You don't need them to use the app.

### Layout

| Path | What | In git |
|---|---|---|
| `src/` | The app's code: `main.cjs` (main process), `editor.js` (editor + timeline), `shell.js` (home, tools, settings), `runtime*.js`, `engines/` (export, tools, timeline models), `recorder/`, `ai/`, `connector/`, fonts, music | Yes |
| `package.json` | App name, version and dependency list | Yes |
| `tools/` | Scripts to restore, pack, build and test | Yes |
| `SECURITY.md` | Security rules for changing the app, and what to upload with a release | Yes |
| `vendor/` | Third-party libraries, Electron runtime, native tracker / PDF tool, Whisper speech model (~640 MB) | No: restore from the DMG |
| `dist/` | Build output | No |

### First-time setup

Restores `vendor/` from the release DMG. Your `src/` is never overwritten:

```bash
python3 -I tools/restore_from_dmg.py "/path/to/Video Catter-0.14.0-arm64.dmg"
```

### Build

Dev build: named "Video Catter Dev", with its own data folder (`~/Library/Application Support/Video Catter Dev`), so it never touches real projects:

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

The version is written only in `package.json`. To tell installed copies about a new version, set `"updateFeed"` there to an https URL of a JSON file such as `{"version":"0.16.0","url":"https://…/Video Catter.dmg","notes":"…"}`.

### Checks and helper tools

| Command | What it does |
|---|---|
| `python3 -I tools/preview/serve.py 8766` | The app in a browser with a stand-in backend; then `await (await import('/__preview/qa.js')).run([0, 20])` in its console runs the regression checks in batches |
| `VV_BENCH=1 VV_BENCH_ONLY=export,audio,tools "dist/Video Catter Dev.app/Contents/MacOS/Video Catter"` | Real-engine checks in the Dev build (export speed, sound mix, file tools, recovery…; see `src/bench.cjs`) |
| `python3 -I tools/theme_dark.py` | Regenerates the dark theme and minimum text size from the stylesheets; run after changing CSS |
| `python3 -I tools/dead_code.py` | Lists functions nothing calls (`--remove` deletes them) |
| `tools/preview/contrast.js` | In the preview console: lists text with too little contrast on the current screen |

### What goes over the network

Nothing leaves the computer unless the person turns it on. These are every outbound connection, all over https:

| When | Host |
|---|---|
| The person connects an AI with their own key (Settings > AI and tools) | That provider's API only (Anthropic, OpenAI or Google) |
| The person connects ElevenLabs (sound effects, music, voice) with their own key | `api.elevenlabs.io` |
| The person connects Higgsfield (pictures, video) with their own key ID and secret | `api.higgsfield.ai`, plus the result links it returns |
| The person connects Magnific (sound, music, pictures, upscale) with their own key | `api.magnific.com`, plus the result links it returns |
| The person signs in to Magnific in the browser (Settings > AI and tools) | `auth.magnific.com` (device sign-in), then `api.magnific.com` |
| The person signs in to Higgsfield in the browser | `mcp.higgsfield.ai` and the sign-in server it names (`higgsfield.ai/_clerk`); the reply comes to a one-time listener on 127.0.0.1 |
| The person presses Generate or Draft in the editor's Generate tab | the chosen service's API above; inputs they picked from the project are sent with the request or to the upload link the service gives (Magnific keeps them in the person's own Magnific project) |
| The person downloads a style in Styles | The style's pinned download (hash checked) |
| The person or their assistant searches sounds online (`search_sounds` with `online`) | `api.openverse.org` gets the search words; a chosen sound is downloaded from the address Openverse returned (Freesound, Wikimedia and similar) |
| `"updateFeed"` is set in `package.json` | That JSON file |

Results from ElevenLabs, Higgsfield and Magnific are new files made for the person, so they cannot be hash-pinned like
downloads (SECURITY.md rule 9). They are saved only inside the app's `generated` folder, over https, at most 2 GB each,
and then imported like any other file.

Online sounds are public-domain files picked from a search, so they cannot be hash-pinned either. Only CC0 and
public-domain results are asked for. A file is fetched over https from an address Openverse returned in that session,
may be at most 25 MB, must decode as audio, and is kept in the app's own `Online sounds` folder with a `credits.json`.

### Not recoverable from the DMG

These are kept as compiled binaries in `vendor/` and work as they are. Changing them would need their original source or a rewrite:
- `vendor/resources/native-bin/visor-utilities` (blur tracking, PDF text, OCR, background removal)
- `vendor/resources/speech/whisper-cli` and its model

The third-party libraries in `vendor/node_modules` are the exact versions that shipped. Updating them later needs Node.js and npm.
