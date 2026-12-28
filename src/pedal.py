"""Estimate binary sustain from harmonics that persist after written key releases."""

import subprocess

import numpy as np


RATE = 12000
HOP = 25  # milliseconds
FFT = 2048


def spectrum(path):
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-nostdin', '-protocol_whitelist', 'file',
        '-i', str(path), '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-',
    ])
    audio = np.frombuffer(raw, '<f4')
    window = np.hanning(1200)
    hop = RATE * HOP // 1000
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(audio, 600), len(window))[::hop]
    magnitudes = np.empty((len(frames), FFT // 2 + 1), np.float32)
    for i in range(0, len(frames), 512):
        magnitudes[i:i+512] = np.abs(np.fft.rfft(frames[i:i+512] * window, FFT))
    return magnitudes


def estimate(score, magnitudes):
    notes = score['ep'] if 'ep' in score else score['left'] + score['right']
    end = score['grid'][-1]
    if len(magnitudes) * HOP < end:
        raise ValueError('Recording ends before the piano score')

    # Stop looking for a tail before the same key is struck again. The high
    # treble strings of an acoustic piano ring even when the dampers are down.
    next_attack = {}
    tails = []
    for _, _, key, on, off, *_ in sorted(notes, key=lambda n: n[3], reverse=True):
        stop = min(end, off + 1000, next_attack.get(key, end + 50) - 50)
        next_attack[key] = on
        if stop - off < 150 or (key >= 90 and 'ep' not in score):
            continue
        hz = 440 * 2 ** ((key - 69) / 12) * np.arange(1, 9)
        bins = np.rint(hz[(hz > 70) & (hz < 3500)] * FFT / RATE).astype(int)
        # Compare the same spectral peaks before attack, before release and
        # through the tail. Nearby bins estimate room noise and other parts.
        attack = round((on + min(60, (off - on) / 2)) / HOP)
        release = round((off - 35) / HOP)
        bins += magnitudes[attack, bins[:, None] + [-1, 0, 1]].argmax(axis=1) - 1
        before = magnitudes[max(0, on // HOP - 2), bins]
        peak = magnitudes[attack, bins]
        level = magnitudes[release, bins]
        valid = (peak > 1.5 * before) & (peak > .05 * peak.max()) & (level > .15 * peak)
        if valid.sum() < 2:
            continue
        start = (off + 50) // HOP
        tail = magnitudes[start:stop // HOP]
        energy = tail[:, bins]
        sides = (tail[:, bins - 3] + tail[:, bins + 3]) / 2
        ringing = valid & (energy > .35 * level) & (energy < 2 * level) & (energy > 1.6 * sides)
        heard = ringing.sum(axis=1) >= max(2, valid.sum() / 2)
        # Ignore a single weak frame, but stop at the first sustained decay.
        quiet = np.flatnonzero(~heard[1:] & ~heard[:-1])
        up = (start + int(quiet[0])) * HOP if quiet.size else stop
        if up - off >= 125:
            tails.append((max(on, off - HOP), up))

    # Use the first chord's decay for both hands. Chaining overlapping tails
    # in a fast run would keep every note ringing until the end of the run.
    pedal = []
    for down, up in sorted(tails):
        if pedal and down - pedal[-1][0] <= HOP:
            pedal[-1][1] = max(pedal[-1][1], up)
        elif not pedal or down >= pedal[-1][1] + HOP:
            pedal.append([down, up])
    return pedal
