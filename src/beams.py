"""Engrave one staff per measure when generating systems.html and print scores.

Collect one Stem per chord using written durations in 32nd-note grid units.
Pass each group to draw_group with the SVG y coordinate of the middle line.
"""

from itertools import groupby
from typing import NamedTuple


LEVELS = {1: 3, 2: 2, 3: 2, 4: 1, 6: 1, 8: 0, 12: 0, 16: 0, 24: 0}


class Stem(NamedTuple):
    step: int
    duration: int
    x: float
    top: float
    bottom: float


def groups(stems, start):
    group = []
    for stem in stems:
        if group:
            prev = group[-1]
            if (prev.duration >= 8 or stem.duration >= 8
                    or prev.step + prev.duration != stem.step
                    or (prev.step - start) // 8 != (stem.step - start) // 8):
                yield group
                group = []
        group.append(stem)
    if group:
        yield group


def draw_group(group, middle, drums=False):
    """Emit SVG paths. Positive direction means stems point down the page."""
    top = min(s.top for s in group)
    bottom = max(s.bottom for s in group)
    down = top > middle if drums else (top + bottom) / 2 <= middle
    sign = 1 if down else -1
    xs = [s.x - sign * 5.6 for s in group]
    outer = [s.bottom if down else s.top for s in group]
    levels = [LEVELS[s.duration] for s in group]

    # Follow the pitches gently, keeping the beam clear of every chord.
    slope = 0
    if len(group) > 1 and not drums:
        span = xs[-1] - xs[0]
        rise = max(-8, min(8, (outer[-1] - outer[0]) / 2))
        slope = max(-.18, min(.18, rise / span))
    intercept = max(sign * (y - slope * x) for x, y in zip(xs, outer)) + 32

    def beam_y(x, level):
        return slope * x + sign * (intercept - level * 6.6)

    def line(x, y, x2, y2, width):
        return (f'<path d="M{x:.1f} {y:.1f}L{x2:.1f} {y2:.1f}" '
                f'stroke="currentColor" stroke-width="{width}"/>')

    for x, stem in zip(xs, group):
        yield line(x, stem.top if down else stem.bottom, x, beam_y(x, 0), 1.45)

    if len(group) == 1:
        x = xs[0]
        for level in range(levels[0]):
            yield (f'<path d="M{x:.1f} {beam_y(x, level):.1f}q14 {-sign*10} 9 {-sign*21}'
                   f'q1 {sign*8} -9 {sign*14}Z"/>')
        return

    # Each uninterrupted level is one stroke. A lone subdivision gets a hook.
    for level in range(max(levels)):
        for connected, run in groupby(range(len(xs)), lambda i: levels[i] > level):
            if not connected:
                continue
            indices = list(run)
            i, j = indices[0], indices[-1]
            left, right = xs[i] - .7, xs[j] + .7
            if i == j:
                if i == len(xs) - 1 or (i and group[i].step % 4):
                    left = xs[i] - min(9, (xs[i] - xs[i-1]) / 2)
                else:
                    right = xs[i] + min(9, (xs[i+1] - xs[i]) / 2)
            yield line(left, beam_y(left, level), right, beam_y(right, level), 4.2)
