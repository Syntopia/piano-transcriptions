# Piano transcriptions

[Open the player](https://syntopia.github.io/piano-transcriptions/)

Practice 15 MIDI transcriptions with a scrolling score, a 2D or 3D keyboard,
adjustable speed, looping, and individual instrument controls. Choose a piece
from the title menu. Click a note while paused to preview it, or use **MIDI**
to download the performance.

The collection includes Solar, Lingus, Summertime, Toccatina, Caribe, and ten
Bill Evans trio tracks. The scores, timing and fingerings are estimates.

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
The build includes the score displays, performance data, and MIDI downloads.
It excludes uploads, original recordings, performance-derived audio samples,
comparison clips, earlier studies, PDF and MusicXML exports.

The private comparison server (`make run-local`) and full development tests
(`make test-local`) require the original workspace assets. These files are
excluded from Git. The development tests also use NumPy and FFmpeg.
