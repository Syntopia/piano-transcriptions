import json
from pathlib import Path
import tempfile
import unittest
import wave

import numpy as np

from src.pedal import estimate, spectrum, RATE
from src.track_pedal import sustain_track


class PedalTest(unittest.TestCase):
    def test_sounding_tail_and_early_damping(self):
        # The same written A4 releases at 400 ms in both performances.
        score = {'left': [], 'right': [[0, 2, 69, 100, 400, 80]], 'grid': [100, 1200]}
        t = np.arange(2 * RATE) / RATE
        tone = sum(np.sin(2 * np.pi * f * t) for f in (440, 880, 1320))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'note.wav'
            for stop in (.4, .8):
                signal = tone * (t >= .1) * (t < stop)
                with wave.open(str(path), 'wb') as out:
                    out.setparams((1, 2, RATE, 0, 'NONE', ''))
                    out.writeframes((signal * 6000).astype('<i2').tobytes())
                pedals = estimate(score, spectrum(path))
                if stop == .4:
                    self.assertEqual(pedals, [])
                else:
                    (down, up), = pedals
                    self.assertLess(down, 400)
                    self.assertAlmostEqual(up, 800, delta=50)

    def test_pedal_intervals_and_export(self):
        for song in ('kapustin', 'solar', 'caribe', 'summertime', 'lingus'):
            with self.subTest(song=song):
                folder = Path(song)
                score = json.loads((folder / 'notes.json').read_text())
                self.assertTrue(score['pedal'])
                last = score['grid'][0] - 1
                for down, up in score['pedal']:
                    self.assertLess(last, down)
                    self.assertLess(down, up)
                    self.assertLessEqual(up, score['grid'][-1])
                    last = up
                if song != 'kapustin':
                    file, = folder.glob('*.mid')
                    data = file.read_bytes()
                    self.assertEqual(sustain_track(data, score), data)
