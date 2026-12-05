"""speed_fix.py - makes the portfolio smoother and lighter.
Put next to the site files, run, upload the files it lists.
Prints OK or STOP (STOP = nothing was changed). Safe to rerun."""
import os, re, sys, webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
MARK = 'perf-1'


def rd(name):
    p = os.path.join(HERE, name)
    if not os.path.exists(p):
        return None, False
    b = open(p, 'rb').read()
    crlf = b'\r\n' in b
    return b.decode('utf-8').replace('\r\n', '\n'), crlf


def stop(msg):
    print('STOP: ' + msg + ' (nothing changed)')
    sys.exit(1)


def sub1(s, old, new, label):
    """replace exactly one occurrence; already-patched text is fine"""
    if new in s:
        return s
    if s.count(old) != 1:
        stop('could not find ' + label)
    return s.replace(old, new)


out = {}      # name -> (text, crlf)
changed = []

# ---------------- index.html ----------------
s, crlf = rd('index.html')
if s is None:
    stop('index.html not found next to this script')
orig = s

# 1. hero canvas: pace to ~60 fps on any screen (high refresh screens did 80-140 fps of work)
s = sub1(s, "let ERR=0;\n  function frame(ms){",
         "let ERR=0,NXT=0;\n  function frame(ms){", 'hero frame start')
s = sub1(s, "ms-lastDraw<12){raf=requestAnimationFrame(frame);return}",
         "ms<NXT-1){raf=requestAnimationFrame(frame);return}NXT=ms-NXT>100?ms+16.4:NXT+16.4;",
         'hero frame cap')
# 2. hero canvas: drop to 1x pixels sooner on a slow device
s = sub1(s, "const slow=fT/fN>26;", "const slow=fT/fN>21;", 'hero slow check')

# 3. buttons: animate only the properties that change, not "all"
s = sub1(s, "cursor:pointer;transition:all .2s;position:relative;overflow:hidden;border:1px solid transparent}",
         "cursor:pointer;transition:background-color .2s,color .2s,border-color .2s,box-shadow .2s,transform .2s,opacity .2s;position:relative;overflow:hidden;border:1px solid transparent}",
         '.pill transition')

# 4. fixed background layers: own layer, drawn once; no full-screen filter in light mode
perf_css = ('<style id="perf-1">'
            'body::before{will-change:transform;transform:translateZ(0)}'
            'html:not([data-theme="dark"])::before{filter:none;opacity:.12}'
            '.card>.spot{will-change:auto}.card:hover>.spot{will-change:transform,opacity}'
            '</style>')
if 'id="perf-1"' not in s:
    if s.count('</head>') != 1:
        stop('could not find </head> in index.html')
    s = s.replace('</head>', perf_css + '</head>')

if s != orig:
    changed.append('index.html')
out['index.html'] = (s, crlf)

# ---------------- theme.css ----------------
t, tcrlf = rd('theme.css')
if t is not None:
    if '/* perf-1 */' not in t:
        t = t.rstrip('\n') + '\n/* perf-1 */\nhtml::before{will-change:transform;transform:translateZ(0)}\n'
        changed.append('theme.css')
    out['theme.css'] = (t, tcrlf)

# ---------------- every page: lighter link warming ----------------
ALL_OLD = "function all(){if(slow||D.hidden)return;[].forEach.call(D.querySelectorAll('a[href]'),function(a){warm(page(a))})}"
ALL_NEW = "function all(){}"
PRE = re.compile(r'("prerender":\[\{"where":\{"href_matches":\[[^\]]*\]\},"eagerness":")moderate(")')
for name in sorted(os.listdir(HERE)):
    if not name.endswith('.html'):
        continue
    if name == 'index.html':
        h, hc = out['index.html']
    else:
        h, hc = rd(name)
    if h is None:
        continue
    o = h
    h = h.replace(ALL_OLD, ALL_NEW)      # no more downloading every page at load
    h = PRE.sub(r'\1conservative\2', h)  # background pages are built on press, not on hover
    if name == 'project-rc-car.html':
        gf = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600&family=Montserrat:wght@700;800&display=swap">'
        if gf in h and ('<noscript>' + gf) not in h:
            href = gf.split('href="')[1].split('"')[0]
            h = h.replace(gf, '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
                          '<link rel="preload" as="style" href="%s" onload="this.onload=null;this.rel=\'stylesheet\'">'
                          '<noscript><link rel="stylesheet" href="%s"></noscript>' % (href, href))
    if h != o and name not in changed:
        changed.append(name)
    out[name] = (h, hc)

# ---------------- write ----------------
if not changed:
    print('OK: already applied, nothing to do')
    sys.exit(0)
for name in changed:
    text, crlf = out[name]
    data = (text.replace('\n', '\r\n') if crlf else text).encode('utf-8')
    p = os.path.join(HERE, name)
    if name == 'index.html' and os.path.exists(p):
        os.remove(p)
    with open(p, 'wb') as f:
        f.write(data)
print('OK: changed ' + ', '.join(changed))
print('Upload these files to GitHub, commit, then Ctrl+Shift+R.')
try:
    webbrowser.open('file://' + os.path.join(HERE, 'index.html'))
except Exception:
    pass
