from html import unescape
import json
from pathlib import Path
import re
import unittest
from zipfile import ZipFile


class EvansTest(unittest.TestCase):
    def test_bass_pitch_curves_and_album_download(self):
        with ZipFile('Bill Evans - You Must Believe In Spring (MIDI).zip') as album:
            for number in range(1, 11):
                folder = Path('evans', f'{number:02}')
                with self.subTest(song=folder):
                    score = json.loads((folder / 'notes.json').read_text())
                    lengths = {str(on): (off-on+9)//10 for _, _, _, on, off, _ in score['bass']}
                    self.assertTrue(score['bassSlides'])
                    for on, curve in score['bassSlides'].items():
                        self.assertEqual(len(curve), lengths[on])
                        self.assertLessEqual(max(map(abs, curve)), 200)
                        self.assertGreater(max(curve), min(curve))
                    midi, = folder.glob('*.mid')
                    self.assertEqual(album.read(f'{number:02} - {midi.name}'), midi.read_bytes())

    def test_trio_scores(self):
        for number in range(1, 11):
            folder = Path('evans', f'{number:02}')
            with self.subTest(song=folder):
                page = (folder / 'index.html').read_text()
                midi, = folder.glob('*.mid')
                self.assertIn(f'href="{midi.name}" download', unescape(page))
                self.assertEqual(re.findall(r'data-source="(.*?)"', page),
                                 ['mix', 'piano', 'bass', 'drums', 'original'])
                recording = Path('Bill Evans - You Must Believe In Spring', f'{number:02} - {midi.stem}.mp3')
                self.assertIn(f'data-source="original" data-recording="/{recording}"', unescape(page))
                self.assertTrue(recording.is_file())
                score = json.loads((folder / 'notes.json').read_text())
                sheet = (folder / 'systems.html').read_text()
                grid = score['grid']
                self.assertEqual((grid[0], grid[-1]), (0, score['duration']))
                self.assertTrue(all(b > a for a, b in zip(grid, grid[1:])))
                self.assertEqual(sheet.count('class="measure"'), len(score['bars']))
                self.assertEqual([i for _, a, b, _ in score['form'] for i in range(a, b + 1)],
                                 list(range(len(score['bars']))))
                heads = []
                for staff, part in enumerate(('right', 'left', 'bass', 'drums')):
                    self.assertTrue(score[part])
                    released = {}
                    for step, length, key, on, off, velocity in score[part]:
                        self.assertTrue(0 <= step < len(grid) - 1 and length > 0)
                        self.assertTrue(released.get(key, -1) < on < off <= grid[-1])
                        self.assertTrue(0 < velocity < 128)
                        released[key] = off
                        heads.append(f'{staff}-{step}-{key}')
                self.assertEqual(len(set(heads)), len(heads))
                self.assertCountEqual(heads, re.findall(r'data-note="(.*?)"', sheet))
