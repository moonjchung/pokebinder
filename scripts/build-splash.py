"""Makes assets/splash-icon.png, the picture Android shows while the app starts. Needs: pip install cairosvg"""
import pathlib, re, cairosvg
root = pathlib.Path(__file__).resolve().parent.parent
svg = re.search(r'`(.*)`', (root / 'src/ui/art.ts').read_text(), re.S)[1]
# A square around the middle of the drawing, so the loading page can carry on from the same spot
cairosvg.svg2png(svg.replace('viewBox="0 0 300 340"', 'viewBox="-20 0 340 340"').encode(), write_to=str(root / 'assets/splash-icon.png'), output_width=1024, output_height=1024)
