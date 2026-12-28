"""Build the MIDI player from an explicit list of publishable assets."""

from pathlib import Path
import re
import shutil

SCORE_EXPORTS = ("solar", "lingus", "summertime", "kapustin", "caribe")
SONGS = (*SCORE_EXPORTS, *(f"evans/{n:02}" for n in range(1, 11)))
ASSETS = """
practice.css practice.js playback.js voices.js score-pedal.js staves.js
kapustin/piano.js kapustin/player.css summertime/player.css
lingus/guitar.js lingus/mixer.css lingus/mixer.js lingus/player.css lingus/player.js lingus/synth.js
piano/fingering.js piano/hand.js piano/kinematics.js piano/scene.js piano/synth.js piano/view.css piano/view.js
piano/vendor/three.core.js piano/vendor/three.module.js piano/vendor/LICENSE
CREDITS.md instruments/FluidR3-LICENSE.txt
""".split()


def samples():
    for root in ("C1", "C2", "C3", "C4", "A3", "C5", "A5", "C6", "C7"):
        for layer in (4, 8, 12):
            if (root == "C7" and layer == 4) or (root.startswith("A") and layer == 8):
                continue
            yield f"kapustin/samples/{root}v{layer}.flac"
    for voice, keys in {
        "instruments/bass": range(28, 61, 4),
        "instruments/fretless": range(28, 61, 4),
        "instruments/drum": (36, 37, 38, 41, 42, 46, 47, 49, 50, 51, 56),
        "instruments/tight": (36, 38, 41, 47, 50),
        "instruments/jazz": (40, 45, 48, 53, 57, 59, 62, 64, 67, 69, 71, 74, 76),
        "instruments/muted": (52, 57, 62),
        "instruments/finger": (28, 29, 33, 36),
        "lingus/samples/ep": range(44, 89, 4),
        "lingus/samples/sax": range(56, 85, 4),
        "lingus/samples/trumpet": range(56, 85, 4),
        "lingus/samples/trumpetMuted": range(56, 81, 4),
    }.items():
        for key in keys:
            yield f"{voice}{key}.flac"


def public_page(page):
    root = "../" * len(page.parent.parts) or "./"
    html = page.read_text(encoding="utf-8")
    # Keep the score notes, removing controls and descriptions for local media.
    html = re.sub(r'^<a (?![^>]*href="[^"]+\.(?:mid|pdf|musicxml)" download).*\n|^<button .*data-recording=.*\n',
                  '', html, flags=re.M)
    html = re.sub(r'^    <p>.*(?:Original|samples|FluidR3|\.mp3|drum feature).*\n', '', html, flags=re.M)
    html = html.replace("MIDI + original", "MIDI").replace("Recording　", "MIDI　")
    html = html.replace("Position in recording", "Position in score")
    html = html.replace("  </details>", """    <p>Live MIDI playback uses Frank Wen’s FluidR3 GM (MIT) and the bitKlavier Grand (CC BY 4.0).
    Andrés Villalta recorded the piano, played by Matt Wang and produced by Dan Trueman.
    <a href="/CREDITS.md">Instrument credits</a> · <a href="/instruments/FluidR3-LICENSE.txt">FluidR3 license</a></p>
  </details>""")
    return html.replace('href="/', f'href="{root}').replace('src="/', f'src="{root}')


def build(output):
    if output.exists():
        shutil.rmtree(output)
    for name in [*ASSETS, *samples()]:
        target = output / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(name, target)
    for song in SONGS:
        folder = Path(song)
        page = Path("index.html") if song == "solar" else folder / "index.html"
        (output / folder).mkdir(parents=True, exist_ok=True)
        (output / page).write_text(public_page(page), encoding="utf-8")
        midi, = folder.glob("*.mid")
        downloads = [midi]
        if song in SCORE_EXPORTS:
            downloads.extend([midi.with_suffix(".pdf"), midi.with_suffix(".musicxml")])
        for source in (*downloads, folder / "notes.json", folder / "systems.html"):
            shutil.copyfile(source, output / source)
        print(f"Built {page} with {', '.join(path.name for path in downloads)}")


if __name__ == "__main__":
    build(Path("_site"))
