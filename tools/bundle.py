"""Validate story packs and package a portable player, editor, and media."""

import argparse
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIME = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".webp": "image/webp", ".mp3": "audio/mpeg", ".m4a": "audio/mp4",
    ".wav": "audio/wav", ".ogg": "audio/ogg",
}
ID = re.compile(r"[a-z][a-z0-9-]{0,79}")
INLINE = re.compile(r"data:(?:image/(?:webp|png|jpeg)|audio/(?:mpeg|mp3|mp4|x-m4a|wav|wave|ogg|webm));base64,[a-z0-9+/]+=*", re.I)
EFFECTS = {key: f"assets/sounds/{key}.wav" for key in ("bell", "drum", "wind", "cheer")}


def source(key):
    require(key.startswith("assets/"), f"Media must be inside assets/: {key}")
    directory = ROOT / "assets"
    target = (ROOT / key).resolve()
    if not target.is_relative_to(directory.resolve()):
        raise ValueError(f"Media path outside the assets directory: {key}")
    return target


def encode(path):
    kind = MIME[path.suffix.lower()]
    return f"data:{kind};base64," + base64.b64encode(path.read_bytes()).decode("ascii")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def is_id(value):
    return isinstance(value, str) and ID.fullmatch(value)


def validate(book, assets):
    title = book.get("title", "")
    require(is_id(book.get("id")) and isinstance(title, str) and title.strip(), "Book id or title is missing")
    lines = book.get("lines", {})
    scenes = book.get("scenes", [])
    require(bool(lines) and bool(scenes), f"{title}: no script or scenes")
    require(all(is_id(key) and isinstance(beat.get("text"), str) and beat["text"].strip() for key, beat in lines.items()),
            f"{title}: invalid line ids or text")
    require(len(book.get("voices", {})) <= 4, f"{title}: only four family tracks can be selected")

    def media(key):
        require(isinstance(key, str) and (key in assets or INLINE.fullmatch(key)), f"{title}: missing media {key}")

    def references(keys):
        for key in keys:
            if key is not None:
                require(key in lines, f"{title}: missing line {key}")

    def check_motion(animation):
        media(animation["atlas"])
        require(len(animation["size"]) == 2 and all(isinstance(n, (int, float)) and 0 < n <= 100 for n in animation["size"]),
                f"{title}: invalid character size")
        cells = animation.get("frames", [animation.get("pose")])
        limit = animation.get("columns", 3) * animation.get("rows", 2)
        require(bool(cells) and all(isinstance(cell, int) and 0 <= cell < limit for cell in cells),
                f"{title}: frame missing or outside its sheet")
        require(bool(animation.get("from") if "frames" in animation else animation.get("at")),
                f"{title}: animation lacks placement")

    if book.get("cover"):
        media(book["cover"])
    sounds = {**EFFECTS, **book.get("effects", {})}
    for effect, path in book.get("effects", {}).items():
        require(is_id(effect), f"{title}: invalid sound name {effect}")
        media(path)
    ids = set()
    for scene in scenes:
        key = scene.get("id")
        require(is_id(key) and key not in ids and bool(scene.get("title")), f"{title}: invalid or duplicate scene {key}")
        ids.add(key)
        media(scene["image"])
        if scene.get("plate"):
            media(scene["plate"])
        points = {point["id"]: point for point in scene["hotspots"]}
        motions = scene.get("motions", {})
        require(len(points) == len(scene["hotspots"]), f"{title}, {key}: duplicate hotspot")
        references([*scene["entry"], *scene.get("end", []), scene.get("guide")])

        def check_effects(item):
            require(not item.get("motion") or item["motion"] in motions, f"{title}, {key}: unmatched motion")
            require(not item.get("effect") or item["effect"] in sounds, f"{title}, {key}: unmatched sound effect")

        for clip in [*scene["entry"], *scene.get("end", [])]:
            for cue in lines[clip].get("cues", []):
                require(0 <= cue["at"] <= 1 and (not cue.get("atSpot") or cue["atSpot"] in points),
                        f"{title}, {key}: invalid narration cue")
                check_effects(cue)
        for point_id, point in points.items():
            rect = point["rect"]
            require(is_id(point_id) and len(rect) == 4 and all(isinstance(n, (int, float)) and n >= 0 for n in rect)
                    and rect[2] > 0 and rect[3] > 0 and rect[0] + rect[2] <= 100.01 and rect[1] + rect[3] <= 100.01,
                    f"{title}, {key}: invalid rectangle for {point_id}")
            ambient = point.get("ambient", {})
            references([ambient.get("line")])
            check_effects(ambient)
        for step in scene["steps"]:
            require(step["tap"] in points, f"{title}, {key}: step has no tappable object: {step['tap']}")
            references([step.get("line"), step.get("hint")])
            check_effects(step)
        require(all(item in points for item in scene.get("demo", [])), f"{title}, {key}: unknown demonstration item")
        for animation in motions.values():
            check_motion(animation)
        if scene.get("actor"):
            check_motion(scene["actor"])

    for takes in book.get("recordings", {}).values():
        for key, value in takes.items():
            references([key])
            media(value)


def gather(value, assets):
    if isinstance(value, str):
        if value.startswith("assets/") and value not in assets:
            path = source(value)
            require(path.is_file(), f"Missing media {value}")
            assets[value] = encode(path)
    elif isinstance(value, list):
        for item in value:
            gather(item, assets)
    elif isinstance(value, dict):
        for item in value.values():
            gather(item, assets)


def hydrate(pack, assets):
    book = pack.get("book", pack)
    for key, value in pack.get("assets", {}).items():
        require(key.startswith("assets/") and INLINE.fullmatch(value), f"Invalid imported asset {key}")
        source(key)
        assets.setdefault(key, value)
    sources = book.pop("voiceSources", {})
    takes = book.setdefault("recordings", {})
    for track, pattern in sources.items():
        for key in book["lines"]:
            alias = pattern.replace("{id}", key)
            if source(alias).is_file():
                takes.setdefault(track, {}).setdefault(key, alias)
    gather(book, assets)
    validate(book, assets)
    return book


def script(source_text):
    return "<script>\n" + re.sub(r"</script", r"<\\/script", source_text, flags=re.I) + "\n</script>"


def bundle(only=None, local_packs=()):
    paths = sorted((ROOT / "data").glob("*.json")) + list(local_packs)
    packs = [json.loads(path.read_text(encoding="utf-8-sig")) for path in paths]
    if only:
        packs = [pack for pack in packs if pack.get("book", pack)["id"] == only]
    require(1 <= len(packs) <= 10, "Select between one and ten story packs")
    assets = {}
    books = [hydrate(pack, assets) for pack in packs]
    require(len({book["id"] for book in books}) == len(books), "Duplicate book id")
    for book in books:
        voiced = {key for takes in book["recordings"].values() for key in takes}
        for key in book["lines"].keys() - voiced:
            print(f"Caption only: {book['id']}/{key}")
    gather(EFFECTS, assets)

    data = json.dumps({"books": books, "assets": assets, "effects": EFFECTS}, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    embedded = '<script id="library-data">window.StorybookData=' + data + ';</script>'
    files = [ROOT / name for name in ("engine/music.js", "engine/play-controls.js", "engine/particles.js", "media.js", "app.js", "editor.js")]
    document = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "styles.css").read_text(encoding="utf-8")
    document = document.replace('<link rel="stylesheet" href="./styles.css">', f"<style>\n{css}\n</style>")
    return document.replace("<!-- Embedded story data and scripts -->", embedded + "\n" + "\n".join(
        script(path.read_text(encoding="utf-8")) for path in files
    ))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=ROOT / "dist/storybook-kit.html")
    parser.add_argument("--book", metavar="ID")
    parser.add_argument("--pack", type=Path, action="append", default=[], help="Include an additional local story JSON")
    args = parser.parse_args()
    try:
        html = bundle(args.book, args.pack)
    except (ValueError, KeyError, OSError) as error:
        parser.exit(1, f"Build failed: {error}\n")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(html, encoding="utf-8", newline="\n")
    print(f"{args.output} ({args.output.stat().st_size:,} bytes)")
