"""Makes the launch picture and the app icons from the binder in src/ui/art.ts. Needs: pip install cairosvg"""
import pathlib, re, cairosvg
root = pathlib.Path(__file__).resolve().parent.parent
svg = re.search(r'`(.*)`', (root / 'src/ui/art.ts').read_text(), re.S)[1]
inner = svg[svg.index('>') + 1:svg.rindex('</svg>')]
NIGHT = '#15112A'
def make(name, size, box, body, back=None):
    x, y, side = box
    ground = f'<rect x="{x}" y="{y}" width="{side}" height="{side}" fill="{back}"/>' if back else ''
    cairosvg.svg2png(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x} {y} {side} {side}">{ground}{body}</svg>'.encode(), write_to=str(root / 'assets' / name), output_width=size, output_height=size)
square = lambda side: (146 - side / 2, 169 - side / 2, side)
# The launch picture is a square around the middle of the drawing, so the loading page can carry on from the same spot
make('splash-icon.png', 1024, (-20, 0, 340), inner)
# Android crops icons to a circle or square. Everything stays inside the middle 66 of 108 that is never cut.
make('android-icon-foreground.png', 1024, square(640), inner)
# One colour, for themed icons: Android only looks at which parts are solid
make('android-icon-monochrome.png', 1024, square(640), '''<g fill="#fff" fill-rule="evenodd">
<path d="M48 20h12v36H30V38a18 18 0 0 1 18-18zM30 84h30v70H30zM30 182h30v70H30zM30 280h30v36H48a18 18 0 0 1-18-18z"/>
<path d="M74 20h142a18 18 0 0 1 18 18v260a18 18 0 0 1-18 18H74zM104 88a10 10 0 0 1 10-10h76a10 10 0 0 1 10 10v38a10 10 0 0 1-10 10h-76a10 10 0 0 1-10-10z"/>
<rect x="14" y="63" width="50" height="14" rx="7"/><rect x="14" y="161" width="50" height="14" rx="7"/><rect x="14" y="259" width="50" height="14" rx="7"/>
<path d="M248 46h18a8 8 0 0 1 8 8v70h-26zM248 136h26v68h-26zM248 216h26v72a8 8 0 0 1-8 8h-18z"/></g>''')
make('icon.png', 1024, square(470), inner, NIGHT)
make('favicon.png', 48, square(400), inner, NIGHT)
