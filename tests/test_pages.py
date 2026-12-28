from html import unescape
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest
from xml.etree import ElementTree

from src.pages import build, samples


class PagesTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        preview = TemporaryDirectory()
        cls.addClassCleanup(preview.cleanup)
        cls.site = Path(preview.name) / "piano-transcriptions"
        build(cls.site)

    def test_only_licensed_audio(self):
        files = [p for p in self.site.rglob("*") if p.is_file()]
        self.assertEqual({p.relative_to(self.site).as_posix() for p in files if p.suffix == ".flac"},
                         set(samples()))
        for path in files:
            with self.subTest(path=path):
                self.assertIn(path.suffix, {"", ".md", ".txt", ".mid", ".html", ".json", ".js", ".css",
                                            ".flac", ".pdf", ".musicxml"})
                if path.suffix in {".html", ".js", ".json", ".musicxml"}:
                    self.assertNotIn(b"data:audio", path.read_bytes())
                if path.suffix == ".flac":
                    self.assertFalse(path.stem.startswith(("head", "chop", "pick", "trio", "live", "pluck", "room")))
                    self.assertEqual(path.read_bytes()[:4], b"fLaC")

    def test_pages_and_downloads(self):
        home = (self.site / "index.html").read_text()
        self.assertIn('content="0; url=./evans/07/"', home)
        self.assertIn("Theme From M*A*S*H", (self.site / "evans/07/index.html").read_text())
        pages = list(self.site.glob("*/**/index.html"))
        self.assertEqual(len(pages), 15)
        self.assertEqual(len(list(self.site.rglob("*.mid"))), 15)
        self.assertEqual(len(list(self.site.rglob("*.pdf"))), 5)
        self.assertEqual(len(list(self.site.rglob("*.musicxml"))), 5)
        for page in pages:
            with self.subTest(page=page):
                html = unescape(page.read_text())
                self.assertNotRegex(html, r'data-recording|/upload/|\.mp3|\.ogg')
                self.assertIn("CREDITS.md", html)
                midi, = re.findall(r'href="([^"]+\.mid)" download', html)
                self.assertEqual((page.parent / midi).read_bytes()[:4], b"MThd")
                downloads = re.findall(r'href="([^"]+)" download', html)
                if "evans" in page.relative_to(self.site).parts:
                    self.assertEqual(downloads, [midi])
                else:
                    pdf = midi.removesuffix(".mid") + ".pdf"
                    xml = midi.removesuffix(".mid") + ".musicxml"
                    self.assertCountEqual(downloads, [midi, pdf, xml])
                    self.assertTrue((page.parent / pdf).read_bytes().startswith(b"%PDF-"))
                    self.assertEqual(ElementTree.parse(page.parent / xml).getroot().tag, "score-partwise")
                for url in re.findall(r'(?:href|src)="([^"]+)"', html):
                    target = (page.parent / url.split("?")[0]).resolve()
                    self.assertTrue(target.is_relative_to(self.site.resolve()) and target.is_file(), url)
