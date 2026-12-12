#!/usr/bin/env python3
"""PocketMind icons + banner (PIL). Violet/indigo gradient, glowing neural
chat bubble. Run: python3 scripts/make-icons.py"""
import math
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

SITE = os.path.join(os.path.dirname(__file__), "..", "site")
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
REG = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"

VIOLET = (139, 92, 246)
INDIGO = (79, 70, 229)
PINK = (232, 121, 249)
DEEP = (23, 16, 46)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(w, h, stops):
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = (x / max(w - 1, 1) * 0.55 + y / max(h - 1, 1) * 0.45)
            # stops: list of (pos, colour)
            for i in range(len(stops) - 1):
                p0, c0 = stops[i]
                p1, c1 = stops[i + 1]
                if p0 <= t <= p1:
                    px[x, y] = lerp(c0, c1, (t - p0) / max(p1 - p0, 1e-6))
                    break
            else:
                px[x, y] = stops[-1][1]
    return img


def draw_mark(draw, cx, cy, s):
    """Neural chat bubble centred at (cx, cy), scale s (~bubble half-width)."""
    # bubble
    bw, bh = s * 1.55, s * 1.25
    box = [cx - bw / 2, cy - bh / 2, cx + bw / 2, cy + bh / 2]
    draw.rounded_rectangle(box, radius=s * 0.42, fill=(255, 255, 255))
    # tail
    draw.polygon(
        [(cx - bw * 0.28, cy + bh / 2 - s * 0.05),
         (cx - bw * 0.42, cy + bh / 2 + s * 0.42),
         (cx - bw * 0.02, cy + bh / 2 - s * 0.02)],
        fill=(255, 255, 255),
    )
    # neural nodes inside
    nodes = [(-0.42, -0.18), (0.0, 0.22), (0.42, -0.18), (0.0, -0.34)]
    pts = [(cx + nx * s, cy + ny * s) for nx, ny in nodes]
    for i in range(len(pts)):
        for j in range(i + 1, len(pts)):
            draw.line([pts[i], pts[j]], fill=lerp(VIOLET, PINK, 0.4),
                      width=max(2, int(s * 0.055)))
    for i, (x, y) in enumerate(pts):
        r = s * (0.17 if i == 3 else 0.14)
        draw.ellipse([x - r, y - r, x + r, y + r],
                     fill=lerp(INDIGO, PINK, i / (len(pts) - 1)))
        hr = r * 0.38
        draw.ellipse([x - r * 0.45 - hr, y - r * 0.45 - hr,
                      x - r * 0.45 + hr, y - r * 0.45 + hr],
                     fill=(255, 255, 255))


def make_icon(size, path, rounded=True):
    ss = 4  # supersample
    S = size * ss
    img = gradient(S, S, [(0, INDIGO), (0.55, VIOLET), (1, PINK)])
    # soft glow blobs
    glow = Image.new("RGB", (S, S), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([S * 0.55, -S * 0.25, S * 1.25, S * 0.45], fill=(90, 40, 90))
    gd.ellipse([-S * 0.3, S * 0.6, S * 0.4, S * 1.3], fill=(30, 30, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.08))
    img = Image.blend(img, Image.blend(img, glow, 0.55), 0.7)
    d = ImageDraw.Draw(img)
    draw_mark(d, S / 2, S * 0.47, S * 0.30)
    img = img.resize((size, size), Image.LANCZOS)
    if rounded:
        mask = Image.new("L", (size * ss, size * ss), 0)
        md = ImageDraw.Draw(mask)
        md.rounded_rectangle([0, 0, size * ss, size * ss],
                             radius=int(size * ss * 0.22), fill=255)
        mask = mask.resize((size, size), Image.LANCZOS)
        out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        out.paste(img, (0, 0), mask)
        out.save(path)
    else:
        img.save(path)
    print("wrote", path)


def make_banner(path):
    W, H = 1200, 630
    img = gradient(W, H, [(0, DEEP), (0.55, (43, 27, 99)), (1, (76, 29, 149))])
    glow = Image.new("RGB", (W, H), (0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([W * 0.62, -H * 0.45, W * 1.15, H * 0.35], fill=(120, 40, 130))
    gd.ellipse([-W * 0.15, H * 0.55, W * 0.35, H * 1.25], fill=(35, 35, 110))
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    img = Image.blend(img, Image.blend(img, glow, 0.6), 0.75)
    d = ImageDraw.Draw(img)
    # icon tile
    tile = 210
    tx, ty = 90, (H - tile) // 2 - 20
    tile_img = gradient(tile, tile, [(0, INDIGO), (0.55, VIOLET), (1, PINK)])
    td = ImageDraw.Draw(tile_img)
    draw_mark(td, tile / 2, tile * 0.47, tile * 0.30)
    mask = Image.new("L", (tile, tile), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, tile, tile], radius=46, fill=255)
    img.paste(tile_img, (tx, ty), mask)
    # text
    title_font = ImageFont.truetype(BOLD, 92)
    sub_font = ImageFont.truetype(REG, 37)
    small_font = ImageFont.truetype(BOLD, 22)
    x = tx + tile + 56
    d.text((x, 168), "PocketMind", font=title_font, fill=(255, 255, 255))
    d.text((x + 4, 282), "AI that lives on your phone.", font=sub_font,
           fill=(216, 200, 255))
    d.text((x + 4, 336), "Download once. Chat offline.", font=sub_font,
           fill=(216, 200, 255))
    d.text((x + 4, 428), "NO SERVER  ·  NO ACCOUNT  ·  YOUR WORDS STAY YOURS",
           font=small_font, fill=(240, 171, 252))
    img.save(path)
    print("wrote", path)


if __name__ == "__main__":
    os.makedirs(SITE, exist_ok=True)
    make_icon(512, os.path.join(SITE, "icon-512.png"))
    make_icon(192, os.path.join(SITE, "icon-192.png"))
    make_icon(180, os.path.join(SITE, "apple-touch-icon.png"), rounded=False)
    make_banner(os.path.join(SITE, "banner.png"))
