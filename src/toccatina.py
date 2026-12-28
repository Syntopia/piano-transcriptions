"""Generate a separate performance with the original tempo map and pedal."""

import json
from pathlib import Path
import struct

import numpy as np

from src.recover import recover


SONG = Path('kapustin')
RECORDING = Path('uploads/Kapustin - Toccatina 8 concert etude op.40-3.mp3')
# The spectral recovery is a comparison against the pre-review transcription.
RECOVERY_SOURCE = SONG / 'recovered' / 'source.json'


def delta(ticks):
    data = [ticks & 127]
    while ticks >= 128:
        ticks >>= 7
        data.insert(0, 128 | (ticks & 127))
    return bytes(data)


def midi(score):
    original = (SONG / 'Toccatina.mid').read_bytes()
    if original[:18] != b'MThd' + struct.pack('>IHHH', 6, 1, 3, 480) + b'MTrk':
        raise ValueError('Expected the three-track Toccatina MIDI with 480 ticks per quarter')
    # Preserve the conductor track with its tempo, time signatures and markers.
    data = original[:22 + int.from_bytes(original[18:22], 'big')]
    grid = score['grid']
    steps = np.arange(len(grid))

    def tick(ms):
        return round(np.interp(ms, grid, steps) * 60)

    for channel, hand in enumerate(('right', 'left')):
        name = b'RH' if hand == 'right' else b'LH'
        events = [(0, b'\xff\x03\x02' + name), (0, bytes([192 + channel, 0]))]
        for step, _, pitch, _, off, velocity in score[hand]:
            events.append((step * 60, bytes([144 + channel, pitch, velocity])))
            events.append((tick(off), bytes([128 + channel, pitch, 0])))
        for down, up in score['pedal']:
            events.append((tick(down), bytes([176 + channel, 64, 100])))
            events.append((tick(up), bytes([176 + channel, 64, 0])))
        events.append(((len(grid) - 1) * 60, b'\xff\x2f\x00'))
        previous = 0
        track = bytearray()
        for time, message in sorted(events, key=lambda e: e[0]):
            track.extend(delta(time - previous) + message)
            previous = time
        data += b'MTrk' + struct.pack('>I', len(track)) + track
    return data


if __name__ == '__main__':
    source = json.loads(RECOVERY_SOURCE.read_text())
    print('Checking piano attacks against the original MP3', flush=True)
    result = recover(source, RECORDING)
    output = SONG / 'recovered'
    output.mkdir(exist_ok=True)
    (output / 'Toccatina.mid').write_bytes(midi(result))
    (output / 'notes.json').write_text(json.dumps(result, separators=(',', ':')))
    count = sum(len(result[h]) - len(source[h]) for h in ('left', 'right'))
    print(f'Added {count} attacks across the recording. Saved MIDI and notes in {output}')
