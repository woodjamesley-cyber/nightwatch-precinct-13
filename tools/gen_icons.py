#!/usr/bin/env python3
"""Generate NIGHTWATCH launcher icons, adaptive foregrounds and splash screens.

Runs inside the GitHub Actions APK build (needs Pillow and a DejaVu font).
Usage: python3 tools/gen_icons.py
"""
import glob
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES = os.path.join(ROOT, "android", "app", "src", "main", "res")
if not os.path.isdir(RES):
    raise SystemExit("Android project not found. Run `npx cap add android` first.")

S = 1024
AMBER = (242, 183, 5, 255)
AMBER_HI = (255, 211, 74, 255)
WHITE = (243, 247, 250, 255)
RED = (255, 59, 48, 255)

FONT_CANDIDATES = [
    os.environ.get("NW_FONT", ""),
    "/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/tmp/nw-sysroot/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf",
]


def load_font(size):
    for p in FONT_CANDIDATES:
        if p and os.path.isfile(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    try:
        return ImageFont.load_default(size=size)
    except Exception:
        return ImageFont.load_default()


def fit_font(text, target_w, start):
    size = start
    while size > 24:
        f = load_font(size)
        box = f.getbbox(text)
        if box[2] - box[0] <= target_w:
            return f, size
        size -= 4
    return load_font(24), 24


def motif(with_bg):
    img = Image.new("RGBA", (S, S), (7, 13, 18, 255) if with_bg else (0, 0, 0, 0))
    if with_bg:
        d = ImageDraw.Draw(img)
        # deep blue-black vertical gradient + amber/blue focal glow
        for y in range(S):
            t = y / (S - 1)
            c = (int(11 - 8 * t), int(22 - 16 * t), int(32 - 24 * t), 255)
            d.line((0, y, S, y), fill=c)
        glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow)
        gd.ellipse((170, 170, 854, 854), fill=(42, 82, 112, 68))
        gd.ellipse((300, 330, 724, 754), fill=(242, 183, 5, 34))
        glow = glow.filter(ImageFilter.GaussianBlur(150))
        img = Image.alpha_composite(img, glow)
        d = ImageDraw.Draw(img)
        for y in range(0, S, 8):
            d.line((0, y, S, y), fill=(255, 255, 255, 8))
        for x in (190, 834):
            d.line((x, 0, x, S), fill=(242, 183, 5, 38), width=2)
        for y in (190, 834):
            d.line((0, y, S, y), fill=(242, 183, 5, 38), width=2)

    # soft glow behind the ring and the recording light
    g2 = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd2 = ImageDraw.Draw(g2)
    gd2.ellipse((512 - 318, 500 - 318, 512 + 318, 500 + 318), outline=(242, 183, 5, 150), width=26)
    gd2.ellipse((742 - 100, 274 - 100, 742 + 100, 274 + 100), fill=(255, 59, 48, 170))
    g2 = g2.filter(ImageFilter.GaussianBlur(30))
    img = Image.alpha_composite(img, g2)
    d = ImageDraw.Draw(img)

    # viewfinder corner brackets
    bw = 30
    for x0, x1 in ((214, 300), (724, 810)):
        for y0, y1 in ((236, 322), (702, 788)):
            cx = x0 if x0 < 512 else x1
            cy = y0 if y0 < 512 else y1
            sx = 1 if x0 < 512 else -1
            sy = 1 if y0 < 512 else -1
            d.line((cx, cy, cx + sx * (x1 - x0), cy), fill=AMBER, width=bw)
            d.line((cx, cy, cx, cy + sy * (y1 - y0)), fill=AMBER, width=bw)

    # bodycam lens ring
    d.ellipse((512 - 312, 500 - 312, 512 + 312, 500 + 312), outline=AMBER, width=38)
    d.arc((512 - 312, 500 - 312, 512 + 312, 500 + 312), 195, 285, fill=AMBER_HI, width=38)
    for a in range(0, 360, 30):
        d.arc((512 - 262, 500 - 262, 512 + 262, 500 + 262), a, a + 7, fill=(242, 183, 5, 140), width=7)

    # N W
    f_nw, _ = fit_font("NW", 520, 380)
    d.text((512, 505), "NW", font=f_nw, fill=WHITE, anchor="mm", stroke_width=9, stroke_fill=(5, 10, 14, 255))

    # recording light
    d.ellipse((742 - 76, 274 - 76, 742 + 76, 274 + 76), fill=RED, outline=(42, 7, 5, 255), width=12)
    d.ellipse((712, 244, 748, 280), fill=(255, 255, 255, 120))

    # base label
    d.rectangle((252, 842, 772, 850), fill=AMBER)
    f_lab, _ = fit_font("PRECINCT 13", 520, 104)
    d.text((512, 908), "PRECINCT 13", font=f_lab, fill=AMBER, anchor="mm")
    return img


icon = motif(True)
fore = motif(False)

DENSITIES = {"mdpi": (48, 108), "hdpi": (72, 162), "xhdpi": (96, 216), "xxhdpi": (144, 324), "xxxhdpi": (192, 432)}


def round_icon(img):
    size = img.size[0]
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size - 1, size - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    return out


for density, (legacy, adaptive) in DENSITIES.items():
    folder = os.path.join(RES, "mipmap-" + density)
    if not os.path.isdir(folder):
        continue
    ic = icon.resize((legacy, legacy), Image.LANCZOS)
    ic.save(os.path.join(folder, "ic_launcher.png"), optimize=True)
    round_icon(ic).save(os.path.join(folder, "ic_launcher_round.png"), optimize=True)
    fore.resize((adaptive, adaptive), Image.LANCZOS).save(os.path.join(folder, "ic_launcher_foreground.png"), optimize=True)

bg_path = os.path.join(RES, "values", "ic_launcher_background.xml")
if os.path.isdir(os.path.dirname(bg_path)):
    with open(bg_path, "w", encoding="utf-8") as f:
        f.write('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#070D12</color>\n</resources>\n')

# Splash screens: dark field with the badge centred.
SS = 2732
splash = Image.new("RGBA", (SS, SS), (5, 8, 11, 255))
glow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
for r, a in ((900, 30), (700, 42), (520, 54)):
    gd.ellipse((SS // 2 - r, SS // 2 - r, SS // 2 + r, SS // 2 + r), fill=(32, 60, 82, a))
glow = glow.filter(ImageFilter.GaussianBlur(140))
splash = Image.alpha_composite(splash, glow)
badge = icon.resize((680, 680), Image.LANCZOS)
mask = Image.new("L", (680, 680), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 679, 679), radius=110, fill=255)
splash.paste(badge, ((SS - 680) // 2, (SS - 680) // 2), mask)
for path in glob.glob(os.path.join(RES, "drawable*", "splash.png")):
    splash.convert("RGB").save(path, "PNG", optimize=True)

print("icons and splash screens written to", RES)
