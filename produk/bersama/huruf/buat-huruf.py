# Huruf website dari berkas asli Google Fonts (lisensi OFL di folder ini) jadi woff2 kecil.
# python buat-huruf.py <folder berisi dm.ttf jost.ttf corm.ttf alex.ttf>
import io, os, sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont as inst
A = sys.argv[1] + '/'; O = os.path.dirname(os.path.abspath(__file__)) + '/'
def muat(f, lim=None):
    t = TTFont(A + f)
    if lim: b = io.BytesIO(); inst(t, lim).save(b); b.seek(0); t = TTFont(b)
    return t
LATIN = [*range(0x20, 0x250), *range(0x1E00, 0x1F00), *range(0x2010, 0x2028), 0x2032, 0x2033, 0x2039, 0x203A, 0x20AC, 0x2122, *range(0x2190, 0x2194), 0x2212]  # nama tamu beraksen ikut
def buat(f, keluar, lim=None, uni=LATIN):
    o = subset.Options(); o.layout_features = ['kern', 'liga', 'mark', 'mkmk', 'ccmp', 'locl', 'calt', 'tnum', 'lnum']; o.hinting = False; o.notdef_outline = True
    t = muat(f, lim); s = subset.Subsetter(o); s.populate(unicodes=uni); s.subset(t); t.flavor = 'woff2'; t.save(O + keluar); print(keluar, os.path.getsize(O + keluar))
buat('dm.ttf', 'dm-serif-display.woff2'); buat('jost.ttf', 'jost.woff2', {'wght': (400, 600)})
buat('corm.ttf', 'cormorant-miring.woff2', {'wght': 500}, [*range(0x20, 0x7F), 0x2019, 0xB7]); buat('alex.ttf', 'alex-brush.woff2', None, range(0x20, 0x7F))
# huruf cadangan disamakan lebarnya, supaya halaman tidak bergeser saat huruf asli datang
T = 'Atelier kenangan untuk pernikahan dan acara keluarga di Samarinda. Undangan, pesan suara, foto, dan buku tamu kami buat dalam satu gaya'
def ukur(t): c, h, u = t.getBestCmap(), t['hmtx'], t['head'].unitsPerEm; return sum(h[c[ord(x)]][0] for x in T) / u, t['hhea'].ascent / u, -t['hhea'].descent / u, t['hhea'].lineGap / u
for n, a, q in (('Jost', muat('jost.ttf', {'wght': 400}), 'arial'), ('DM', muat('dm.ttf'), 'georgia')):
    a, b = ukur(a), ukur(TTFont(f'C:/Windows/Fonts/{q}.ttf')); s = a[0] / b[0]; print(n, f'size-adjust:{s:.1%};ascent-override:{a[1] / s:.1%};descent-override:{a[2] / s:.1%};line-gap-override:{a[3] / s:.1%}')
