# Security

## Reporting a problem

Please report security problems privately through GitHub: on this repository open **Security > Report a vulnerability**.
Do not open a public issue for them.

## How Video Catter is protected

Video Catter is a local desktop app. It has no accounts and no server. It sends nothing anywhere unless the person asks
(AI features with their own key, Styles downloads, a problem report they save and send themselves).

- **Windows:** every window runs with `contextIsolation`, `sandbox` and no Node. The page policy is `script-src 'self'`.
  Navigation and pop-up windows are blocked.
- **Main process:** every IPC handler checks that the caller is the app's own main window, and the preloads expose a
  fixed list of calls.
- **Assistant connector:** it is off by default and listens only on 127.0.0.1. Every request needs a 256-bit key. It
  refuses requests from web pages (Origin and Host checks) and only reaches folders the person picked.
- **AI keys:** they are encrypted with the system keychain (Electron `safeStorage`) in a 0600 file, and only the last four
  characters ever reach the window.
- **Styles packs:**
  - The download list must match a SHA-256 pinned in `package.json` (`stylesFeedSha256`).
  - Every file is checked against the list.
  - Packs contain no programs, and the app runs none from them.
  - A pack's page renders in its own sandboxed session that can reach no network and no files outside its pack, the app
    fonts and the film's own pictures.
- **ffmpeg and other tools:** they always run with an argument list (never a shell).
- **Mac build fuses:** NODE_OPTIONS and `--inspect` are off, and the asar integrity check is on. The Windows build turns
  off the same two switches (`tools/win_fuses.cjs`).
- **Installs:** `install.sh` installs only a download that matches the release's `SHA256SUMS`.

## Rules for every change

These rules apply to people and AI assistants working on this code.

1. **Windows:**
   - Never turn on `nodeIntegration`, turn off `contextIsolation` or `sandbox`, or set `webSecurity: false`.
   - Never loosen the content security policy.
   - Never add a `<webview>`.
2. **IPC:**
   - Every new handler checks the sender, as the existing ones do, and validates every argument (type, range, allowed
     values).
   - Never expose `ipcRenderer`, `fs`, `child_process` or `require` to a page.
3. **Paths from outside:** a path that comes from the window, the connector, a project file or a download is resolved
   (`realpath`) and checked against the folders it may use before it is read, written or deleted.
4. **Running programs:**
   - Use `execFile` or `spawn` with an argument array.
   - Never use `shell: true`, `exec` or string-built command lines.
   - Never run a program that was downloaded at run time.
5. **HTML:** text that did not come from this repository goes through `esc()` (or `textContent`) before it reaches
   `innerHTML`.
6. **Links and files:** `shell.openExternal` takes https links only, and `shell.openPath` only opens files the app made.
7. **Secrets:**
   - API keys and tokens live only in `safeStorage`.
   - They never go into logs, problem reports, error messages, URLs or the window.
   - Never commit `.env` files, keys or tokens.
8. **Network:** nothing goes out unless the person asked for it. New outbound calls use https and are listed in
   `docs/NETWORK.md`.
9. **Downloads:** anything downloaded is checked against a hash that was fixed before the download (pinned in the app or in
   the build script).
   Media the person asked for (generated pictures, video and sound, and public-domain sounds found with the online
   sound search) cannot be pinned. It is fetched over https only, with a size limit, saved only inside the app's own
   folders, read as media and never run.
10. **Other apps' settings files:** write them only when the person asks. Merge instead of overwrite, keep a private
    backup, and keep the file's own permissions (see `writeSafely` in `src/connector/targets.cjs`).
11. **Dependencies:**
    - Add a package only when it is needed, with an exact version.
    - Check that the package name is the real one.
    - Avoid packages with install scripts.
12. **Build pipeline:** jobs that install packages or download tools get `contents: read`. Only the release job can write.

## When publishing

- **App release:**
  - Run `python3 -I tools/build.py --release --dmg`.
  - Upload the `.dmg`, `dist/SHA256SUMS` **and** `install.sh` to the release. The README's install command needs all three.
- **Styles update:**
  - Run `node tools/build_styles.cjs`. It prints the new list's SHA-256.
  - Add that SHA-256 to `stylesFeedSha256` in `package.json`, and ship an app update before (or with) the new list.
    Older apps keep using the list they trust.

## Known open items

- **RunAsNode fuse:** it is still on, because the assistant bridge runs the app as Node. A program already running as the
  same user could use it to act as Video Catter. The fix is to start the bridge as a mode of the app and turn the fuse off.
- **Signing:** since 0.15.2 the Mac app is signed with a self-signed certificate ("Video Catter Self-Signed", kept in the
  builder's keychain), so macOS keeps permissions across updates. It is not a Developer ID: macOS still blocks the first
  launch, and the app has no hardened runtime or notarisation.
- **Windows build:** it has no committed lockfile, and some of its downloads (whisper.cpp, qpdf, models) are not pinned
  to a SHA-256 yet.
