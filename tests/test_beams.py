import unittest
from pathlib import Path
from xml.etree import ElementTree

from src.beams import Stem, draw_group, groups
from src.score_stems import SONGS, rebuild


def endpoints(path):
    return [float(point.split()[0]) for point in path.get("d")[1:].split("L")]


def first_system(song):
    with Path(song, "systems.html").open() as score:
        next(score)  # Shared glyph definitions
        return ElementTree.fromstring(next(score))


class ScoreBeams(unittest.TestCase):
    def test_scores_match_written_rhythms(self):
        for song in SONGS:
            with self.subTest(song=song):
                svg = Path(song, "systems.html").read_text()
                self.assertTrue(rebuild(song, svg) == svg, f"Run make beams to update {song}")

    def test_rest_beat_and_quarter_break_groups(self):
        stems = [Stem(step, length, step * 10, 20, 20) for step, length in
                 [(0, 2), (4, 2), (6, 2), (8, 4), (12, 8), (20, 4)]]
        self.assertEqual([[s.step for s in g] for g in groups(stems, 0)],
                         [[0], [4, 6], [8], [12], [20]])

    def test_mixed_chords_keep_one_stem_direction(self):
        stems = [Stem(0, 4, 10, 10, 20), Stem(4, 2, 50, 40, 50), Stem(6, 2, 70, 50, 60)]
        paths = ElementTree.fromstring("<g>" + "".join(draw_group(stems, 30)) + "</g>")
        self.assertEqual(len(paths), 5)  # Three stems and two beam levels
        for path, stem in zip(paths, stems):
            self.assertGreater(endpoints(path)[0], stem.x)
        self.assertLess(endpoints(paths[3])[0], endpoints(paths[4])[0])

    def test_solar_opening(self):
        first, second = first_system("solar").findall("{*}g[@class='measure']")
        right = first.find("{*}g[@data-staff='0']")
        # Two quarters followed by a pair of eighths on beat four.
        self.assertEqual(len(right.findall("{*}path[@stroke-width='4.2']")), 1)
        self.assertFalse(any("q14" in p.get("d") for p in right.findall("{*}path")))
        # A dotted eighth and sixteenth need a beam and a short secondary hook.
        right = second.find("{*}g[@data-staff='0']")
        self.assertEqual(len(right.findall("{*}path[@stroke-width='4.2']")), 2)

    def test_summertime_left_hand(self):
        first = first_system("summertime").find("{*}g[@class='measure']")
        left = first.find("{*}g[@data-staff='1']")
        # Beat four has an eighth, two thirty-seconds and a sixteenth.
        stems = left.findall("{*}path[@stroke-width='1.45']")
        beams = left.findall("{*}path[@stroke-width='4.2']")
        self.assertEqual(len(beams), 3)
        start, end = endpoints(beams[0])
        self.assertAlmostEqual(start, endpoints(stems[-4])[0], delta=1)
        self.assertAlmostEqual(end, endpoints(stems[-1])[0], delta=1)
