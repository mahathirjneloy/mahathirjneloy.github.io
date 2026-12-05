import os, sys, webbrowser

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "index.html")

def stop(msg):
    print("STOP: " + msg)
    sys.exit(1)

if not os.path.exists(PATH):
    stop("index.html not found next to this patch")

OLD = "<span>Welcome in, don’t mind the wires</span>".encode("utf-8")
NEW = "<span>Hey, I’m</span>".encode("utf-8")

data = open(PATH, "rb").read()
if NEW in data and OLD not in data:
    print("OK: already changed, nothing to do")
else:
    n = data.count(OLD)
    if n != 1:
        stop("expected 1 match, found %d" % n)
    open(PATH, "wb").write(data.replace(OLD, NEW))
    print("OK: text changed to Hey, I’m".encode("ascii", "replace").decode())

try:
    webbrowser.open("file://" + PATH)
except Exception:
    pass
