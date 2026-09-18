#!/usr/bin/env python3
"""
Build the hero's scroll-scrubbed pose sequence from a folder of renders.

    python3 tools/build-hero-sequence.py <src-dir | video-file> [count]

Requires numpy, scipy and Pillow, plus ffmpeg and rembg for video input (none
are project dependencies - this is an offline asset step, run by hand when the
source renders change).

Prefer video. Separately generated stills cannot be blended into motion: across
all 66 pairs of the twelve renders we tried, the best silhouette overlap between
any two was 0.79, and even that pair visibly doubled when cross-faded. Renders
differ in ways that are not movement - shirt wrinkles, finger rotation, the
silhouette edge - so more stills raise the frame count without raising the
overlap. Frames cut from one continuous clip overlap ~0.97 and just work.

Why this exists: separately generated renders are not a sequence. They differ
in framing (one of the first four was a full-body shot whose head measured
1.42x smaller than the close-ups) and each has its own head, so played in
order they jump and the face morphs. This registers every frame onto one head
and one scale so that only the arms ever change.

The head is located from the row-width profile of the silhouette - hair
widens, the neck pinches, the shoulders widen again. That is scale-free, so it
works whatever the framing.

Every frame is then given the SAME head, taken from public/hero-figure.webp -
the static hero, whose irises were painted out offline. That is what lets the
cursor-following SVG eyes in HeroFigure.tsx sit on top of all of them, so do
not delete that file even if the hero stops using it directly.
"""
import re, shutil, subprocess, sys, tempfile, pathlib
import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = pathlib.Path(__file__).resolve().parent.parent
HEAD_SRC = ROOT / 'public' / 'hero-figure.webp'
OUT = ROOT / 'public' / 'hero-seq'
CANVAS = (1122, 1402)
EXPORT_H, QUALITY = 1120, 80
COLLAR = (640, 745)          # feather band for the head swap, below every neck


def natural_key(p):
    """1,2,...,10 - not 1,10,11,2. Plain sorting put frame 10 second."""
    return [int(t) if t.isdigit() else t for t in re.split(r'(\d+)', p.name)]


def frames_from_video(path, count, workdir):
    """Even samples from a clip, background removed."""
    if not shutil.which('ffmpeg'):
        raise SystemExit('ffmpeg not found')
    raw = workdir / 'raw'
    raw.mkdir()
    dur = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
                          '-of', 'csv=p=0', str(path)], capture_output=True, text=True).stdout.strip()
    fps = count / float(dur)
    print(f'clip is {float(dur):.2f}s; sampling {count} frames at {fps:.2f}fps')
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(path),
                    '-vf', f'fps={fps}', '-vsync', '0', str(raw / '%03d.png')], check=True)

    from rembg import remove, new_session
    sess = new_session('u2net')
    cut = workdir / 'cut'
    cut.mkdir()
    got = sorted(raw.iterdir(), key=natural_key)[:count]
    for i, f in enumerate(got):
        Image.open(f).convert('RGBA')
        out = remove(Image.open(f).convert('RGBA'), session=sess)
        out.save(cut / f'{i:03d}.png')
        print(f'  matted {i+1}/{len(got)}', end='\r')
    print(f'  matted {len(got)} frames        ')
    return sorted(cut.iterdir(), key=natural_key)


def head_metrics(alpha):
    """Head top, bottom (neck), width and centre-x from the row-width profile."""
    op = alpha > 128
    rows = op.sum(1)
    ys = np.where(rows > 0)[0]
    if not len(ys):
        raise SystemExit('frame is empty')
    y0 = ys.min()
    prof = rows[y0:]
    hair = int(np.argmax(prof[: len(prof) // 2]))
    neck = hair + int(np.argmin(prof[hair : hair + int(len(prof) * 0.45)]))
    cols = np.where(op[y0 : y0 + neck].any(0))[0]
    return dict(top=int(y0), neck=int(neck), w=int(prof[:neck].max()),
                cx=float((cols.min() + cols.max()) / 2))


def place(img, m, ref, canvas=CANVAS):
    """Scale and shift a frame so its head matches the reference head."""
    s = ref['w'] / m['w']
    big = img.resize((round(img.width * s), round(img.height * s)), Image.LANCZOS)
    out = Image.new('RGBA', canvas, (0, 0, 0, 0))
    out.paste(big, (round(ref['cx'] - m['cx'] * s), round(ref['top'] - m['top'] * s)))
    return out, s


def main(src, count=40):
    src = pathlib.Path(src)
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='hero-seq-'))
    if src.is_file():
        files = frames_from_video(src, count, tmp)
    else:
        files = sorted((p for p in src.iterdir()
                        if p.suffix.lower() in ('.webp', '.png', '.jpg', '.jpeg')),
                       key=natural_key)
    if len(files) < 2:
        raise SystemExit(f'need at least 2 frames, found {len(files)}')
    print(f'{len(files)} source frames')

    imgs = [Image.open(p).convert('RGBA') for p in files]
    mets = [head_metrics(np.asarray(i)[..., 3]) for i in imgs]

    # Reference = the median head, so one oddly framed render cannot drag the
    # whole sequence to its own scale.
    ref = dict(w=float(np.median([m['w'] for m in mets])),
               cx=float(np.median([m['cx'] for m in mets])),
               top=float(np.median([m['top'] for m in mets])))
    print(f"reference head: width {ref['w']:.0f}  centre-x {ref['cx']:.0f}  top {ref['top']:.0f}")

    placed = []
    for p, im, m in zip(files, imgs, mets):
        out, s = place(im, m, ref)
        placed.append(np.asarray(out).astype(float))
        flag = '  <- reframed' if abs(s - 1) > 0.05 else ''
        print(f'  {p.name}: scale {s:.3f}{flag}')

    # One head for all of them, feathered in across the collar.
    hm = head_metrics(np.asarray(Image.open(HEAD_SRC).convert('RGBA'))[..., 3])
    head, _ = place(Image.open(HEAD_SRC).convert('RGBA'), hm, ref)
    HEAD = np.asarray(head).astype(float)

    y0, y1 = COLLAR
    ramp = np.zeros((CANVAS[1], 1, 1))
    ramp[:y0] = 1.0
    ramp[y0:y1, 0, 0] = np.linspace(1, 0, y1 - y0)

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.webp'):
        old.unlink()

    total = 0
    for i, body in enumerate(placed):
        f = body * (1 - ramp) + HEAD * ramp
        f[..., 3] = np.maximum(body[..., 3] * (1 - ramp[..., 0]), HEAD[..., 3] * ramp[..., 0])
        im = Image.fromarray(f.astype(np.uint8))
        im = im.resize((round(im.width * EXPORT_H / im.height), EXPORT_H), Image.LANCZOS)
        dst = OUT / f'{i}.webp'
        im.save(dst, 'WEBP', quality=QUALITY, method=6)
        total += dst.stat().st_size

    # How far the arms move between neighbours: the number that decides whether
    # this reads as motion or as a slideshow.
    def arms(a):
        r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
        m = (al > 128) & (r > 150) & (r > g + 18) & (g > b + 8) & (r - b > 35)
        m[:760] = False
        return m

    print('\nframe-to-frame arm movement:')
    worst = 0.0
    for i in range(len(placed) - 1):
        m0, m1 = arms(placed[i]), arms(placed[i + 1])
        y0_, x0_ = np.where(m0); y1_, x1_ = np.where(m1)
        d = float(np.hypot(x1_.mean() - x0_.mean(), y1_.mean() - y0_.mean()))
        iou = np.logical_and(m0, m1).sum() / max(1, np.logical_or(m0, m1).sum())
        worst = max(worst, d)
        warn = '   <- too big a jump to read as movement' if d > 25 or iou < 0.55 else ''
        print(f'  {i}->{i+1}: centroid {d:5.1f}px  overlap {iou:.2f}{warn}')

    print(f'\nwrote {len(placed)} frames to public/hero-seq/  ({total/1024:.0f} kB total)')
    print(f'largest jump: {worst:.1f}px  (aim for under ~15px)')
    print('\nNow set FRAMES in src/HeroFigure.tsx to the new count.')
    shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'hero-src',
         int(sys.argv[2]) if len(sys.argv) > 2 else 40)
