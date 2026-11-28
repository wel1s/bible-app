#!/usr/bin/env python3
"""Télécharge et prépare les images des thèmes depuis Wikimedia Commons.

Source : tools/theme-images.json (fichier Commons, licence et auteur choisis pour chaque thème).
Produit :
    img/themes/<id>.webp      grande image (fonds de page, mode méditation)
    img/themes/<id>-sm.webp   petite image (cartes)
    data/images.json          crédits (auteur, licence, lien vers la source)

Toutes les images sont dans le domaine public ou sous licence libre (CC0, CC BY, CC BY-SA).
"""
import io
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "img" / "themes"
UA = {"User-Agent": "BibleThemesAppBuild/1.0 (static image build script)"}


def get(url: str) -> bytes:
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers=UA)
            return urllib.request.urlopen(req, timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            time.sleep(15 * (attempt + 1))
    raise RuntimeError(f"Trop de requêtes : {url}")


def image_url(title: str, width: int = 1280) -> str:
    params = {"action": "query", "format": "json", "titles": title, "prop": "imageinfo",
              "iiprop": "url", "iiurlwidth": str(width)}
    data = json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)))
    page = next(iter(data["query"]["pages"].values()))
    info = page["imageinfo"][0]
    return info.get("thumburl") or info["url"], info["descriptionurl"]


def save(im: Image.Image, path: Path, width: int, quality: int) -> None:
    im = im.copy()
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, "WEBP", quality=quality, method=6)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    sources = json.loads((ROOT / "tools" / "theme-images.json").read_text())
    credits = {}
    for theme, src in sources.items():
        big, small = OUT / f"{theme}.webp", OUT / f"{theme}-sm.webp"
        url, page = image_url(src["file"])
        if not (big.exists() and small.exists()):
            im = Image.open(io.BytesIO(get(url))).convert("RGB")
            save(im, big, 1100, 72)
            save(im, small, 560, 68)
            print(f"{theme}: {im.width}×{im.height}")
            time.sleep(8)
        credits[theme] = {"title": src["file"].removeprefix("File:").rsplit(".", 1)[0],
                          "author": src["author"], "license": src["license"], "source": page}
    (ROOT / "data" / "images.json").write_text(json.dumps(credits, ensure_ascii=False, indent=1))
    size = sum(f.stat().st_size for f in OUT.glob("*.webp"))
    print(f"OK : {len(credits)} images, {size / 1e6:.1f} Mo.")


if __name__ == "__main__":
    main()
