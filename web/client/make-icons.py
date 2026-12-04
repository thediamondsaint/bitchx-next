"""Rasterize the terminal monogram as pixel-terminal icons (stdlib only)."""
import struct, zlib
from pathlib import Path
base=Path(__file__).with_name("public")
glyphs=["### .   .", "#  # . . ", "#  #  .  ", "###  . . ", "#  #.   .", "#  #.   .", "### .   ."]
def render(n,name):
    bg=(8,11,21)
    rows=[]
    for y in range(n):
        row=bytearray([0])
        for x in range(n):
            X,Y=x*64//n,y*64//n
            px=bg
            if 6<=X<=57 and 11<=Y<=51: px=(17,23,47)
            if 7<=X<=56 and Y in (12,50): px=(116,76,172)
            gx=(X-14)//4; gy=(Y-19)//4
            if 0<=gx<9 and 0<=gy<7:
                mark=glyphs[gy][gx]
                if mark=='#':px=(101,238,252)
                if mark=='.':px=(249,152,249)
            row.extend(px)
        rows.append(row)
    def ch(t,d):return struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d))
    png=b"\x89PNG\r\n\x1a\n"+ch(b'IHDR',struct.pack(">IIBBBBB",n,n,8,2,0,0,0))+ch(b'IDAT',zlib.compress(b''.join(rows),9))+ch(b'IEND',b'')
    (base/name).write_bytes(png)
for n,name in [(180,"apple-touch-icon.png"),(192,"icon-192.png"),(512,"icon-512.png"),(512,"icon-maskable.png")]:render(n,name)
