"""hero_text.py - removes the grain effect from the hero name, shows normal text,
and types "Mahathir Neloy" on the first visit of a browser session.
Put next to index.html, run, upload index.html. Prints OK or STOP. Safe to rerun."""
import os, sys, webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
P = os.path.join(HERE, 'index.html')


def stop(m):
    print('STOP: ' + m + ' (nothing changed)')
    sys.exit(1)


if not os.path.exists(P):
    stop('index.html not found next to this script')
raw = open(P, 'rb').read()
crlf = b'\r\n' in raw
s = raw.decode('utf-8').replace('\r\n', '\n')
orig = s

# 1. no more particle name: the heading stays real text
old = "function layout(intro){\n    if(!W||!H)return;"
new = "function layout(intro){\n    return;/* name is plain text now */\n    if(!W||!H)return;"
if new not in s:
    if s.count(old) != 1:
        stop('could not find the hero name code')
    s = s.replace(old, new)

# 2. typewriter: css + early flag (head), script (end of body)
HEAD = ('<style id="tw-css">'
        'html.tw-pre .nw{visibility:hidden;animation:twfail 0s 3s forwards}'
        '@keyframes twfail{to{visibility:visible}}'
        '.tw{visibility:hidden}.tw.on{visibility:visible}'
        '.tw-caret{display:inline-block;width:.07em;height:.82em;margin-left:.05em;background:#10b981;'
        'vertical-align:-.04em;animation:twb .7s steps(1) infinite}'
        '@keyframes twb{50%{opacity:0}}'
        '</style>'
        '<script id="tw-pre">try{if(!sessionStorage.getItem("mn-typed"))'
        'document.documentElement.classList.add("tw-pre")}catch(e){}</script>')
BODY = ('<script id="tw-js">(function(){\n'
        'var d=document.documentElement,h=document.getElementById("name");\n'
        'function done(){d.classList.remove("tw-pre")}\n'
        'if(!h||!d.classList.contains("tw-pre")){done();return}\n'
        'try{sessionStorage.setItem("mn-typed","1")}catch(e){}\n'
        'if(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches){done();return}\n'
        'var ws=h.querySelectorAll(".nw"),L=[];\n'
        'h.setAttribute("aria-label",h.textContent.replace(/\\s+/g," ").trim());\n'
        'ws.forEach(function(w){var t=w.textContent;w.textContent="";w.setAttribute("aria-hidden","true");\n'
        ' for(var i=0;i<t.length;i++){var s=document.createElement("span");s.className="tw";s.textContent=t.charAt(i);w.appendChild(s);L.push(s)}});\n'
        'var c=document.createElement("span");c.className="tw-caret";c.setAttribute("aria-hidden","true");\n'
        'if(L.length)L[0].parentNode.insertBefore(c,L[0]);\n'
        'done();\n'
        'var i=0;\n'
        'function step(){\n'
        ' if(i<L.length){L[i].className="tw on";L[i].parentNode.insertBefore(c,L[i].nextSibling);i++;setTimeout(step,80+Math.random()*70)}\n'
        ' else setTimeout(function(){if(c.parentNode)c.parentNode.removeChild(c)},1800)}\n'
        'setTimeout(step,450);\n'
        '})();</script>')

if 'id="tw-css"' not in s:
    if s.count('</head>') != 1 or s.count('</body>') != 1:
        stop('could not find </head> or </body>')
    s = s.replace('</head>', HEAD + '</head>').replace('</body>', BODY + '</body>')

if s == orig:
    print('OK: already applied, nothing to do')
    sys.exit(0)
os.remove(P)
open(P, 'wb').write((s.replace('\n', '\r\n') if crlf else s).encode('utf-8'))
print('OK: index.html changed')
print('Upload index.html to GitHub, commit, then Ctrl+Shift+R.')
try:
    webbrowser.open('file://' + P)
except Exception:
    pass
