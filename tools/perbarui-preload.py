# perbarui-preload.py — Sisipkan <link rel="modulepreload"> + preload font ke
# setiap halaman .html. Jalankan ulang bila import modul berubah:
#   python tools/perbarui-preload.py .
import re, os, sys
akar = sys.argv[1]
os.chdir(akar)
POLA = re.compile(r'^\s*import\s[^;]*?from\s+"([^"]+)"', re.M)
def impor(path, seen):
    teks = open(path, encoding='utf-8').read()
    for m in POLA.finditer(teks):
        dep = os.path.normpath(os.path.join(os.path.dirname(path), m.group(1))).replace(os.sep, '/')
        if dep not in seen:
            seen.append(dep)
            impor(dep, seen)
    return seen
AWAL = '  <!-- preload:awal -->'
AKHIR = '  <!-- preload:akhir -->'
for html in sorted(f for f in os.listdir('.') if f.endswith('.html')):
    s = open(html, encoding='utf-8', newline='').read()
    nl = '\r\n' if '\r\n' in s else '\n'
    m = re.search(r'<script type="module" src="([^"]+)"', s)
    if not m: continue
    halaman = m.group(1)
    deps = impor(halaman, [])
    baris = [AWAL,
             '  <!-- Diunduh sejak awal (bukan berantai satu per satu); daftar dibuat dari import modul halaman -->',
             '  <link rel="preload" href="assets/fonts/plus-jakarta-sans-latin.woff2" as="font" type="font/woff2" crossorigin>',
             f'  <link rel="modulepreload" href="{halaman}">']
    baris += [f'  <link rel="modulepreload" href="{d}">' for d in deps]
    baris.append(AKHIR)
    blok = nl.join(baris)
    s = re.sub(r'  <!-- preload:awal -->.*?<!-- preload:akhir -->', '', s, flags=re.S)
    s = s.replace(nl + nl + '  <link rel="stylesheet" href="assets/css/components.css">', nl + '  <link rel="stylesheet" href="assets/css/components.css">')
    target = '  <link rel="stylesheet" href="assets/css/components.css">'
    assert s.count(target) == 1, html
    s = s.replace(target, target + nl + blok)
    open(html, 'w', encoding='utf-8', newline='').write(s)
    print(html, len(deps) + 1)
