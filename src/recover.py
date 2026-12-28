"""Conservative second pass over a piano transcription on a sixteenth-note grid."""

from copy import deepcopy
import subprocess

import numpy as np


# At 12 kHz a one-second zero-padded FFT gives 1 Hz bin spacing.
RATE = 12000
WINDOW = np.hanning(round(.120 * RATE))
PARTIAL = np.arange(1, 21)
FUNDAMENTAL = 440 * 2 ** ((np.arange(109) - 69) / 12)
# Approximate tuning and stretch of the piano strings in this recording.
HZ = FUNDAMENTAL[:, None] * 1.004 * PARTIAL * (1 + .000075 * PARTIAL**2)
BINS = np.rint(HZ).astype(int).clip(max=RATE // 2 - 15)


def spectra(path, grid):
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-nostdin', '-protocol_whitelist', 'file',
        '-i', str(path), '-ac', '2', '-ar', str(RATE), '-f', 'f32le', '-',
    ])
    audio = np.frombuffer(raw, '<f4').reshape(-1, 2)
    if abs(len(audio) - grid[-1] * 12) > len(WINDOW):
        raise ValueError('Recording duration does not match the transcription grid')
    padded = np.pad(audio, ((len(WINDOW), len(WINDOW)), (0, 0)))

    def spectrum(start):
        window = padded[start:start + len(WINDOW)] * WINDOW[:, None]
        return np.linalg.norm(np.fft.rfft(window, RATE, axis=0), axis=1)

    starts = np.array(grid[:-1:2]) * 12
    before = np.array([spectrum(t) for t in starts])
    after = np.array([spectrum(t + len(WINDOW)) for t in starts])
    return before, after


def evidence(before, after, pitches, floor):
    # Mask partials already explained by the first pass. Measure attack energy
    # above the decaying previous sound and the local spectral background.
    occupied = HZ[list(pitches)].ravel()
    separate = ~np.any(abs(HZ[:, :, None] - occupied) < 18, axis=2)
    growth = (after[BINS] - .9 * before[BINS]).clip(min=0)
    growth *= separate & (HZ < 2600)
    side = (after[BINS - 15] + after[BINS + 15]) / 2
    strength = (growth - .5 * side).clip(min=0) / (floor + .4 * side + .03 * after.max())
    partials = np.log1p(strength)
    # Discount the loudest partial and require two independently rising peaks.
    scores = partials.sum(axis=1) - .7 * partials.max(axis=1)
    peaks = (growth > 0) & (after[BINS] - before[BINS] > .75 * floor)
    scores[peaks.sum(axis=1) < 2] = 0
    return scores, growth


def additions(frames, i, before, after, floor):
    pitches = frames[i]
    scores, growth = evidence(before, after, pitches, floor)
    previous = frames[i - 1] if i else set()
    if not pitches:
        # A hole inside a run, or immediately before two identical attacks.
        repeated = frames[i + 1] & (previous | frames[i + 2])
        if repeated:
            return {k for k in repeated if scores[k] > .1}
        if i >= 2 and len(frames[i - 2]) > 1:
            bass = min(frames[i - 2])
            if scores[bass] > 1.2:
                return {bass}
        return set()

    low, high = min(pitches), max(pitches)
    if low == high:
        # Competing bass intervals can explain the same overtones. Pick one.
        pairs = [k for k in (low - 7, low - 12, low + 5) if 24 <= k <= 53]
        if pairs:
            best = max(pairs, key=scores.__getitem__)
            if scores[best] > 1.2:
                return {best}
            octave = low - 12
            if octave in pairs and scores[octave] > .35 and growth[octave, 2] > .3 * after.max():
                return {octave}
        return set()

    # Limit chord completion to the low and middle registers. Reject ambiguous
    # clusters and octave-related inner candidates instead of stacking guesses.
    if high > 72 or low > 60:
        return set()
    found = set()
    if 48 <= low <= 55:
        bass = max(range(low - 12, low - 6), key=scores.__getitem__)
        if scores[bass] > 2:
            found.add(bass)
            scores, growth = evidence(before, after, pitches | found, floor)
    elif 36 <= low < 48:
        # Only odd partials distinguish the bottom of an octave from its top.
        odd = growth[low - 12, 2::2]
        if scores[low - 12] and np.log1p(odd / (4 * floor)).sum() > 3.5:
            found.add(low - 12)
    inner = [k for k in range(max(low - 5, 48), high)
             if k not in pitches and scores[k] > (.75 if k + 12 in pitches else 1)]
    if len(inner) <= 2 and len({k % 12 for k in inner}) == len(inner):
        found.update(inner)
    if previous and min(previous) < min(low, 48) and scores[min(previous)] > 1.2:
        found.add(min(previous))
    return found


def recover(score, path):
    grid = score['grid']
    frames = [{} for _ in grid[:-1:2]]
    result = deepcopy(score)
    for hand in ('left', 'right'):
        for note in result[hand]:
            step, _, pitch, *_ = note
            if step % 2:
                raise ValueError('Expected sixteenth-note onsets')
            frames[step // 2][pitch] = (hand, note)

    before, after = spectra(path, grid)
    floor = .012 * np.median(after.max(axis=1))
    if floor <= 0:
        raise ValueError('Insufficient signal at grid onsets')
    # Never let recovered notes seed more predictions.
    pitches = [set(frame) for frame in frames] + [set(), set()]
    for i, frame in enumerate(frames):
        for k in additions(pitches, i, before[i], after[i], floor):
            step = 2 * i
            on = grid[step]
            off = on + round(.8 * (grid[step + 2] - on))
            if frame:
                hand, anchor = frame[min(frame, key=lambda p: abs(p - k))]
                if k < 48:
                    hand = 'left'
            else:
                anchor_frame = frames[i + 1] if k in pitches[i + 1] else frames[i - 2]
                hand, anchor = anchor_frame[k]
            result[hand].append([step, 2, k, on, off, round(.9 * anchor[5])])

    # Split merged attacks so an old note-off cannot cut off the new strike.
    for hand in ('left', 'right'):
        result[hand].sort()
        last = {}
        for note in result[hand]:
            step, _, k, on, *_ = note
            if k in last:
                prior = last[k]
                prior[1] = min(prior[1], step - prior[0])
                prior[4] = min(prior[4], on - 1)
            last[k] = note
    return result
