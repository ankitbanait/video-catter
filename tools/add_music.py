"""Adds the CC0 music pack (0.15.3) to src/music: Corporate, Sassy and Funk, ten tracks each.

Every track is CC0 1.0 (public domain), checked on its own page; copies of those pages are in licences/music.
Each file is levelled to -14 LUFS (true peak -1.5 dB, two-pass loudnorm) and stored as 128 kbps AAC stereo.
The original procedural loops stay in the catalogue after the new tracks.

Usage: python3 -I tools/add_music.py <ffmpeg> <download folder with audio/NN.mp3>
"""
import json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MUSIC = os.path.join(ROOT, 'src', 'music')
FMA = 'https://freemusicarchive.org/music/'
LFM = 'Loyalty Freak Music'
HOL = 'HoliznaCC0'

# (download number, name, category, artist, page where CC0 is stated)
TRACKS = [
    ('01', 'Go to the Picnic', 'Corporate', LFM, FMA + 'Loyalty_Freak_Music/POSITIVE_ATTITUDE_/'),
    ('02', 'Hug Convoy', 'Corporate', LFM, FMA + 'Loyalty_Freak_Music/POSITIVE_ATTITUDE_/'),
    ('03', 'Sweet Sun', 'Corporate', LFM, FMA + 'Loyalty_Freak_Music/POSITIVE_ATTITUDE_/'),
    ('04', 'Ice Cream with You', 'Corporate', LFM, FMA + 'Loyalty_Freak_Music/POSITIVE_ATTITUDE_/'),
    ('05', 'Street of Love', 'Corporate', LFM, FMA + 'Loyalty_Freak_Music/POSITIVE_ATTITUDE_/'),
    ('06', 'Yippee!', 'Corporate', LFM, FMA + 'Loyalty_Freak_Music/POSITIVE_ATTITUDE_/'),
    ('08', 'Happy Dance', 'Corporate', HOL, FMA + 'holiznacc0/power-pop/happy-dance-2/'),
    ('11', 'Love Love Love', 'Corporate', HOL, FMA + 'holiznacc0/power-pop/love-love-love/'),
    ('10', 'Day Dreams', 'Corporate', HOL, FMA + 'holiznacc0/power-pop/day-dreams/'),
    ('13', 'Moving Forward', 'Corporate', HOL, FMA + 'holiznacc0/city-slacker/moving-forward/'),
    ('15', 'Sunglasses', 'Sassy', LFM, FMA + 'Loyalty_Freak_Music/INSTRUMENTAL_RB_BEATS_TO_SING_OR_RAP_ON/'),
    ('20', 'Walking Shoes', 'Sassy', LFM, FMA + 'Loyalty_Freak_Music/INSTRUMENTAL_RB_BEATS_TO_SING_OR_RAP_ON/'),
    ('17', 'Dancing Fool', 'Sassy', LFM, FMA + 'Loyalty_Freak_Music/INSTRUMENTAL_RB_BEATS_TO_SING_OR_RAP_ON/'),
    ('21', 'Summer Pride', 'Sassy', LFM, FMA + 'Loyalty_Freak_Music/INSTRUMENTAL_RB_BEATS_TO_SING_OR_RAP_ON/'),
    ('16', 'Talk to Me', 'Sassy', LFM, FMA + 'Loyalty_Freak_Music/INSTRUMENTAL_RB_BEATS_TO_SING_OR_RAP_ON/'),
    ('19', 'Harsh Love', 'Sassy', LFM, FMA + 'Loyalty_Freak_Music/INSTRUMENTAL_RB_BEATS_TO_SING_OR_RAP_ON/'),
    ('18', 'Enby', 'Sassy', LFM, FMA + 'Loyalty_Freak_Music/INSTRUMENTAL_RB_BEATS_TO_SING_OR_RAP_ON/'),
    ('14', 'Fresh Fit', 'Sassy', HOL, FMA + 'holiznacc0/city-slacker/fresh-fit/'),
    ('12', 'Windows Down', 'Sassy', HOL, FMA + 'holiznacc0/city-slacker/hooptie-with-the-windows-down/'),
    ('09', 'Drama', 'Sassy', HOL, FMA + 'holiznacc0/power-pop/drama/'),
    ('22', 'Eat', 'Funk', HOL, 'https://opengameart.org/content/funk-collection'),
    ('23', 'Sleep', 'Funk', HOL, 'https://opengameart.org/content/funk-collection'),
    ('24', 'Breath', 'Funk', HOL, 'https://opengameart.org/content/funk-collection'),
    ('25', 'Make Money', 'Funk', HOL, 'https://opengameart.org/content/funk-collection'),
    ('26', 'Make Love', 'Funk', HOL, 'https://opengameart.org/content/funk-collection'),
    ('27', 'Make Funk', 'Funk', HOL, 'https://opengameart.org/content/funk-collection'),
    ('07', 'Funky Pop', 'Funk', HOL, FMA + 'holiznacc0/power-pop/funky-pop/'),
    ('30', 'Funky House', 'Funk', 'Of Far Different Nature', 'https://opengameart.org/content/funky-house'),
    ('28', 'Roller Fever', 'Funk', LFM, FMA + 'Loyalty_Freak_Music/ROLLER_DISCO_DANCE_DANCE/'),
    ('29', "Can't Stop My Feet", 'Funk', LFM, FMA + 'Loyalty_Freak_Music/ROLLER_DISCO_DANCE_DANCE/'),
]


def measure(ffmpeg, src):
    r = subprocess.run([ffmpeg, '-hide_banner', '-nostats', '-i', src, '-af',
                        'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
                       capture_output=True, text=True, check=True)
    return json.loads(re.search(r'\{[^{}]*"input_i"[^{}]*\}', r.stderr).group(0))


def duration(ffmpeg, path):
    r = subprocess.run([ffmpeg, '-hide_banner', '-i', path], capture_output=True, text=True)
    h, m, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', r.stderr).groups()
    return round(int(h) * 3600 + int(m) * 60 + float(s), 2)


def main():
    ffmpeg, folder = sys.argv[1], sys.argv[2]
    old = [t for t in json.load(open(os.path.join(MUSIC, 'catalog.json'))) if not t.get('licence')]
    new = []
    for i, (num, name, category, artist, page) in enumerate(TRACKS, start=len(old) + 1):
        src, out = os.path.join(folder, 'audio', num + '.mp3'), f'{i}.m4a'
        m = measure(ffmpeg, src)
        norm = (f"loudnorm=I=-14:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}"
                f":measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
        subprocess.run([ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-vn', '-map_metadata', '-1',
                        '-af', norm, '-ar', '48000', '-ac', '2', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
                        os.path.join(MUSIC, out)], check=True)
        new.append({'file': out, 'name': name, 'mood': category, 'artist': artist, 'licence': 'CC0 1.0',
                    'source': page, 'duration': duration(ffmpeg, os.path.join(MUSIC, out))})
        print(out, name, category)
    with open(os.path.join(MUSIC, 'catalog.json'), 'w') as f:
        json.dump(new + old, f, indent=1, ensure_ascii=False)


if __name__ == '__main__':
    main()
