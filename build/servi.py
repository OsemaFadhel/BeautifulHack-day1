"""Server statico per lo sviluppo: come `python -m http.server`, ma dice al browser
di non riusare i file senza chiederli (Cache-Control: no-cache). Uso:
    python build/servi.py [porta]   (predefinita 8000, serve la cartella app/)
"""
import os, sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, fmt, *args):
        pass

if __name__ == "__main__":
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app"))
    print(f"In ascolto su http://localhost:{porta}")
    ThreadingHTTPServer(("", porta), Handler).serve_forever()
