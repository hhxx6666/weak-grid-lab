"""
Build a zero-dependency, single-file offline HTML bundle from web/ sources.
Output: dist/weak-grid-lab-standalone.html (works directly via file:// with no server).
"""

from __future__ import annotations

import re
from pathlib import Path


def _source_root() -> Path:
    # Installed wheels contain the Python API, not the editable web tree.
    # Only build from a checkout of this project, never a sibling lab.
    for root in (Path.cwd(), Path(__file__).resolve().parents[2]):
        if (root / "python/weak_grid_lab/bundle.py").is_file() and (root / "web/index.html").is_file():
            return root
    raise FileNotFoundError("Run from the weak-grid-lab repository root containing web/index.html.")


def render_standalone(repo_root: Path | None = None) -> tuple[Path, str]:
    if repo_root is None:
        repo_root = _source_root()
    web_dir = repo_root / "web"
    dist_dir = repo_root / "dist"

    html = (web_dir / "index.html").read_text(encoding="utf-8")
    css = (web_dir / "styles.css").read_text(encoding="utf-8")

    # Inline stylesheet
    html = html.replace(
        '<link rel="stylesheet" href="styles.css" />',
        f"<style>\n{css}\n</style>",
    )

    # Inline local JS modules in exact order
    def _replace_script(match: re.Match) -> str:
        src = match.group(1)
        js_text = (web_dir / src).read_text(encoding="utf-8")
        return f"<script>\n// === {src} ===\n{js_text}\n</script>"

    html = re.sub(r'<script src="([^"]+)"></script>', _replace_script, html)
    return dist_dir / "weak-grid-lab-standalone.html", html


def build_standalone(repo_root: Path | None = None) -> Path:
    out_path, html = render_standalone(repo_root)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(html, encoding="utf-8", newline="\n")
    return out_path


def check_standalone_fresh(repo_root: Path | None = None) -> bool:
    out_path, expected = render_standalone(repo_root)
    if not out_path.exists():
        return False
    actual = out_path.read_text(encoding="utf-8").replace("\r\n", "\n")
    return actual == expected.replace("\r\n", "\n")


if __name__ == "__main__":
    import sys
    try:
        _source_root()
    except FileNotFoundError as exc:
        raise SystemExit(str(exc)) from exc

    if "--check" in sys.argv:
        if not check_standalone_fresh():
            print("ERROR: dist/weak-grid-lab-standalone.html is stale! Run: python -m weak_grid_lab.bundle", file=sys.stderr)
            raise SystemExit(1)
        print("OK: dist/weak-grid-lab-standalone.html is up to date.")
    else:
        p = build_standalone()
        print(f"Built standalone bundle: {p} ({p.stat().st_size / 1024:.1f} KB)")
