import json
from pathlib import Path
import unittest


class LingusTest(unittest.TestCase):
    def test_ha1_and_hb1_have_straight_hat_eighths(self):
        score = json.loads(Path('lingus/notes.json').read_text())
        grid = score['grid']
        for bar in range(5, 21):
            with self.subTest(bar=bar):
                start, end = score['bars'][bar-1][:2]
                hats = [n for n in score['drums'] if start <= n[0] < end and n[2] in (42, 46)]
                self.assertEqual([n[0]-start for n in hats], list(range(0, 40, 4)))
                for step, _, key, on, off, *_ in hats:
                    self.assertEqual(on, grid[step])
                    if key == 46:
                        self.assertEqual(off, grid[step+4])

    def test_head_kick_and_snare_patterns(self):
        score = json.loads(Path('lingus/notes.json').read_text())

        def hits(bar, key):
            start, end = score['bars'][bar-1][:2]
            return [1+(step-start)/8 for step, _, k, *_ in score['drums']
                    if start <= step < end and k == key]

        # HA3 varies the two-bar kick pattern on the return.
        variations = {42: [1], 44: [5.5], 47: [1, 3, 5], 48: [5.5]}
        for bar in [*range(5, 21), *range(35, 51)]:
            with self.subTest(bar=bar):
                self.assertEqual(hits(bar, 36), variations.get(bar, [1, 5] if bar % 2 else []))
                self.assertEqual(hits(bar, 38), [3] if bar % 2 else [2])
        for bar in [*range(21, 27), *range(51, 65)]:
            with self.subTest(bar=bar):
                self.assertEqual(hits(bar, 38), [3])

    def test_return_cymbal_swell_and_drum_fills(self):
        score = json.loads(Path('lingus/notes.json').read_text())

        def drums(bar):
            start, end = score['bars'][bar-1][:2]
            return [n for n in score['drums'] if start <= n[0] < end]

        start, end = score['bars'][33][:2]
        swell, = drums(34)
        self.assertEqual(swell[2:5], [49, score['grid'][start], score['grid'][end]])
        self.assertEqual(swell[6], 'headSwell')
        for bar, keys in [(24, [47]), (25, [41]), (26, [41]), (36, [47, 41]),
                          (38, [41]*4), (40, [47, 41]), (46, [41, 41])]:
            with self.subTest(bar=bar):
                self.assertEqual([n[2] for n in drums(bar) if n[2] in (41, 47)], keys)
        for bar in [*range(21, 27), *range(34, 50)]:
            notes = drums(bar)
            self.assertEqual(len(notes), len({(n[0], n[2]) for n in notes}))
            for n in notes:
                self.assertTrue(Path('lingus/samples', n[6]+'.flac').is_file())

    def test_horn_pitch_curves_fit_each_note(self):
        score = json.loads(Path('lingus/notes.json').read_text())
        self.assertNotIn('trombone', score)
        for part in ('trumpet', 'sax'):
            with self.subTest(part=part):
                notes = score[part]
                self.assertTrue(all(a[4] <= b[3] for a, b in zip(notes, notes[1:])))
                curved = [n for n in notes if len(n) == 8]
                self.assertTrue(curved)
                for _, _, _, on, off, _, _, curve in curved:
                    self.assertEqual(len(curve), (off-on+9)//10)
                    self.assertLessEqual(max(map(abs, curve)), 200)
                    self.assertGreater(max(curve), min(curve))

    def test_lead_guitar_bends_follow_both_breaks(self):
        guitar = json.loads(Path('lingus/notes.json').read_text())['guitar']
        self.assertEqual(len({(n[0], n[2]) for n in guitar}), len(guitar))
        lead = [n for n in guitar if len(n) == 8]
        self.assertTrue(all(a[4] <= b[3] for a, b in zip(lead, lead[1:])))
        for _, _, _, on, off, _, muted, curve in lead:
            self.assertFalse(muted)
            self.assertEqual(len(curve), (off-on+9)//10)
            self.assertLessEqual(max(map(abs, curve)), 200)
        for start, end in [(62000, 81000), (150000, 159000), (159000, 187000)]:
            with self.subTest(start=start):
                cents = [c for n in lead if start <= n[3] < end for c in n[7]]
                self.assertGreater(max(cents), 100)
                self.assertLess(min(cents), -150)

    def test_synth_solo_bass_changes(self):
        score = json.loads(Path('lingus/notes.json').read_text())

        def line(bar):
            start, end = score['bars'][bar-1][:2]
            return [(step-start, key) for step, _, key, *_ in score['bass'] if start <= step < end]

        self.assertEqual(line(141), [(0, 36), (6, 36), (16, 36), (22, 36)])
        self.assertEqual([line(i)[0][1] for i in range(136, 153)],
                         [29] + [28, 28, 28, 28, 36, 36, 33, 29] * 2)
        for bar in (144, 152, 160, 168, 176, 184):
            self.assertEqual(line(bar)[-3:], [(20, 28), (24, 26), (28, 29)])
        self.assertEqual(line(213)[:2], [(0, 36), (6, 36)])
        self.assertIn((8, 36), line(317))

    def test_guitar_riff_keeps_its_pulse_under_the_band(self):
        score = json.loads(Path('lingus/notes.json').read_text())
        grid = score['grid']
        self.assertTrue(all(a < b for a, b in zip(grid, grid[1:])))
        rhythm = [0, 4, 6, 10, 12, 16, 20, 24, 28, 32, 36]
        for bar in [*range(1, 21), *range(35, 50)]:
            with self.subTest(bar=bar):
                start, end = score['bars'][bar-1][:2]
                guitar = [n for n in score['guitar'] if start <= n[0] < end and n[6]]
                self.assertEqual([(n[0]-start, n[2]) for n in guitar],
                                 [(step, k) for step in rhythm for k in (52, 57, 62)])
                for step, _, key, on, off, velocity, _ in guitar:
                    self.assertEqual(on, grid[step])
                    self.assertLess(off, grid[step+2])
                    if key != 52:
                        self.assertGreaterEqual(velocity, 70)

    def test_bar_34_finishes_the_lead_without_restarting_the_intro(self):
        score = json.loads(Path('lingus/notes.json').read_text())
        start, end = score['bars'][33][:2]
        guitar = [n for n in score['guitar'] if start <= n[0] < end]
        self.assertTrue(guitar)
        self.assertTrue(all(not n[6] for n in guitar))
        self.assertEqual([n[2] for n in guitar], [62, 62, 64, 67, 64, 62, 59, 57])
        self.assertLess(guitar[0][4], guitar[1][3])
        self.assertLess(min(guitar[-1][7]), -150)
