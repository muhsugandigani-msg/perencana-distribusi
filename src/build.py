"""Gabungkan src/ menjadi satu file.
Pakai: python3 src/build.py <folder node_modules berisi leaflet & xlsx> [folder keluaran]
Hasil: index.html (GitHub Pages, dengan CSP), Perencana_Distribusi_artifact.html (Artifact, tanpa CSP),
       local.html di folder keluaran (uji lokal, library dari node_modules)."""
import os, re, sys
src = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(src)
deps = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'node_modules')
out = sys.argv[2] if len(sys.argv) > 2 else root
rd = lambda *p: open(os.path.join(*p), encoding='utf-8').read()
t = rd(src, 'template.html')
eng = rd(src, 'engine.js').replace('if (typeof module !== "undefined") module.exports', 'if (typeof module !== "undefined" && module.exports) module.exports')
t = t.replace('/*LEAFLET_CSS*/', rd(deps, 'leaflet/dist/leaflet.css')).replace('/*ENGINE*/', eng, 1).replace('/*SAMPLE*/', rd(src, 'sample.json')).replace('/*APP*/', rd(src, 'app.js'))
HEAD0 = '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
HEAD = HEAD0 + rd(src, 'csp_head.txt') + '</head><body>'
open(os.path.join(root, 'index.html'), 'w', encoding='utf-8').write(HEAD + t + '</body></html>')
ART = HEAD0 + '\n<meta name="referrer" content="strict-origin-when-cross-origin">\n</head><body>'
open(os.path.join(out, 'Perencana_Distribusi_artifact.html'), 'w', encoding='utf-8').write(ART + t + '</body></html>')
loc = re.sub(r' integrity="[^"]*" crossorigin="anonymous" referrerpolicy="no-referrer"', '', t)
loc = loc.replace('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js', 'file://' + os.path.join(deps, 'leaflet/dist/leaflet.js')).replace('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'file://' + os.path.join(deps, 'xlsx/dist/xlsx.full.min.js'))
open(os.path.join(out, 'local.html'), 'w', encoding='utf-8').write(HEAD0 + '</head><body>' + loc + '</body></html>')
print(len(t))
