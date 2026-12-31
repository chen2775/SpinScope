"""Bundle the three local web assets into a portable HTML file."""
import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def bundle() -> str:
    page = (ROOT / "index.html").read_text(encoding="utf-8")
    assets = {
        "web/style.css": ('<link rel="stylesheet" href="web/style.css">', "style"),
        "web/ising.js": ('<script defer src="web/ising.js"></script>', "script"),
        "web/app.js": ('<script defer src="web/app.js"></script>', "script"),
    }
    for src, (tag, kind) in assets.items():
        data = (ROOT / src).read_text(encoding="utf-8")
        if page.count(tag) != 1 or f"</{kind}" in data.lower():
            raise ValueError(f"Cannot safely inline {src}")
        page = page.replace(tag, "")
        block = f"<{kind}>\n{data}\n</{kind}>\n"
        anchor = "</head>" if kind == "style" else "</body>"
        page = page.replace(anchor, block + anchor, 1)
    return page


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=ROOT / "SpinScope.html")
    args = parser.parse_args()
    if args.output.resolve() == ROOT / "index.html":
        parser.error("Choose a path other than the source index.html")
    args.output.write_text(bundle(), encoding="utf-8")
