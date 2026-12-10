"""
Build a zero-dependency, single-file offline HTML bundle from web/ sources.
Output: dist/weak-grid-lab-standalone.html (works directly via file:// with no server).
"""

from __future__ import annotations

import re
from pathlib import Path


def build_standalone(repo_root: Path | None = None) -> Path:
    if repo_root is None:
        repo_root = Path(__file__).resolve().parents[2]
    web_dir = repo_root / "web"
    dist_dir = repo_root / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)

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

    out_path = dist_dir / "weak-grid-lab-standalone.html"
    out_path.write_text(html, encoding="utf-8")
    return out_path


if __name__ == "__main__":
    p = build_standalone()
    print(f"Built standalone bundle: {p} ({p.stat().st_size / 1024:.1f} KB)")
