"""Runs the game at http://localhost:8123 (this computer only)."""
import functools
import http.server
import os
import sys
import webbrowser

PORT = 8123


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # Always load the newest code after an edit.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass


here = os.path.dirname(os.path.abspath(__file__))
url = f"http://localhost:{PORT}"
try:
    server = http.server.ThreadingHTTPServer(
        ("127.0.0.1", PORT), functools.partial(Handler, directory=here))
except OSError:
    server = None
    print(f"Port {PORT} is busy, so the game is probably already running: {url}")

if "--no-open" not in sys.argv:
    webbrowser.open(url)
if server:
    print(f"Game running at {url}  (press Ctrl+C to stop)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
