"""Export the written Bill Evans trio scores, using the same grid as the player."""

import json
from pathlib import Path
from xml.etree import ElementTree as ET


PARTS = ("Piano RH", "Piano LH", "Bass", "Drums")
DRUMS = {
    36: ("Kick", "F4"), 38: ("Snare", "B4"), 41: ("Low tom", "G4"),
    42: ("Hi-hat", "G5"), 47: ("Mid tom", "C5"), 49: ("Crash", "B5"), 51: ("Ride", "F5"),
}
TYPES = {1: "32nd", 2: "16th", 4: "eighth", 8: "quarter", 16: "half", 32: "whole"}
CLEFS = {"#g11e": ("G", 2), "#g122": ("F", 4)}
RESTS = {"#g13d": 8, "#g13e": 4, "#g13f": 2}


def add(parent, tag, value=None, **attrs):
    child = ET.SubElement(parent, tag, attrs)
    if value is not None:
        child.text = str(value)
    return child


def part_list(root):
    listing = add(root, "part-list")
    for number, name in enumerate(PARTS, 1):
        pid = f"P{number}"
        part = add(listing, "score-part", id=pid)
        add(part, "part-name", name)
        instruments = {k: v[0] for k, v in DRUMS.items()} if number == 4 else {1: name}
        for key, label in instruments.items():
            add(add(part, "score-instrument", id=f"{pid}-I{key}"), "instrument-name", label)
        for key in instruments:
            midi = add(part, "midi-instrument", id=f"{pid}-I{key}")
            add(midi, "midi-channel", (1, 2, 7, 10)[number-1])
            if number == 4:
                add(midi, "midi-unpitched", key+1)
            else:
                add(midi, "midi-program", 36 if number == 3 else 1)
        add(root, "part", id=pid)


def rhythm(staff, middle, first, end):
    # The player stores sounding lengths, including pedal overlap. Read the
    # engraved rests backwards from each next onset to get written durations.
    events = []
    cursor = end
    heads = []
    dotted = extra_flag = False
    for glyph in reversed(staff):
        if glyph.get("data-note"):
            _, step, key = map(int, glyph.get("data-note").split("-"))
            if heads and step == cursor:
                heads.append((key, glyph[0]))
            else:
                heads = [(key, glyph[0])]
                events.append((cursor-step, heads))
                cursor = step
        elif glyph.tag.endswith("circle"):
            dotted = True
        elif glyph.tag.endswith("rect") or glyph.get("href") in RESTS:
            if glyph.tag.endswith("rect"):
                length = 16 if float(glyph.get("y")) == middle-5 else 32
            elif "scale(0.04 " in glyph.get("transform"):
                # The 32nd rest is a 16th rest with an extra small flag.
                extra_flag = True
                continue
            else:
                length = RESTS[glyph.get("href")]
            if extra_flag:
                length = 1
            if dotted:
                length += length//2
            events.append((length, []))
            cursor -= length
            heads = []
            dotted = extra_flag = False
    if cursor != first:
        raise ValueError(f"Unbalanced measure at step {first}")
    return reversed(events)


def pitch(note, key, head, middle, sign):
    # Recover the displayed enharmonic spelling from the engraved staff position.
    y = float(head.get("transform").split()[1].rstrip(")")) - 5
    position = (34 if sign == "G" else 22) + round((middle-y)/5.25)
    octave, step = divmod(position, 7)
    alter = key - (octave+1)*12 - (0, 2, 4, 5, 7, 9, 11)[step]
    if abs(alter) > 1:
        raise ValueError(f"Staff position {position} disagrees with MIDI pitch {key}")
    element = add(note, "pitch")
    add(element, "step", "CDEFGAB"[step])
    if alter:
        add(element, "alter", alter)
    add(element, "octave", octave)


def write_staff(measure, staff, middle, sign, first, end):
    part = int(staff.get("data-staff"))
    for duration, heads in rhythm(staff, middle, first, end):
        for i, (key, head) in enumerate(reversed(heads) if heads else [(None, None)]):
            note = add(measure, "note")
            if i:
                add(note, "chord")
            if not heads:
                add(note, "rest")
            elif part == 3:
                drum = add(note, "unpitched")
                step, octave = DRUMS[key][1]
                add(drum, "display-step", step)
                add(drum, "display-octave", octave)
            else:
                pitch(note, key+12 if part == 2 else key, head, middle, sign)
            add(note, "duration", duration)
            if heads and part == 3:
                add(note, "instrument", id=f"P4-I{key}")
            dotted = duration in (3, 6, 12, 24)
            add(note, "type", TYPES[duration*2//3 if dotted else duration])
            if dotted:
                add(note, "dot")
            if part == 3 and key in (42, 49, 51):
                add(note, "notehead", "x")


def export(folder):
    midi, = folder.glob("*.mid")
    score = json.loads((folder / "notes.json").read_text())
    root = ET.Element("score-partwise", version="4.0")
    add(root, "movement-title", midi.stem)
    add(add(root, "identification"), "creator", "Bill Evans", type="performer")
    part_list(root)
    sections = {start: label for label, start, _, _ in score["form"]}
    previous = [None]*4
    bars = iter(enumerate(score["bars"]))
    for line in (folder / "systems.html").read_text().splitlines()[1:]:
        svg = ET.fromstring(line)
        headers = svg.findall("{*}g[@data-top]")
        for row in svg.findall('{*}g[@class="measure"]'):
            index, (first, end, *_) = next(bars)
            for part, header, staff in zip(root.findall("part"), headers, row.findall("{*}g[@data-staff]"), strict=True):
                number = int(staff.get("data-staff"))
                measure = add(part, "measure", number=str(index+1))
                sign, line_no = ("percussion", None) if number == 3 else CLEFS[header.find("{*}use").get("href")]
                if sign != previous[number]:
                    attrs = add(measure, "attributes")
                    if index == 0:
                        add(attrs, "divisions", 8)
                        time = add(attrs, "time")
                        add(time, "beats", (end-first)//8)
                        add(time, "beat-type", 4)
                    clef = add(attrs, "clef")
                    add(clef, "sign", sign)
                    if line_no:
                        add(clef, "line", line_no)
                    if index == 0 and number == 2:
                        transpose = add(attrs, "transpose")
                        add(transpose, "chromatic", 0)
                        add(transpose, "octave-change", -1)
                    previous[number] = sign
                if number == 0:
                    if index in sections:
                        marker = add(measure, "direction", placement="above")
                        add(add(marker, "direction-type"), "rehearsal", sections[index])
                    add(measure, "sound", tempo=str(score["tempo"][index]))
                    for step, text in score["chords"]:
                        if first <= step < end:
                            chord = add(measure, "direction", placement="above")
                            add(add(chord, "direction-type"), "words", text)
                            add(chord, "offset", step-first)
                write_staff(measure, staff, float(header.get("data-top"))+21, sign, first, end)
                if index == len(score["bars"])-1:
                    add(add(measure, "barline", location="right"), "bar-style", "light-heavy")
    if next(bars, None) is not None:
        raise ValueError(f"Missing bars in {folder}")
    output = midi.with_suffix(".musicxml")
    ET.ElementTree(root).write(output, encoding="utf-8", xml_declaration=True)
    print(f"Wrote {output} ({len(score['bars'])} bars)")


if __name__ == "__main__":
    for track in range(1, 11):
        export(Path("evans", f"{track:02}"))
