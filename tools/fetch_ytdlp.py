#!/usr/bin/env python3
"""Fetch the yt-dlp program the app ships for reference links (Home > Link), pinned by hash.

Run with: python3 -I tools/fetch_ytdlp.py
It writes vendor/resources/native-bin/yt-dlp, which tools/build.py copies into the app and signs with it.
To move to a newer yt-dlp, change VERSION, SIZE and SHA256 together, from the release's own SHA2-256SUMS file.
yt-dlp is released into the public domain (The Unlicense): https://github.com/yt-dlp/yt-dlp
"""
import hashlib, os, sys, urllib.request

VERSION = "2026.12.12"
NAME = "yt-dlp_macos"
SIZE = 37929376
SHA256 = "1f5896e8d8f6a29c97ce1b9831923284cbe852d086a52b9d7286065e5bbed619"
URL = "https://github.com/yt-dlp/yt-dlp/releases/download/%s/%s" % (VERSION, NAME)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "vendor", "resources", "native-bin", "yt-dlp")


def digest(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def main():
    out = os.path.realpath(OUT)
    if os.path.isfile(out) and digest(out) == SHA256:
        print("yt-dlp", VERSION, "is already in place")
        return
    if not os.path.isdir(os.path.dirname(out)):
        raise SystemExit("vendor/resources/native-bin is missing. Run tools/restore_from_dmg.py first.")
    tmp = out + ".part"
    with urllib.request.urlopen(URL, timeout=120) as r, open(tmp, "wb") as f:
        n = 0
        for block in iter(lambda: r.read(1 << 20), b""):
            n += len(block)
            if n > SIZE:
                break
            f.write(block)
    got = digest(tmp)
    if os.path.getsize(tmp) != SIZE or got != SHA256:
        os.remove(tmp)
        raise SystemExit("The download does not match the pinned hash. Nothing was kept.")
    os.chmod(tmp, 0o755)
    os.replace(tmp, out)
    print("yt-dlp", VERSION, "saved to", out)


if __name__ == "__main__":
    sys.exit(main())
