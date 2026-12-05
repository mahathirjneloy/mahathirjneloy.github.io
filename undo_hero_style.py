#!/usr/bin/env python3
"""
undo_hero_style.py
Puts your old index.html back after apply_hero_style.py.

Usage (run it in the folder that holds index.html):
    python undo_hero_style.py
    python undo_hero_style.py path/to/index.html

If the backup (index.html.bak-hero) is missing, it removes the
<style id="hero-eee"> block from index.html instead.
"""
import re
import shutil
import sys
from pathlib import Path


def main() -> int:
    path = Path(sys.argv[1] if len(sys.argv) > 1 else "index.html")
    backup = path.with_name(path.name + ".bak-hero")

    if not path.exists():
        print(f"Cannot find {path}. Run this in the folder that holds index.html.")
        return 1

    if backup.exists():
        shutil.copy2(backup, path)
        print(f"Restored {path} from {backup}.")
    else:
        html = path.read_bytes().decode("utf-8")
        new_html, n = re.subn(r'<style id="hero-eee">.*?</style>(?:\r?\n)?', "", html, flags=re.DOTALL)
        if n == 0:
            print("No backup and no hero style block found. Nothing to undo.")
            return 1
        path.write_bytes(new_html.encode("utf-8"))
        print(f"No backup found. Removed the hero style block from {path}.")

    print("Hard refresh your browser (Ctrl+Shift+R).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
