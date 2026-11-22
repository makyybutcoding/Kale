"""Kale logo üretici: işaret + 'kale' yazısı (Bricolage Grotesque 800, vektöre çevrilmiş).
Kullanım: python3 brand/olustur.py  -> brand/*.svg
"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "..", "web", "assets", "fonts", "bricolage-grotesque-normal-latin.woff2")

COBALT, INK, PAPER, STONE, TEAL = "#2238B8", "#15181D", "#FBFBF8", "#ECEEE8", "#3FC7B8"

# --- İşaret: üç mazgallı kule, kapısı anahtar deliği (100x100 tasarım alanı) ---
TOWER = (
    "M28 30 V18 a2 2 0 0 1 2-2 h7 a2 2 0 0 1 2 2 v7 h5.5 v-7 a2 2 0 0 1 2-2 h7 a2 2 0 0 1 2 2 v7 h5.5 v-7"
    " a2 2 0 0 1 2-2 h7 a2 2 0 0 1 2 2 V78 a4 4 0 0 1-4 4 H32 a4 4 0 0 1-4-4 Z"
)
KEYHOLE = "M50 41 a9 9 0 0 1 5.66 15.99 L58 72 H42 L44.34 56.99 A9 9 0 0 1 50 41 Z"


def mark(bg=COBALT, fg=PAPER, radius=22, size=100, x=0, y=0, shadow=None):
    s = size / 100
    out = []
    if shadow:
        out.append(f'<rect x="{x + 4*s:.2f}" y="{y + 4*s:.2f}" width="{size}" height="{size}" rx="{radius*s:.2f}" fill="{shadow}"/>')
    if bg:
        out.append(f'<rect x="{x}" y="{y}" width="{size}" height="{size}" rx="{radius*s:.2f}" fill="{bg}"/>')
    out.append(f'<path transform="translate({x} {y}) scale({s})" fill="{fg}" fill-rule="evenodd" d="{TOWER} {KEYHOLE}"/>')
    return "".join(out)


def wordmark_paths(text="kale"):
    f = TTFont(FONT)
    f = instantiateVariableFont(f, {"wght": 800, "opsz": 96} if "opsz" in [a.axisTag for a in f["fvar"].axes] else {"wght": 800})
    gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f["hmtx"]
    upm = f["head"].unitsPerEm
    tracking = -0.018 * upm
    pen = SVGPathPen(gs)
    x = 0
    for ch in text:
        g = cmap[ord(ch)]
        tp = TransformPen(pen, (1, 0, 0, -1, x, 0))
        gs[g].draw(tp)
        x += hmtx[g][0] + tracking
    bp = BoundsPen(gs)
    x2 = 0
    for ch in text:
        g = cmap[ord(ch)]
        gs[g].draw(TransformPen(bp, (1, 0, 0, -1, x2, 0)))
        x2 += hmtx[g][0] + tracking
    xmin, ymin, xmax, ymax = bp.bounds
    return pen.getCommands(), (xmin, ymin, xmax, ymax), upm


def svg(w, h, body, title):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}" role="img" aria-label="{title}">'
            f'<title>{title}</title>{body}</svg>\n')


def horizontal(text_color, bg=None, mark_bg=COBALT, mark_fg=PAPER, shadow=None):
    d, (x0, y0, x1, y1), upm = wordmark_paths()
    H = 100                      # işaret yüksekliği
    th = y1 - y0                 # yazının yüksekliği (font birimi)
    scale = (H * 0.76) / th      # yazı işaretten kısa, dengeli
    tw = (x1 - x0) * scale
    gap = 24
    pad = 8 if shadow else 0
    W = H + gap + tw + pad
    ty = (H - th * scale) / 2 - y0 * scale
    body = ""
    if bg:
        body += f'<rect width="{W + 60:.0f}" height="{H + 60:.0f}" fill="{bg}"/>'
    off = 30 if bg else 0
    body += mark(bg=mark_bg, fg=mark_fg, x=off, y=off, shadow=shadow)
    body += f'<path fill="{text_color}" transform="translate({off + H + gap - x0*scale:.2f} {off + ty:.2f}) scale({scale:.5f})" d="{d}"/>'
    return svg(W + (60 if bg else 0), H + (60 if bg else 0) + (4 if shadow else 0), body, "Kale")


def write(name, content):
    with open(os.path.join(HERE, name), "w") as fh:
        fh.write(content)
    print("yazıldı:", name)


if __name__ == "__main__":
    write("kale-logo.svg", horizontal(INK))                                   # açık zemin
    write("kale-logo-beyaz.svg", horizontal(PAPER, mark_bg=PAPER, mark_fg=COBALT))  # koyu / mavi zemin
    write("kale-logo-damga.svg", horizontal(INK, shadow=INK))                 # damga gölgeli
    write("kale-isaret.svg", svg(100, 100, mark(), "Kale"))
    write("kale-isaret-tek-renk.svg", svg(100, 100, mark(bg=None, fg=INK), "Kale"))
    # Instagram profili / uygulama simgesi: tam kare, daire kırpmaya güvenli
    write("kale-profil.svg", svg(1080, 1080,
        f'<rect width="1080" height="1080" fill="{COBALT}"/>'
        f'<path transform="translate(190 197) scale(7)" fill="{PAPER}" fill-rule="evenodd" d="{TOWER} {KEYHOLE}"/>', "Kale"))
    write("favicon.svg", svg(32, 32, mark(size=32), "Kale"))
