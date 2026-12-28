.PHONY: run pages test run-local test-local recover beams pedal evans-scores
PYTHON = UV_CACHE_DIR=/tmp/solar-uv uv run --offline --no-project --python /usr/bin/python3 python -B

run: pages
	$(PYTHON) -m http.server 8734 --bind 127.0.0.1 --directory _site

pages:
	$(PYTHON) -m src.pages

test:
	$(PYTHON) -m unittest discover -s tests -p test_pages.py

run-local:
	UV_CACHE_DIR=/tmp/solar-uv uv run --offline --no-project --python /usr/bin/python3 src/server.py

test-local:
	UV_CACHE_DIR=/tmp/solar-uv uv run --offline --no-project --python /usr/bin/python3 python -B -m unittest discover -s tests

beams:
	UV_CACHE_DIR=/tmp/solar-uv uv run --offline --no-project --python /usr/bin/python3 python -B -m src.score_stems

recover:
	UV_CACHE_DIR=/tmp/solar-uv uv run --offline --no-project --python /usr/bin/python3 python -B -m src.toccatina

pedal:
	UV_CACHE_DIR=/tmp/solar-uv uv run --offline --no-project --python /usr/bin/python3 python -B -m src.track_pedal

evans-scores:
	$(PYTHON) -m src.evans_xml
	node src/print_scores.cjs --evans
