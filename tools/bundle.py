# Planet Bomb as one HTML file, to send: index.html with its modules in it (src/main.js and the ones it imports, in
# the order they need each other: one module, their imports between them gone, three.js still from its CDN by the
# page's import map), minified (esbuild), gzipped (base64) and unzipped by the page as it opens (DecompressionStream),
# or as they are, comments and all (--plain).
# python3 tools/bundle.py [--plain] [out.html]   (out: « Planet Bomb resources/Planet Bomb v<version> compressed|plain.html », beside the repo)
import base64, gzip, os, re, shutil, subprocess, sys
from uncomment import tidy

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = [a for a in sys.argv[1:] if a != '--plain']
plain = '--plain' in sys.argv
read = lambda name: open(os.path.join(root, name), encoding='utf-8').read()
html = read('index.html')
version = re.search(r"VERSION = '([^']+)'", read('src/main.js')).group(1)
out = args[0] if args else os.path.join(os.path.dirname(root), 'Planet Bomb resources', f'Planet Bomb v{version}{" plain" if plain else " compressed"}.html')
if not shutil.which('esbuild'): sys.exit('esbuild not found: brew install esbuild')

# the modules from src/main.js, each after the ones it imports (./x.js)
LOCAL = re.compile(r"^import [^;]*? from '\./([\w-]+\.js)';\n", re.M)
order = []
def visit(name):
    if name in order: return
    for dep in LOCAL.findall(read('src/' + name)): visit(dep)
    order.append(name)
visit('main.js')
# one module: their imports between them gone, three's once on top, their exports plain names (one scope: esbuild below
# refuses a name declared twice)
THREE = "import * as THREE from 'three';\n"
code = THREE + '\n'.join(re.sub(r'^export ', '', LOCAL.sub('', read('src/' + n)).replace(THREE, ''), flags=re.M) for n in order)
minified = subprocess.run(['esbuild', '--minify', '--format=esm', '--charset=utf8', '--log-level=warning'], input=code, capture_output=True, text=True)
if minified.returncode: sys.exit(minified.stderr)

if plain:
    loader = '<script type="module">\n' + code.replace('</script', '<\\/script') + '\n</script>\n'
else:
    # the page's comments gone, its style minified
    html = tidy(re.sub(r'<!--.*?-->', '', html, flags=re.S)) + '\n'
    css = lambda m: '<style>\n' + subprocess.run(['esbuild', '--minify', '--loader=css', '--log-level=warning'], input=m[1], capture_output=True, text=True, check=True).stdout + '</style>'
    html = re.sub(r'<style>(.*?)</style>', css, html, flags=re.S)
    zipped = base64.b64encode(gzip.compress(minified.stdout.encode('utf-8'), 9)).decode()
    loader = ('<script type="module">\n'
              f'const zipped = Uint8Array.from(atob("{zipped}"), (c) => c.charCodeAt(0));\n'
              "const code = await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).text();\n"
              "await import(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));\n"
              '</script>\n')
html = re.sub(r'[ \t]*<script type="module" src="src/main\.js"></script>\n?', lambda _: loader, html)
html = re.sub(r'[ \t]*<script type="module" src="src/debug\.js"></script>\n?', '', html)   # (the developer's tools: left out)
os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
open(out, 'w', encoding='utf-8').write(html)
print(out)
print(f'{os.path.getsize(out) / 1e6:.2f} MB ({"plain" if plain else "minified, gzipped"}), modules: {", ".join(order)}', file=sys.stderr)
