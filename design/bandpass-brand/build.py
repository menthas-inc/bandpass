import os

OUT = "/home/claude/bandpass-brand/svg"
os.makedirs(OUT, exist_ok=True)

OCHRE = "#BA7517"
OCHRE_LIGHT = "#EF9F27"
INK = "#2C2C2A"
PAPER = "#F1EFE8"

# grid: (size, points) — skirts steepen slightly as size drops, per optical correction
GRIDS = {
    128: "12,98 38,30 90,30 116,98",
    48:  "5,37 14,11 34,11 43,37",
    32:  "3,25 9,7 23,7 29,25",
    16:  "1,13 4,4 12,4 15,13",
}

def mark(size, fill, name):
    pts = GRIDS[size]
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
           f'viewBox="0 0 {size} {size}">\n'
           f'  <polygon points="{pts}" fill="{fill}"/>\n</svg>\n')
    open(f"{OUT}/{name}.svg", "w").write(svg)

for s in GRIDS:
    mark(s, OCHRE, f"mark-ochre-{s}")
mark(128, OCHRE_LIGHT, "mark-ochre-ondark-128")
mark(128, INK, "mark-ink-128")
mark(128, PAPER, "mark-knockout-128")

# construction sheet: master geometry with dimensions and clear space
construction = f'''<svg xmlns="http://www.w3.org/2000/svg" width="420" height="300" viewBox="0 0 420 300">
  <rect x="20" y="20" width="260" height="260" fill="none" stroke="#B4B2A9" stroke-width="0.5" stroke-dasharray="4 4"/>
  <rect x="46" y="46" width="208" height="208" fill="none" stroke="#B4B2A9" stroke-width="0.5"/>
  <polygon points="44,216 96,80 200,80 252,216" fill="{OCHRE}"/>
  <line x1="44" y1="238" x2="252" y2="238" stroke="{INK}" stroke-width="0.5"/>
  <line x1="96" y1="60" x2="200" y2="60" stroke="{INK}" stroke-width="0.5"/>
  <line x1="290" y1="80" x2="290" y2="216" stroke="{INK}" stroke-width="0.5"/>
  <text x="148" y="254" font-family="Helvetica, Arial" font-size="11" fill="{INK}" text-anchor="middle">base 2u</text>
  <text x="148" y="52" font-family="Helvetica, Arial" font-size="11" fill="{INK}" text-anchor="middle">top 1u</text>
  <text x="302" y="152" font-family="Helvetica, Arial" font-size="11" fill="{INK}">height 1.31u</text>
  <text x="302" y="170" font-family="Helvetica, Arial" font-size="11" fill="{INK}">skirt 20.9 deg</text>
  <text x="302" y="196" font-family="Helvetica, Arial" font-size="11" fill="#5F5E5A">dashed = clear space</text>
  <text x="302" y="212" font-family="Helvetica, Arial" font-size="11" fill="#5F5E5A">= 0.25 x base</text>
</svg>
'''
open(f"{OUT}/mark-construction.svg", "w").write(construction)

WORD = ('font-family="Inter Tight, Inter, Helvetica Neue, Helvetica, Arial, sans-serif" '
        'font-weight="600" letter-spacing="-1.1"')

lockup = f'''<svg xmlns="http://www.w3.org/2000/svg" width="360" height="80" viewBox="0 0 360 80">
  <polygon points="0,66 20,14 60,14 80,66" fill="{OCHRE}"/>
  <text x="104" y="66" {WORD} font-size="56" fill="{INK}">bandpass</text>
</svg>
'''
open(f"{OUT}/lockup-horizontal.svg", "w").write(lockup)

lockup_dark = lockup.replace(f'fill="{INK}"', f'fill="{PAPER}"').replace(f'fill="{OCHRE}"', f'fill="{OCHRE_LIGHT}"')
open(f"{OUT}/lockup-horizontal-ondark.svg", "w").write(lockup_dark)

stacked = f'''<svg xmlns="http://www.w3.org/2000/svg" width="260" height="190" viewBox="0 0 260 190">
  <polygon points="86,124 104,76 156,76 174,124" fill="{OCHRE}"/>
  <text x="130" y="172" {WORD} font-size="40" fill="{INK}" text-anchor="middle">bandpass</text>
</svg>
'''
open(f"{OUT}/lockup-stacked.svg", "w").write(stacked)

sub = f'''<svg xmlns="http://www.w3.org/2000/svg" width="360" height="104" viewBox="0 0 360 104">
  <polygon points="0,66 20,14 60,14 80,66" fill="{OCHRE}"/>
  <text x="104" y="66" {WORD} font-size="56" fill="{INK}">bandpass</text>
  <text x="106" y="92" font-family="Inter, Helvetica Neue, Helvetica, Arial, sans-serif" font-weight="400" font-size="15" letter-spacing="0.2" fill="#5F5E5A">for Bandcamp</text>
</svg>
'''
open(f"{OUT}/lockup-with-descriptor.svg", "w").write(sub)

print("\n".join(sorted(os.listdir(OUT))))
