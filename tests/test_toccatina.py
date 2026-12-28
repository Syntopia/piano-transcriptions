import json
from pathlib import Path
import unittest

import numpy as np

from src.recover import additions, recover
from src.toccatina import RECORDING, RECOVERY_SOURCE, SONG, midi


def reference():
    # One bar per line, one field per sixteenth. Ties count only on attack.
    names = 'C C# D Eb E F F# G Ab A Bb B'.split()
    attacks = set()
    for bar, line in enumerate(Path(__file__).with_name('toccatina.txt').read_text().splitlines()):
        if len(line.split()) != 16:
            raise ValueError(f'Incomplete reference bar {bar + 1}')
        for slot, chord in enumerate(line.split()):
            if chord != '-':
                for note in chord.split(','):
                    pitch = 12 * (1 + int(note[-1])) + names.index(note[:-1])
                    attacks.add((bar * 32 + slot * 2, pitch))
    return attacks


def onsets(score):
    return {(n[0], n[2]) for hand in ('right', 'left') for n in score[hand]}


class ToccatinaTest(unittest.TestCase):
    def test_reviewed_score(self):
        score = json.loads((SONG / 'notes.json').read_text())
        opening = {event for event in onsets(score) if event[0] < 192}
        self.assertGreaterEqual(len(opening & reference()), 153)
        self.assertLessEqual(len(opening - reference()), 3)
        self.assertIn((118, 52), opening)
        self.assertNotIn((118, 64), opening)
        self.assertEqual(midi(score), (SONG / 'Toccatina.mid').read_bytes())

    def test_six_bar_precision_and_recall(self):
        truth = reference()
        source = json.loads(RECOVERY_SOURCE.read_text())
        baseline = {event for event in onsets(source) if event[0] < 192}
        self.assertEqual((len(truth), len(baseline), len(truth & baseline)), (156, 127, 122))

        for recording in (RECORDING, SONG / 'original.ogg'):
            with self.subTest(recording=recording):
                result = recover(source, recording)
                events = onsets(result)
                self.assertTrue(onsets(source) <= events)
                self.assertEqual(len(events), len(result['left']) + len(result['right']))
                opening = {event for event in events if event[0] < 192}
                correct = len(opening & truth)
                print(f'{recording.suffix} bars 1–6, precision {correct}/{len(opening)} '
                      f'({correct/len(opening):.2%}), recall {correct}/{len(truth)} '
                      f'({correct/len(truth):.2%})')
                self.assertEqual((opening - baseline) - truth, set())
                self.assertGreaterEqual(correct, 147)
                self.assertTrue({(step, 40) for step in range(160, 186, 2)} <= opening)
                for hand in ('left', 'right'):
                    released = {}
                    for step, length, pitch, on, off, velocity in result[hand]:
                        self.assertLess(released.get(pitch, -1), on)
                        self.assertLess(on, off)
                        released[pitch] = off

    def test_no_attack_from_context_alone(self):
        sustained = np.ones(6001)
        sustained[[82, 165, 247, 331]] = 100
        frames = [{40}, set(), {40}, {40}]
        self.assertFalse(additions(frames, 1, sustained, sustained, .5))
        self.assertFalse(additions(frames, 0, sustained, sustained, .5))
