"""Translate the legacy case-0 artwork in source/art.c to inert HTML."""
import ast
import html
from pathlib import Path
import re
import sys

source = Path(sys.argv[1]).read_text(encoding="latin-1")
case = source.split("case 0:", 1)[1].split("break;", 1)[0]
lines = re.findall(r'put_it\(("(?:[^"\\]|\\.)*")\);', case)
if len(lines) != 22:
    raise SystemExit(f"unexpected legacy artwork length: {len(lines)}")
rows = []
for line in lines:
    value = ast.literal_eval(line)
    cells = []
    color = 8
    bold = False
    for part in re.split(r"(\x1b\[[0-9;]*[A-Za-z])", value):
        if part.startswith("\x1b["):
            args = list(map(int, part[2:-1].split(";")))
            if part[-1] == "C":
                cells.extend((" ", color) for _ in range(args[0]))
            elif part[-1] == "m":
                for number in args:
                    if number == 0:
                        color, bold = 8, False
                    elif number == 1:
                        bold = True
                    elif 30 <= number <= 37:
                        color = number - 30
                    else:
                        raise SystemExit(f"unsupported color: {number}")
            else:
                raise SystemExit("unsupported escape")
        else:
            if any(ord(letter) < 32 or ord(letter) > 126 for letter in part):
                raise SystemExit("non-ASCII legacy character")
            shade = color + (10 if bold else 0)
            cells.extend((letter, shade) for letter in part)
    rows.append(cells)

def paint(row):
    output = []
    from itertools import groupby
    for color, cells in groupby(row, key=lambda x:x[1]):
        chars = ''.join(x[0] for x in cells)
        output.append(f'<span class="ansi-{color}">{html.escape(chars, quote=False)}</span>')
    return ''.join(output)

def pre(rows, name):
    return f'<pre class="ansi-logo {name}" aria-hidden="true">' + "\n".join(paint(r) for r in rows) + '</pre>'

page = Path(sys.argv[2])
text = page.read_text()
logo = '<!-- BEGIN LEGACY ANSI -->\n' + pre(rows,"ansi-wide") + '\n' + pre([r[:64] for r in rows[7:15]],"ansi-compact") + '\n<!-- END LEGACY ANSI -->'
updated, n = re.subn(r"<!-- BEGIN LEGACY ANSI -->[\s\S]*?<!-- END LEGACY ANSI -->|<pre aria-hidden=\"true\">[\s\S]*?</pre>", lambda _:logo, text, count=1)
if n != 1: raise SystemExit("no artwork marker")
page.write_text(updated)
