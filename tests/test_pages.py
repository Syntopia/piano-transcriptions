from html import unescape
import json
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
        self.assertEqual(len(list(self.site.rglob("*.pdf"))), 15)
        self.assertEqual(len(list(self.site.rglob("*.musicxml"))), 15)
        for page in pages:
            with self.subTest(page=page):
                html = unescape(page.read_text())
                self.assertNotRegex(html, r'data-recording|/upload/|\.mp3|\.ogg')
                self.assertIn("CREDITS.md", html)
                midi, = re.findall(r'href="([^"]+\.mid)" download', html)
                self.assertEqual((page.parent / midi).read_bytes()[:4], b"MThd")
                downloads = re.findall(r'href="([^"]+)" download', html)
                pdf = midi.removesuffix(".mid") + ".pdf"
                xml = midi.removesuffix(".mid") + ".musicxml"
                self.assertCountEqual(downloads, [midi, pdf, xml])
                self.assertTrue((page.parent / pdf).read_bytes().startswith(b"%PDF-"))
                self.assertEqual(ElementTree.parse(page.parent / xml).getroot().tag, "score-partwise")
                for url in re.findall(r'(?:href|src)="([^"]+)"', html):
                    target = (page.parent / url.split("?")[0]).resolve()
                    self.assertTrue(target.is_relative_to(self.site.resolve()) and target.is_file(), url)

    def test_evans_musicxml_matches_player(self):
        for number in range(1, 11):
            folder = self.site / "evans" / f"{number:02}"
            score = json.loads((folder / "notes.json").read_text())
            xml, = folder.glob("*.musicxml")
            root = ElementTree.parse(xml).getroot()
            drums = {m.get("id"): int(m.findtext("midi-unpitched")) - 1
                     for m in root.findall(".//midi-instrument[midi-unpitched]")}
            names = ("right", "left", "bass", "drums")
            for part, name in zip(root.findall("part"), names, strict=True):
                with self.subTest(piece=xml.stem, part=name):
                    self.assertEqual(part.findtext("measure/attributes/divisions"), "8")
                    transpose = int(part.findtext("measure/attributes/transpose/octave-change", "0"))
                    attacks = []
                    for measure, (start, end, *_) in zip(part, score["bars"], strict=True):
                        cursor = start
                        for note in measure.findall("note"):
                            if note.find("chord") is None:
                                onset = cursor
                                cursor += int(note.findtext("duration"))
                            if note.find("rest") is not None:
                                continue
                            if name == "drums":
                                key = drums[note.find("instrument").get("id")]
                            else:
                                pitch = note.find("pitch")
                                key = 12 * (1 + transpose + int(pitch.findtext("octave")))
                                key += "C D EF G A B".index(pitch.findtext("step"))
                                key += int(pitch.findtext("alter", "0"))
                            attacks.append((onset, key))
                        self.assertEqual(cursor, end)
                    self.assertCountEqual(attacks, [(t, k) for t, _, k, *_ in score[name]])
