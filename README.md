# Piano transcriptions

[Open the player](https://syntopia.github.io/piano-transcriptions/)

Practice 15 MIDI transcriptions with a scrolling score, a 2D or 3D keyboard,
adjustable speed, looping, and individual instrument controls. Choose a piece
from the title menu. Click a note while paused to preview it, or use **MIDI**
to download the performance.

The player opens on Bill Evans’s “Theme From M\*A\*S\*H”. The collection
includes ten Bill Evans trio tracks, Solar (Keith Jarrett), Lingus (Snarky Puppy),
Summertime (Doky Brothers), Toccatina (Nikolai Kapustin), and Caribe
(Michel Camilo Trio). The scores, timing and fingerings are estimates.

## Run locally

With Make, uv and Python 3.10+ installed, run `make run` and open
[the local player](http://127.0.0.1:8734/). Run `make test` to check the static
build. Both targets work offline. To use an installed Python without uv,
pass `PYTHON=python3` to Make.

## GitHub Pages

In [Settings → Pages](https://github.com/Syntopia/piano-transcriptions/settings/pages),
select **GitHub Actions** as the deployment source. The
[Pages workflow](.github/workflows/pages.yml) tests and publishes `_site/`
on pushes to `main`. It can also be started manually from the Actions tab.
Run `make pages` to regenerate the same directory locally.

## Media and credits

The public site plays MIDI performance data with licensed instrument sounds.
See [instrument credits](CREDITS.md) for sources, edits, and licenses.
All 15 pieces have MIDI downloads, printable PDF scores and editable MusicXML
files. For the Bill Evans tracks the MusicXML follows the written rhythms in
the player. The MIDI files retain performance timing, pedal and pitch bends.

To regenerate the Bill Evans scores, run `make evans-scores` with Node.js,
Playwright and Chrome installed. The Pages build uses the checked-in exports.

The build includes the score displays and performance data.
It excludes uploads, original recordings, performance-derived audio samples,
comparison clips and earlier studies.

The private comparison server (`make run-local`) and full development tests
(`make test-local`) require the original workspace assets. These files are
excluded from Git. The development tests also use NumPy and FFmpeg.
