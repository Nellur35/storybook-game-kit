import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = (ROOT / "play.html").as_uri()
OBSERVE_MEDIA = """
window.storybookTestAudio = [];
const originalPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function () {
    this.playbackRate = 4;
    this.addEventListener('playing', () => storybookTestAudio.push(this.src), { once: true });
    return originalPlay.call(this);
};
"""


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.playwright = sync_playwright().start()
        cls.addClassCleanup(cls.playwright.stop)
        cls.browser = cls.playwright.chromium.launch(executable_path=os.environ.get("STORYBOOK_BROWSER_EXECUTABLE"))
        cls.addClassCleanup(cls.browser.close)

    def setUp(self):
        self.context = self.browser.new_context(
            offline=True, viewport={"width": 844, "height": 390},
            is_mobile=True, has_touch=True, accept_downloads=True,
        )
        self.addCleanup(self.context.close)
        self.context.add_init_script(OBSERVE_MEDIA)
        self.page_errors = []
        self.remote_requests = []
        self.context.on("page", self.monitor)
        self.page = self.context.new_page()
        self.page.goto(DEMO)
        self.reader = self.page.locator("#reader")

    def monitor(self, page):
        page.on("pageerror", lambda error: self.page_errors.append(str(error)))
        page.on("request", self.record_request)

    def record_request(self, request):
        if request.url.startswith(("https://", "http://")):
            self.remote_requests.append(request.url)

    def tearDown(self):
        self.assertEqual(self.page_errors, [])
        self.assertEqual(self.remote_requests, [])

    def stage(self, phase):
        expect(self.reader).to_have_attribute("data-phase", phase, timeout=18000)

    def touch(self, name):
        self.page.locator(f'.hotspot[data-spot="{name}"]').tap()

    def test_ordered_play_checks_hints_animations_and_sound(self):
        self.page.locator(".book-button").tap()
        self.stage("explore")
        self.assertTrue(self.page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        self.touch("bell")
        expect(self.reader).to_have_attribute("data-step", "0")
        expect(self.page.locator('.choice[data-spot="robot"]')).to_have_class("choice hint")
        self.touch("robot")
        self.stage("explore")
        expect(self.reader).to_have_attribute("data-step", "1")
        expect(self.page.locator("#actors")).to_have_attribute("data-pose", "2")
        self.touch("bell")
        self.stage("ready")
        self.page.locator("#next").tap()
        self.stage("explore")
        expect(self.reader).to_have_attribute("data-scene", "duet")
        self.page.locator("#guide").tap()
        self.stage("guide")
        self.stage("explore")
        self.touch("bell")
        expect(self.reader).to_have_attribute("data-step", "0")
        self.touch("drum")
        self.stage("explore")
        self.touch("bell")
        self.stage("done")
        self.assertTrue(self.page.evaluate("""() => ['bell','drum'].every(effect =>
            storybookTestAudio.includes(StorybookData.assets[StorybookData.effects[effect]]))"""))

    def test_press_and_release_exit_preserves_completed_step(self):
        self.page.locator(".book-button").tap()
        self.stage("explore")
        self.touch("robot")
        self.stage("explore")
        back = self.page.locator("#back")
        back.tap()
        expect(self.reader).to_be_visible()
        self.page.keyboard.press("Escape")
        expect(self.page.locator("#exit-dialog")).to_be_visible()
        self.page.locator("#confirm-exit").tap()
        expect(self.page.locator("#exit-dialog")).to_be_visible()
        self.page.locator("#continue-reading").tap()
        expect(self.reader).to_have_attribute("data-step", "1")
        box = back.bounding_box()
        self.page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        self.page.mouse.down()
        self.page.wait_for_timeout(1300)
        expect(self.reader).to_be_visible()
        self.page.mouse.up()
        expect(self.reader).to_be_hidden()
        self.page.locator(".book-button").tap()
        expect(self.reader).to_have_attribute("data-step", "1")

    def test_story_mode_pauses_on_touch_and_then_finishes_automatically(self):
        self.page.locator(".book-button").tap()
        self.page.locator("#mode").tap()
        self.touch("robot")
        resume = self.page.locator("#resume")
        expect(resume).to_be_visible()
        expect(self.reader).to_have_attribute("data-step", "0")
        resume.tap()
        expect(resume).to_be_hidden()
        expect(self.reader).to_have_attribute("data-scene", "duet", timeout=20000)
        self.stage("done")

    def test_editor_exports_a_story_that_can_play_offline(self):
        self.page.locator("#open-editor").tap()
        self.page.locator("#duplicate-book").tap()
        self.page.locator("#edit-title").fill("סיפור משפחתי")
        self.page.locator("#edit-onion").check()
        expect(self.page.locator("#edit-frame")).to_have_attribute("max", "5")
        with TemporaryDirectory() as folder:
            destination = Path(folder, "story.html")
            with self.page.expect_download() as exported:
                self.page.locator("#save-html").tap()
            exported.value.save_as(destination)
            result = self.context.new_page()
            result.goto(destination.as_uri())
            expect(result.locator(".book")).to_contain_text("סיפור משפחתי")
            result.locator(".book-button").tap()
            expect(result.locator("#reader")).to_have_attribute("data-phase", "explore", timeout=18000)
            result.locator('.hotspot[data-spot="robot"]').tap()
            expect(result.locator("#reader")).to_have_attribute("data-step", "1")
            result.close()
