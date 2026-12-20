"""Build Video Catter from this folder.

    python3 -I tools/build.py          dist/Video Catter Dev.app  (separate data folder: safe for testing)
    python3 -I tools/build.py --release dist/Video Catter.app     (uses the real "video-visor" data folder)
    add --harden                        give the Dev build the release fuses (no NODE_OPTIONS / --inspect, asar check)
    add --dmg                           also make a .dmg next to the app
    add --identity "Developer ID Application: Company (TEAMID)"   sign for distribution (hardened runtime)
    add --adhoc                         sign ad-hoc even when the "Video Catter Self-Signed" certificate is in the keychain

Without --identity, every build is signed with the "Video Catter Self-Signed" certificate when this Mac's keychain has it
(7 Dec 2026), so macOS keeps permissions such as Screen Recording from one build to the next. Without it: ad-hoc.
    add --notarize PROFILE              with --dmg: notarise with `xcrun notarytool` (keychain profile made once
                                        with `xcrun notarytool store-credentials PROFILE`) and staple the ticket

The Dev build is named "Video Catter Dev", has its own bundle id and keeps its projects in
~/Library/Application Support/video-visor-dev, so it never touches real projects.

Run tools/restore_from_dmg.py once first to fill vendor/.
"""
import hashlib
import json
import re
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import asar  # noqa: E402



# Round 4, Phase K: what the app never loads stays out of app.asar. The page uses its own icon file (src/vendor),
# source maps and type files are for editors only. 0.20: the PDF tools were removed with All tools, so pdf-lib and its
# packages (@pdf-lib, pako) are left out even if the vendor folder still has them.
DROP_DIRS = {"lucide", "pdf-lib", "@pdf-lib", "pako", "@types", "json-schema-to-ts", "ts-algebra"}
DROP_ENDS = (".map", ".d.ts", ".d.mts", ".d.cts")



def connector_files(stage):
    """App files outside src/connector that the assistant bridge loads (its tool list), followed through their requires."""
    con = os.path.join(stage, "src", "connector")
    todo = [os.path.join(con, n) for n in ("bridge.cjs", "protocol.cjs", "tools.cjs")]
    todo += [os.path.join(con, n) for n in sorted(os.listdir(con)) if n.startswith("tools-") and n.endswith(".cjs")]
    seen = set()
    while todo:
        f = todo.pop()
        if f in seen or not os.path.isfile(f):
            continue
        seen.add(f)
        with open(f, encoding="utf-8") as h:
            text = h.read()
        for r in re.findall(r"require\(\s*['\"](\.{1,2}/[^'\"]+)['\"]\s*\)", text):
            p = os.path.normpath(os.path.join(os.path.dirname(f), r))
            if not os.path.splitext(p)[1]:
                p = next((p + e for e in (".js", ".cjs", ".json") if os.path.isfile(p + e)), p)
            if not os.path.isfile(p):
                raise SystemExit("The connector needs " + os.path.relpath(p, stage) + ", which is missing.")
            todo.append(p)
    return {os.path.relpath(f, stage).replace(os.sep, "/") for f in seen} - {""}


def bundle_page(src):
    boot = os.path.join(src, "bootstrap.js")
    with open(boot, encoding="utf-8") as f:
        text = f.read()
    m = re.search(r"for\(const file of \[([^\]]*)\]\)", text)
    files = re.findall(r"'([^']+)'", m.group(1))
    parts = []
    for rel in files:
        with open(os.path.join(src, rel), encoding="utf-8") as f:
            parts.append("/* ---- " + rel + " ---- */\n" + f.read() + "\n;\n")
        # the files stay: the main process requires some of them too (engines/*.js)
    with open(os.path.join(src, "app.bundle.js"), "w", encoding="utf-8") as f:
        f.write("/* Video Catter page scripts, joined by tools/build.py in this order: " + ", ".join(files) + " */\n" + "".join(parts))
    with open(boot, "w", encoding="utf-8") as f:
        f.write(text[:m.start(1)] + "'app.bundle.js'" + text[m.end(1):])

    page = os.path.join(src, "index.html")
    with open(page, encoding="utf-8") as f:
        html = f.read()
    links = re.findall(r'<link rel="stylesheet" href="([^"?]+)(?:\?[^"]*)?">', html)
    css = []
    for rel in links:
        with open(os.path.join(src, rel), encoding="utf-8") as f:
            css.append("/* ---- " + rel + " ---- */\n" + f.read() + "\n")
        os.remove(os.path.join(src, rel))
    with open(os.path.join(src, "app.bundle.css"), "w", encoding="utf-8") as f:
        f.write("".join(css))
    html = re.sub(r'<link rel="stylesheet" href="[^"]+">\s*', "", html)
    html = html.replace("<title>", '<link rel="stylesheet" href="app.bundle.css"><title>', 1)

    node = shutil.which("node")
    if node:
        subprocess.run([node, os.path.join(ROOT, "tools", "icons_subset.cjs"), src, os.path.join(src, "vendor", "lucide-ui.js")], check=True)
        html = html.replace('<script src="vendor/lucide.js"></script>', '<script src="vendor/lucide-ui.js"></script>')
    else:
        print("icons: node not found, the page loads the full icon set")
    with open(page, "w", encoding="utf-8") as f:
        f.write(html)
    print("page", len(files), "scripts ->", "app.bundle.js;", len(links), "stylesheets -> app.bundle.css")

def runtime_only(base):
    def ignore(folder, names):
        rel = os.path.relpath(folder, base).replace(os.sep, "/")
        out = []
        for n in names:
            r = n if rel == "." else rel + "/" + n
            if n in (".DS_Store", "ffprobe-static") or r in DROP_DIRS or n.endswith(DROP_ENDS):
                out.append(n)
        return out
    return ignore

def arg(flag):
    return sys.argv[sys.argv.index(flag) + 1] if flag in sys.argv and sys.argv.index(flag) + 1 < len(sys.argv) else None


def macho_files(app):
    """Every Mach-O binary inside the app, deepest first, so each is signed before what contains it."""
    found = []
    for folder, _dirs, files in os.walk(app):
        for f in files:
            p = os.path.join(folder, f)
            if os.path.islink(p):
                continue
            try:
                with open(p, "rb") as fh:
                    magic = fh.read(4)
            except OSError:
                continue
            if magic in (b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe", b"\xfe\xed\xfa\xcf", b"\xbe\xba\xfe\xca"):
                found.append(p)
    bundles = [os.path.join(folder, d) for folder, dirs, _ in os.walk(app) for d in dirs if d.endswith((".framework", ".app")) and os.path.join(folder, d) != app]
    return sorted(found, key=lambda p: -p.count(os.sep)), sorted(bundles, key=lambda p: -p.count(os.sep))


FUSE_SENTINEL = b"dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX"
# Electron fuse order (FuseV1Options): 0 RunAsNode, 1 CookieEncryption, 2 NodeOptions env, 3 --inspect arguments,
# 4 embedded asar integrity, 5 only load app from asar, 6 browser V8 snapshot, 7 file:// extra privileges, 8 wasm trap handlers.
# RunAsNode stays on: the Claude connector bridge runs with ELECTRON_RUN_AS_NODE=1.
RELEASE_FUSES = {2: b"0", 3: b"0", 4: b"1", 5: b"1"}


def set_fuses(app, fuses):
    """Round 4 (I-7): switch off NODE_OPTIONS and --inspect, and check app.asar against Info.plist, before signing."""
    fw = os.path.join(app, "Contents", "Frameworks", "Electron Framework.framework", "Versions", "A", "Electron Framework")
    with open(fw, "rb") as f:
        data = bytearray(f.read())
    at = data.find(FUSE_SENTINEL)
    if at < 0 or data.find(FUSE_SENTINEL, at + 1) >= 0:
        raise SystemExit("Electron fuse wire not found exactly once")
    start, count = at + len(FUSE_SENTINEL) + 2, data[at + len(FUSE_SENTINEL) + 1]
    if data[at + len(FUSE_SENTINEL)] != 1:
        raise SystemExit("unknown Electron fuse version")
    for i, v in fuses.items():
        if i < count and data[start + i:start + i + 1] in (b"0", b"1"):
            data[start + i:start + i + 1] = v
    with open(fw, "wb") as f:
        f.write(data)
    return bytes(data[start:start + count]).decode()


SELF_SIGNED = "Video Catter Self-Signed"


def own_identity():
    """The SHA-1 of the self-signed certificate in the keychain, or None. Untrusted is expected: it only has to stay the same."""
    r = subprocess.run(["security", "find-identity", "-p", "codesigning"], capture_output=True, text=True)
    m = re.search(r'\b([0-9A-F]{40}) "' + re.escape(SELF_SIGNED) + '"', r.stdout)
    return m.group(1) if m else None


def sign(app, identity, own=None):
    """0.15 (DS-01): with a Developer ID, every binary is signed with the hardened runtime and a timestamp.
    7 Dec 2026: otherwise the self-signed certificate (`own`), so the app keeps one signer across builds; Apple's
    timestamp server and the hardened runtime are for Developer ID only, so this signs like ad-hoc with a real key."""
    if own and not identity:
        binaries, bundles = macho_files(app)
        for p in binaries + bundles + [app]:  # inside out, so the helper tools in Resources are signed too
            subprocess.run(["codesign", "--force", "--sign", own, p], check=True, capture_output=True)
        subprocess.run(["codesign", "--verify", "--deep", "--strict", app], check=True, capture_output=True)
        return
    if not identity:
        # Ad-hoc signature for running on this Mac. Distribution needs a Developer ID + notarisation (DS-01).
        subprocess.run(["codesign", "--force", "--deep", "--sign", "-", app], check=True, capture_output=True)
        return
    ent = os.path.join(HERE, "entitlements.plist")
    base = ["codesign", "--force", "--timestamp", "--options", "runtime", "--entitlements", ent, "--sign", identity]
    binaries, bundles = macho_files(app)
    for p in binaries + bundles + [app]:
        subprocess.run(base + [p], check=True, capture_output=True)
    subprocess.run(["codesign", "--verify", "--deep", "--strict", app], check=True)


DMG_SCRIPT = """
tell application "Finder"
  tell disk "%(vol)s"
    open
    set current view of container window to icon view
    set toolbar visible of container window to false
    set statusbar visible of container window to false
    set the bounds of container window to {200, 120, 860, 568}
    set opts to the icon view options of container window
    set arrangement of opts to not arranged
    set icon size of opts to 96
    set text size of opts to 12
    set background picture of opts to file ".background:background.tiff"
    set position of item "%(app)s" of container window to {170, 190}
    set position of item "Applications" of container window to {490, 190}
    close
    open
    update without registering applications
    delay 1
    close
  end tell
end tell
"""


def layout_dmg(rw, vol, app_name):
    """Round 4 (I-4): Finder writes the window layout into the image. Needs permission for Terminal to control Finder;
    without it the DMG still works, just without the layout."""
    out = subprocess.run(["hdiutil", "attach", rw, "-readwrite", "-noverify", "-noautoopen"], check=True,
                         capture_output=True, text=True).stdout
    mount = next((l.split("\t")[-1].strip() for l in out.splitlines() if "/Volumes/" in l), None)
    try:
        r = subprocess.run(["osascript", "-e", DMG_SCRIPT % {"vol": os.path.basename(mount or vol), "app": app_name}],
                           capture_output=True, text=True, timeout=90)
        print("dmg layout", "set" if r.returncode == 0 else "skipped: " + r.stderr.strip()[:160])
    except subprocess.TimeoutExpired:
        print("dmg layout skipped: Finder did not answer (allow Terminal to control Finder in System Settings)")
    finally:
        subprocess.run(["sync"])
        if mount:
            subprocess.run(["hdiutil", "detach", mount, "-force"], capture_output=True)


PRODUCT = "Video Catter"


def rename_bundle(app, info, new):
    """Electron finds its helper apps as "<CFBundleName> Helper", so the app, its executable and the four helpers
    are renamed together. The bundle ids and the data folder are left alone, so existing projects stay where they are."""
    old = info["CFBundleName"]
    if old == new:
        return
    macos = os.path.join(app, "Contents", "MacOS")
    os.rename(os.path.join(macos, info["CFBundleExecutable"]), os.path.join(macos, new))
    info["CFBundleExecutable"] = info["CFBundleName"] = new
    frameworks = os.path.join(app, "Contents", "Frameworks")
    for entry in sorted(os.listdir(frameworks)):
        if not (entry.startswith(old + " Helper") and entry.endswith(".app")):
            continue
        helper_old, helper_new = entry[:-4], new + entry[len(old):-4]
        bundle = os.path.join(frameworks, helper_new + ".app")
        os.rename(os.path.join(frameworks, entry), bundle)
        os.rename(os.path.join(bundle, "Contents", "MacOS", helper_old), os.path.join(bundle, "Contents", "MacOS", helper_new))
        plist = os.path.join(bundle, "Contents", "Info.plist")
        with open(plist, "rb") as f:
            helper = plistlib.load(f)
        helper["CFBundleExecutable"] = helper["CFBundleName"] = helper["CFBundleDisplayName"] = helper_new
        with open(plist, "wb") as f:
            plistlib.dump(helper, f)


def build_lift(target, swift=None, name="lift", macos="14"):
    """Security (Dec 2026): the Styles subject-lift tool is built here and signed with the app, instead of being a program
    inside a downloaded Styles pack. Compiled once per source change (arm64 + x86_64) and cached in dist/.cache.
    7 Dec 2026: also builds the editor's person cut-out tool (tools/cutout.swift)."""
    swift = swift or os.path.join(ROOT, "styles-src", "paper-collage", "tools", "lift.swift")
    if not os.path.isfile(swift):
        return
    with open(swift, "rb") as f:
        key = hashlib.sha256(f.read()).hexdigest()[:16]
    cache = os.path.join(ROOT, "dist", ".cache", name + "-" + key)
    if not os.path.isfile(cache):
        os.makedirs(os.path.dirname(cache), exist_ok=True)
        parts = []
        try:
            for arch in ("arm64", "x86_64"):
                out = cache + "-" + arch
                subprocess.run(["xcrun", "swiftc", "-O", "-target", arch + "-apple-macos" + macos, swift, "-o", out], check=True)
                parts.append(out)
            subprocess.run(["lipo", "-create", *parts, "-output", cache], check=True)
        except (OSError, subprocess.CalledProcessError) as e:
            print(name + " tool not built (" + str(e) + "); \"" + name + "\" cut-outs will be unavailable in this build")
            return
        finally:
            for p in parts:
                if os.path.exists(p):
                    os.remove(p)
    shutil.copyfile(cache, target)
    os.chmod(target, 0o755)


def main():
    release, make_dmg = "--release" in sys.argv, "--dmg" in sys.argv
    identity, profile = arg("--identity"), arg("--notarize")
    own = None if identity or "--adhoc" in sys.argv else own_identity()
    vendor = os.path.join(ROOT, "vendor")
    # The runtime shell keeps whatever name it was restored with (older releases were called "Video Visor").
    shells = sorted(n for n in os.listdir(os.path.join(vendor, "runtime")) if n.endswith(".app")) if os.path.isdir(os.path.join(vendor, "runtime")) else []
    runtime = os.path.join(vendor, "runtime", shells[0]) if shells else ""
    if not os.path.isdir(runtime):
        raise SystemExit("vendor/ is missing. Run: python3 -I tools/restore_from_dmg.py <release.dmg>")
    with open(os.path.join(ROOT, "package.json")) as f:
        pkg = json.load(f)
    with open(os.path.join(vendor, "unpack-rules.json")) as f:
        rules = json.load(f)
    version = pkg["version"]
    name = "Video Catter" if release else "Video Catter Dev"

    dist = os.path.join(ROOT, "dist")
    app = os.path.join(dist, name + ".app")
    shutil.rmtree(app, ignore_errors=True)
    os.makedirs(dist, exist_ok=True)
    subprocess.run(["ditto", runtime, app], check=True)
    res = os.path.join(app, "Contents", "Resources")
    # The app icon is drawn in src/icon.svg. build/icon.icns (Mac) and build/icon.png (Windows) are made from it:
    #   swiftc -O tools/icon_render.swift -o /tmp/icon_render, then render 16 to 1024 px into an .iconset and run iconutil.
    icns = os.path.join(ROOT, "build", "icon.icns")
    if os.path.isfile(icns):
        shutil.copyfile(icns, os.path.join(res, "icon.icns"))

    with tempfile.TemporaryDirectory() as tmp:
        stage = os.path.join(tmp, "app")
        shutil.copytree(os.path.join(ROOT, "src"), os.path.join(stage, "src"),
                        ignore=shutil.ignore_patterns(".DS_Store"))
        # 0.15 (CL-01): ffprobe-static is an Intel-only binary the app no longer uses (engines/probe.cjs reads media with ffmpeg).
        shutil.copytree(os.path.join(vendor, "node_modules"), os.path.join(stage, "node_modules"),
                        ignore=runtime_only(os.path.join(vendor, "node_modules")))
        # 0.15 (CL-02): package.json is the only place the version is written; the page and loader get it at build time.
        for rel in ("src/index.html", "src/bootstrap.js"):
            target = os.path.join(stage, rel)
            with open(target, encoding="utf-8") as f:
                text = f.read()
            with open(target, "w", encoding="utf-8") as f:
                f.write(text.replace("__VERSION__", version))
        # Round 4, Phase K (14.4 A1, A2): one script and one stylesheet for the page instead of 29 scripts loaded one
        # after another and 16 stylesheets, and a small icon file at startup (the full set loads on demand).
        bundle_page(os.path.join(stage, "src"))
        build_pkg = dict(pkg)
        if not release:
            build_pkg["name"] = "video-visor-dev"   # Electron derives the data folder from this
            build_pkg["productName"] = "Video Visor Dev"   # names the Dev data folder, which keeps its old name
        with open(os.path.join(stage, "package.json"), "w") as f:
            json.dump(build_pkg, f, indent=2)
        # Same files stay outside the archive as in the release (binaries the app runs directly,
        # the connector bridge, music). New connector files and music tracks follow the same rule.
        release_files = set(rules["files"])
        # 0.19.1: the bridge runs from app.asar.unpacked, so every app file its tool list loads stays out too
        # (0.19.0 left src/engines/simlayers-v26.js inside and the bridge stopped at start).
        bridge_needs = connector_files(stage)
        keep_out = lambda rel: (rel in release_files and not rel.startswith("node_modules/ffprobe-static/")) or (rel.startswith("src/connector/")
                                or rel in bridge_needs or (rel.startswith(("src/music/", "src/sfx/")) and rel.endswith(".m4a")))
        digest = asar.pack(stage, os.path.join(res, "app.asar"), keep_out)

    for tool in ("native-bin", "speech"):
        subprocess.run(["ditto", os.path.join(vendor, "resources", tool), os.path.join(res, tool)], check=True)
    build_lift(os.path.join(res, "native-bin", "lift"))
    build_lift(os.path.join(res, "native-bin", "cutout"), os.path.join(ROOT, "tools", "cutout.swift"), "cutout", "12")
    build_lift(os.path.join(res, "native-bin", "heads"), os.path.join(ROOT, "tools", "heads.swift"), "heads", "14")  # 0.16.1: head lock / follow a head
    build_lift(os.path.join(res, "native-bin", "seeing"), os.path.join(ROOT, "tools", "seeing.swift"), "seeing", "14")  # 0.20: find_moments, find_people (Vision, SoundAnalysis)
    build_lift(os.path.join(res, "native-bin", "separate"), os.path.join(ROOT, "tools", "separate.swift"), "separate", "14")  # 0.23: takes a film picture apart
    build_lift(os.path.join(res, "native-bin", "picture"), os.path.join(ROOT, "tools", "picture.swift"), "picture", "14")  # 0.20: faces and person cut-out in stills (picture tools)

    plist_path = os.path.join(app, "Contents", "Info.plist")
    with open(plist_path, "rb") as f:
        info = plistlib.load(f)
    info["ElectronAsarIntegrity"] = {"Resources/app.asar": {"algorithm": "SHA256", "hash": digest}}
    info["CFBundleShortVersionString"] = info["CFBundleVersion"] = version
    # 0.15: macOS asks for this when a recording includes the Mac's own sound.
    info["NSAudioCaptureUsageDescription"] = "Video Catter records your Mac's sound with the screen when you tick Mac sound."
    # 0.15 (DS-03): no "allow any insecure connection" (only local networking, which the assistant connector uses), and no
    # permission texts for things the app never uses.
    info["NSAppTransportSecurity"] = {"NSAllowsLocalNetworking": True}
    for key in ("NSBluetoothAlwaysUsageDescription", "NSBluetoothPeripheralUsageDescription"):
        info.pop(key, None)
    info["CFBundleDisplayName"] = name
    rename_bundle(app, info, PRODUCT)
    if not release:
        info["CFBundleIdentifier"] = "com.videovisor.desktop.dev"
    with open(plist_path, "wb") as f:
        plistlib.dump(info, f)

    if release or "--harden" in sys.argv:
        print("fuses", set_fuses(app, RELEASE_FUSES))
    sign(app, identity, own)
    print("built", os.path.relpath(app, ROOT), "· version", version, "· signed by " + identity if identity else "· signed by " + SELF_SIGNED if own else "· ad-hoc signed")

    if make_dmg:
        dmg = os.path.join(dist, "%s-%s-arm64.dmg" % (name, version))
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(tmp, "src")
            os.makedirs(os.path.join(src, ".background"))
            subprocess.run(["ditto", app, os.path.join(src, name + ".app")], check=True)
            os.symlink("/Applications", os.path.join(src, "Applications"))
            # Round 4 (I-4): a background with an arrow (and, until the app is signed, how to open it the first time).
            bg = os.path.join(ROOT, "build", "dmg-background-signed.tiff" if identity else "dmg-background.tiff")
            shutil.copy(bg, os.path.join(src, ".background", "background.tiff"))
            if os.path.exists(dmg):
                os.remove(dmg)
            vol, rw = "%s %s" % (name, version), os.path.join(tmp, "rw.dmg")
            subprocess.run(["hdiutil", "create", "-volname", vol, "-srcfolder", src, "-fs", "HFS+",
                            "-format", "UDRW", "-ov", rw], check=True, capture_output=True)
            layout_dmg(rw, vol, name + ".app")
            subprocess.run(["hdiutil", "convert", rw, "-format", "UDZO", "-o", dmg], check=True, capture_output=True)
        if identity:
            subprocess.run(["codesign", "--force", "--timestamp", "--sign", identity, dmg], check=True, capture_output=True)
        if profile:
            if not identity:
                sys.exit("--notarize needs --identity")
            subprocess.run(["xcrun", "notarytool", "submit", dmg, "--keychain-profile", profile, "--wait"], check=True)
            subprocess.run(["xcrun", "stapler", "staple", dmg], check=True)
            subprocess.run(["xcrun", "stapler", "staple", app], check=True)
        # install.sh refuses a download it cannot check, so every release carries SHA256SUMS (upload it with the .dmg)
        with open(dmg, "rb") as f:
            digest_dmg = hashlib.sha256(f.read()).hexdigest()
        with open(os.path.join(dist, "SHA256SUMS"), "w") as f:
            f.write("%s  %s\n" % (digest_dmg, os.path.basename(dmg)))
        print("built", os.path.relpath(dmg, ROOT), "and dist/SHA256SUMS")


if __name__ == "__main__":
    main()
