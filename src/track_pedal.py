"""Write estimated pedal intervals to the player model and MIDI CC64."""

from bisect import bisect_right
import json
from pathlib import Path
import struct

from src.pedal import estimate, spectrum
from src.toccatina import SONG, delta, midi


def sustain_track(source, score):
    # The four ensemble exports use 960 PPQ and one bar before the first
    # downbeat. Keep their instrument tracks intact, including pitch bends.
    if source[:10] != b'MThd\x00\x00\x00\x06\x00\x01' or source[12:14] != b'\x03\xc0':
        raise ValueError('Expected format 1 MIDI at 960 PPQ')
    times = [score['grid'][l] for l, *_ in score['bars']] + [score['musicEnd']]
    ticks = [3840 + 120 * l for l, *_ in score['bars']] + [3840 + 120 * (len(score['grid']) - 1)]

    def tick(t):
        j = min(len(times) - 2, bisect_right(times, t) - 1)
        return ticks[j] + round((t - times[j]) * (ticks[j+1] - ticks[j]) / (times[j+1] - times[j]))

    header = b'\x00\xff\x03\x07Sustain'
    track = bytearray(header)
    previous = 0
    channels = (2,) if 'ep' in score else (0, 1)
    for down, up in score['pedal']:
        for time, value in ((tick(down), 100), (tick(up), 0)):
            for channel in channels:
                track.extend(delta(time - previous) + bytes([176 + channel, 64, value]))
                previous = time
    track.extend(delta(ticks[-1] - previous) + b'\xff\x2f\x00')

    # Replace our own final track when regenerating.
    count = int.from_bytes(source[10:12], 'big')
    start = source.rfind(b'MTrk')
    if source[start + 8:].startswith(header):
        source = source[:start]
        count -= 1
    return (source[:10] + struct.pack('>H', count + 1) + source[12:]
            + b'MTrk' + struct.pack('>I', len(track)) + track)


def update(folder):
    print(f'Analyzing sustain in {folder}', flush=True)
    file = folder / 'notes.json'
    score = json.loads(file.read_text())
    score['pedal'] = estimate(score, spectrum(folder / 'original.ogg'))
    midi_file, = folder.glob('*.mid')
    data = midi(score) if folder == SONG else sustain_track(midi_file.read_bytes(), score)
    midi_file.write_bytes(data)
    file.write_text(json.dumps(score, separators=(',', ':'), ensure_ascii=False))
    print(f"Saved {len(score['pedal'])} pedal intervals in {folder}", flush=True)


if __name__ == '__main__':
    for song in ('kapustin', 'solar', 'summertime', 'caribe', 'lingus'):
        update(Path(song))
