"""Rebuild just the stem layer of the three MusicXML-backed player scores."""

import re
from itertools import groupby
from pathlib import Path
from xml.etree import ElementTree

from src.beams import Stem, draw_group, groups


SONGS = ("solar", "summertime", "caribe")
# These scores store stems, flags and beams together at the end of each staff.
LAYER = re.compile(r'<path d="M[^"]+" stroke="currentColor" stroke-width="1\.45"/>'
                   r'(?:<path d="[^"]+"[^>]*/>)*(?=</g>)')


def center(head):
    if head.tag.endswith("}use"):
        position = head.get("transform").removeprefix("translate(").partition(")")[0]
        x, y = map(float, position.split())
        return x + 8, y - 5
    # The first diagonal of a crossed percussion head starts at its upper left.
    x, y = map(float, head.get("d")[1:].split("L")[0].split())
    return x + 5, y + 5


def staff_stems(row, measure, middle):
    # Use written lengths. Performed note-offs can overlap the next attack.
    lengths = [int(n.findtext("duration")) for n in measure.findall("note")
               if n.find("rest") is None and n.find("chord") is None
               and n.find("grace") is None]
    chords = groupby(row.findall("{*}g[@data-note]"), lambda g: int(g.get("data-note").split("-")[1]))
    for (step, chord), length in zip(chords, lengths, strict=True):
        if length == 32:
            continue
        heads = [center(note[0]) for note in chord]
        # SVG positions are rounded to tenths. Restore the half-space pitch grid.
        ys = [middle + round((y - middle) / 5.25) * 5.25 for _, y in heads]
        yield Stem(step, length, heads[0][0], min(ys), max(ys))


def rebuild(song, svg):
    score = ElementTree.parse(Path(song, song.title() + ".musicxml"))
    bars = zip(*(part.findall("measure") for part in score.findall("part")), strict=True)
    systems = (ElementTree.fromstring(line) for line in svg.splitlines()[1:])
    measures = ((system, m) for system in systems for m in system.findall("{*}g[@class='measure']"))
    layers = []
    for i, (bar, (system, measure)) in enumerate(zip(bars, measures, strict=True)):
        rows = measure.findall("{*}g[@data-staff]")
        headers = system.findall("{*}g[@data-top]")
        for part, (music, row, header) in enumerate(zip(bar, rows, headers, strict=True)):
            middle = float(header.get("data-top")) + 21
            paths = [path for group in groups(staff_stems(row, music, middle), i * 32)
                     for path in draw_group(group, middle, drums=part == 3)]
            if paths:
                layers.append("".join(paths))
    replacements = iter(layers)
    result, count = LAYER.subn(lambda _: next(replacements), svg)
    if count != len(layers):
        raise ValueError(f"{song}: expected {len(layers)} stem layers, found {count}")
    return result


if __name__ == "__main__":
    for song in SONGS:
        path = Path(song, "systems.html")
        print(f"Rebuilding beams in {path}")
        path.write_text(rebuild(song, path.read_text()))
