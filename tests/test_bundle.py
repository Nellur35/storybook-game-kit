import base64
import json
import re
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from tools import bundle


class BundleTests(unittest.TestCase):
    def test_checked_in_demo_matches_the_sources(self):
        self.assertEqual((bundle.ROOT / "play.html").read_text(encoding="utf-8"), bundle.bundle())

    def test_demo_has_all_its_media_embedded(self):
        document = bundle.bundle("robot")
        payload = re.search(r"window.StorybookData=(.*?);</script>", document).group(1)
        page = json.loads(payload)
        self.assertEqual([book["id"] for book in page["books"]], ["robot"])
        robot = page["books"][0]
        self.assertEqual(set(robot["recordings"]["preview"]), set(robot["lines"]))
        self.assertEqual({effect for effect in page["effects"]}, {"bell", "drum", "wind", "cheer"})
        for path, source in page["assets"].items():
            with self.subTest(path=path):
                mime, encoded = source.split(",", 1)
                self.assertIn(mime.split(":")[1].split("/")[0], {"image", "audio"})
                self.assertEqual(base64.b64decode(encoded, validate=True), bundle.source(path).read_bytes())

    def test_local_pack_can_be_packaged_without_other_stories(self):
        with TemporaryDirectory() as folder:
            pack = Path(folder, "birthday.json")
            story = json.loads((bundle.ROOT / "data/robot.json").read_text(encoding="utf-8"))
            story.update(id="birthday", title="דוגמה אישית")
            story.pop("voiceSources")
            pack.write_text(json.dumps(story, ensure_ascii=False), encoding="utf-8")
            html = bundle.bundle("birthday", [pack])
        self.assertIn('"id":"birthday"', html)
        self.assertNotIn('"id":"robot","title":', html)

    def test_unknown_action_and_media_escape_are_rejected(self):
        with TemporaryDirectory() as folder:
            draft = Path(folder, "broken.json")
            story = json.loads((bundle.ROOT / "data/robot.json").read_text(encoding="utf-8"))
            story.update(id="broken")
            story["scenes"][0]["steps"][0]["tap"] = "missing"
            draft.write_text(json.dumps(story), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "step has no tappable object"):
                bundle.bundle("broken", [draft])
        with self.assertRaisesRegex(ValueError, "outside the assets directory"):
            bundle.source("assets/../README.md")
