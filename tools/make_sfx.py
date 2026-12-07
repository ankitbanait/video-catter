#!/usr/bin/env python3
"""Round 4, Phase H: makes the built-in sound effects (src/sfx/) from synthesized tones and noise with FFmpeg.

No recordings or samples are used, so the sounds are original to Video Catter and can be used in any export.
Run again to add new ones:  python3 -I tools/make_sfx.py [path/to/ffmpeg] [--all to remake every sound]
"""
import array
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "src", "sfx")
FFMPEG = next((a for a in sys.argv[1:] if not a.startswith("--")), None) or os.path.join(ROOT, "vendor", "node_modules", "ffmpeg-static", "ffmpeg")
PI = "PI"
NOISE = "(random(0)*2-1)"

# name, category, seconds, aevalsrc expression, extra filters
SOUNDS = [
    ("Whoosh", "Transitions", 0.9, f"{NOISE}*pow(sin({PI}*t/0.9),3)", "highpass=f=250,lowpass=f=3000"),
    ("Fast swoosh", "Transitions", 0.45, f"{NOISE}*pow(sin({PI}*t/0.45),2)", "highpass=f=900,lowpass=f=7000"),
    ("Swipe", "Transitions", 0.3, f"{NOISE}*sin({PI}*t/0.3)*exp(-t*4)", "bandpass=f=2500:width_type=o:w=2"),
    ("Riser", "Transitions", 2.0, f"(0.6*sin(2*{PI}*(180*t+260*t*t))+0.4*{NOISE}*t/2)*t/2", "highpass=f=120"),
    ("Drop", "Transitions", 1.2, f"sin(2*{PI}*(900*t-330*t*t))*exp(-t*1.5)", "lowpass=f=4000"),
    ("Pop", "Interface", 0.14, f"sin(2*{PI}*(700*t-2200*t*t))*exp(-t*35)", ""),
    ("Click", "Interface", 0.05, f"({NOISE}*0.6+0.4*sin(2*{PI}*2200*t))*exp(-t*220)", "highpass=f=600"),
    ("Tap", "Interface", 0.12, f"sin(2*{PI}*950*t)*exp(-t*55)", ""),
    ("Notification", "Interface", 0.5, f"if(lt(t,0.14),sin(2*{PI}*880*t)*exp(-t*14),sin(2*{PI}*1320*t)*exp(-(t-0.14)*9))", ""),
    ("Success", "Interface", 0.7, f"if(lt(t,0.1),sin(2*{PI}*523.25*t),if(lt(t,0.2),sin(2*{PI}*659.25*t),sin(2*{PI}*783.99*t)*exp(-(t-0.2)*6)))*0.8", ""),
    ("Error", "Interface", 0.55, f"if(lt(mod(t,0.28),0.2),0.35*sgn(sin(2*{PI}*155*t)),0)", "lowpass=f=2500"),
    ("Ding", "Accents", 1.6, f"(sin(2*{PI}*1760*t)+0.35*sin(2*{PI}*3520*t)+0.15*sin(2*{PI}*5280*t))*exp(-t*3)*0.6", ""),
    ("Bell", "Accents", 2.5, f"(sin(2*{PI}*660*t)*exp(-t*1.6)+0.5*sin(2*{PI}*1822*t)*exp(-t*2.6)+0.3*sin(2*{PI}*3564*t)*exp(-t*4))*0.6", ""),
    ("Sparkle", "Accents", 1.4, f"sin(2*{PI}*(2600+1400*sin(2*{PI}*9*t))*t)*exp(-t*2.5)*0.45", "highpass=f=1200"),
    ("Boing", "Accents", 0.9, f"sin(2*{PI}*(260*t+0.9*sin(2*{PI}*11*t)*exp(-t*3)*40))*exp(-t*4)", ""),
    ("Boom", "Impacts", 2.0, f"(sin(2*{PI}*(58*t-6*t*t))*exp(-t*2.2)+0.5*{NOISE}*exp(-t*9))", "lowpass=f=900"),
    ("Hit", "Impacts", 0.5, f"(0.7*{NOISE}*exp(-t*28)+sin(2*{PI}*120*t)*exp(-t*18))", "lowpass=f=1800"),
    ("Thud", "Impacts", 0.6, f"sin(2*{PI}*(85*t-20*t*t))*exp(-t*11)", ""),
    ("Camera shutter", "Everyday", 0.3, f"{NOISE}*(exp(-t*120)+if(gte(t,0.09),exp(-(t-0.09)*90),0))", "highpass=f=900"),
    ("Keyboard typing", "Everyday", 2.4, f"{NOISE}*exp(-mod(t+0.03*sin(t*37),0.13)*260)*(0.6+0.4*sin(t*23))", "bandpass=f=3000:width_type=o:w=2.5"),
    ("Clock ticking", "Everyday", 4.0, f"if(lt(mod(t,1),0.5),sin(2*{PI}*1600*t)*exp(-mod(t,0.5)*120),sin(2*{PI}*1100*t)*exp(-mod(t,0.5)*120))", ""),
    ("Heartbeat", "Everyday", 2.0, f"sin(2*{PI}*62*t)*(exp(-mod(t,1)*16)+if(gte(mod(t,1),0.25),exp(-(mod(t,1)-0.25)*14)*0.8,0))", "lowpass=f=300"),
    ("Glitch", "Effects", 0.8, f"{NOISE}*if(lt(mod(t,0.11),0.06),1,0.15)*(0.5+0.5*sgn(sin(2*{PI}*7*t)))", "acrusher=bits=6:samples=8,lowpass=f=6000"),
    ("Record scratch", "Effects", 0.6, f"{NOISE}*sin({PI}*t/0.6)*(0.5+0.5*sin(2*{PI}*(14*t+30*t*t)))", "bandpass=f=1400:width_type=o:w=1.5"),
    # 0.15.3 (Phase 3): sounds that go with transitions and effects (added automatically when one is applied).
    ("Whip", "Transitions", 0.35, f"{NOISE}*pow(sin({PI}*t/0.35),2)", "highpass=f=1500,lowpass=f=9000"),
    ("Zoom in", "Transitions", 0.7, f"(0.7*{NOISE}+0.3*sin(2*{PI}*(300*t+850*t*t)))*pow(t/0.7,2.5)", "highpass=f=300"),
    ("Zoom out", "Transitions", 0.7, f"(0.7*{NOISE}+0.3*sin(2*{PI}*(1500*t-850*t*t)))*pow(1-t/0.7,2.5)", "highpass=f=300"),
    ("Flash", "Transitions", 0.9, f"(0.8*{NOISE}*exp(-t*9)+0.3*sin(2*{PI}*3000*t)*exp(-t*6))", "highpass=f=1800"),
    ("Spin", "Transitions", 0.8, f"{NOISE}*pow(sin({PI}*t/0.8),2)*(0.5+0.5*sin(2*{PI}*(6*t+14*t*t)))", "bandpass=f=1200:width_type=o:w=2"),
    ("Soft swell", "Transitions", 1.0, f"{NOISE}*pow(sin({PI}*t/1.0),2)", "highpass=f=80,lowpass=f=900"),
    ("Reveal", "Transitions", 0.8, f"(0.5*sin(2*{PI}*(400*t+750*t*t))*sin({PI}*t/0.8)+0.2*{NOISE}*pow(t/0.8,2))", "highpass=f=200"),
    ("Tape", "Effects", 1.2, f"(0.4*{NOISE}+0.2*sin(2*{PI}*60*t))*(0.8+0.2*sin(2*{PI}*6*t))*min(1,t*8)", "lowpass=f=5000"),
    ("Pixel", "Effects", 0.5, f"0.4*sgn(sin(2*{PI}*(1200-200*floor(t/0.06))*t))*exp(-t*4)", "acrusher=bits=5:samples=6"),
    ("Data smear", "Effects", 0.9, f"({NOISE}*if(lt(mod(t,0.045),0.03),1,0.2)*sin({PI}*t/0.9)+0.3*sgn(sin(2*{PI}*(200+600*t)*t)))", "acrusher=bits=5:samples=10,lowpass=f=7000"),
    ("Strobe", "Effects", 1.0, f"{NOISE}*exp(-mod(t,0.083)*150)", "highpass=f=1500"),
    ("Shimmer", "Accents", 1.6, f"(0.3*(sin(2*{PI}*2000*t)+sin(2*{PI}*2500*t)+sin(2*{PI}*3100*t))*(0.6+0.4*sin(2*{PI}*5*t))+0.15*{NOISE})*sin({PI}*t/1.6)", "highpass=f=1500"),
    ("Projector", "Everyday", 2.0, f"(0.5*{NOISE}*exp(-mod(t,0.0417)*90)+0.2*sin(2*{PI}*100*t))*min(1,t*6)", "bandpass=f=1800:width_type=o:w=3"),
    ("Cinematic hit", "Impacts", 2.0, f"(sin(2*{PI}*(45*t-4*t*t))*exp(-t*1.8)+0.6*{NOISE}*exp(-t*6))", "lowpass=f=1200"),
]


def peak_of(path):
    """Seconds from the start of the file to its loudest 20 ms, so a sound can be lined up with a cut."""
    raw = subprocess.run([FFMPEG, "-v", "error", "-i", path, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"], check=True, capture_output=True).stdout
    pcm = array.array("h", raw)
    win = 160
    best, at = -1, 0
    for i in range(0, max(1, len(pcm) - win), win):
        e = sum(x * x for x in pcm[i:i + win])
        if e > best:
            best, at = e, i
    return round(at / 8000, 2)


def main():
    # Existing files are kept as they are; pass --all to make every sound again.
    remake = "--all" in sys.argv
    os.makedirs(OUT, exist_ok=True)
    catalog = []
    for i, (name, cat, dur, expr, extra) in enumerate(SOUNDS, 1):
        file = f"{i}.m4a"
        target = os.path.join(OUT, file)
        if remake or not os.path.exists(target):
            chain = ",".join(f for f in [extra, f"afade=t=out:st={max(0, dur - 0.03):.3f}:d=0.03", "loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000", "aformat=channel_layouts=stereo"] if f)
            cmd = [FFMPEG, "-v", "error", "-y", "-f", "lavfi", "-i", f"aevalsrc='{expr}':s=48000:d={dur}", "-af", chain, "-t", str(dur), "-c:a", "aac", "-b:a", "192k", target]
            subprocess.run(cmd, check=True)
            print("made", file, name)
        catalog.append({"file": file, "name": name, "category": cat, "duration": dur, "peak": peak_of(target)})
    with open(os.path.join(OUT, "catalog.json"), "w") as f:
        json.dump(catalog, f, indent=1)
    with open(os.path.join(OUT, "README.txt"), "w") as f:
        f.write("Video Catter original sound effects. Generated for this project by tools/make_sfx.py from synthesized tones and noise;\n"
                "no third-party recordings or samples. May be used in exports from Video Catter.\n")


if __name__ == "__main__":
    main()
