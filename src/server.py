import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from itertools import count
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import unquote


UPLOADS = Path("uploads")
LOCAL_HOST = r"(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?"
FORMATS = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus", ".aif", ".aiff", ".webm", ".wma", ".caf"}


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        # Revalidate the page and its modules together after local edits.
        if self.path.partition("?")[0].endswith(("/", ".html", ".js", ".css")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def send_head(self):
        if Path(self.translate_path(self.path)).resolve().is_relative_to(UPLOADS.resolve()):
            self.send_error(404)
            return None
        return super().send_head()

    def reply(self, status, message):
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(message.encode())

    def do_POST(self):
        if self.path != "/upload/":
            return self.send_error(404)
        # Port forwarding can rewrite Host while preserving the browser's Origin.
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin", "")
        if (
            not re.fullmatch(LOCAL_HOST, host)
            or not re.fullmatch("http://" + LOCAL_HOST, origin)
            or self.headers.get("Sec-Fetch-Site") not in (None, "same-origin")
        ):
            self.log_error("Rejected upload from origin %r to host %r", origin, host)
            return self.reply(403, "Open the upload page on the local server.")

        name = unquote(self.headers.get("X-File-Name", ""))
        path = Path(name)
        if name != path.name or "\\" in name or not name.isprintable() or path.suffix.lower() not in FORMATS:
            return self.reply(400, "Choose an audio file in a supported format.")
        size = self.headers.get("Content-Length", "")
        if not size.isdecimal() or int(size) == 0:
            return self.reply(400, "Choose a non-empty audio file.")

        self.log_message("Receiving %r (%s bytes)", name, size)
        try:
            saved = self.save(path, int(size))
        except OSError as error:
            self.log_error("Upload failed: %s", error)
            return self.reply(500, "Could not save the file. Check the server log.")
        self.log_message("Saved %r", str(saved))
        self.reply(201, str(saved))

    def save(self, path, remaining):
        with NamedTemporaryFile(dir=UPLOADS) as tmp:
            while remaining:
                chunk = self.rfile.read(min(remaining, 1024 * 1024))
                if not chunk:
                    raise ConnectionError("Upload interrupted")
                tmp.write(chunk)
                remaining -= len(chunk)
            tmp.flush()

            # Publish the complete file without overwriting a concurrent upload.
            for number in count(1):
                name = path.name if number == 1 else f"{path.stem} ({number}){path.suffix}"
                target = UPLOADS / name
                try:
                    target.hardlink_to(tmp.name)
                    return target
                except FileExistsError:
                    continue


if __name__ == "__main__":
    UPLOADS.mkdir(exist_ok=True)
    with ThreadingHTTPServer(("127.0.0.1", 8734), Handler) as server:
        print("Solar player http://127.0.0.1:8734/ · Upload audio http://127.0.0.1:8734/upload/", flush=True)
        server.serve_forever()
