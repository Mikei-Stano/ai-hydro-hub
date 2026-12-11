from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


PROTOTYPE_ROOT = Path(__file__).resolve().parent
SCRAPED_ARCHIVE = PROTOTYPE_ROOT.parent / "scrape" / "devin_2025_wide.csv"
DATA_ROUTE = "/data/devin_2025_wide.csv"
PORT = 8765


class HydroHubHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PROTOTYPE_ROOT), **kwargs)

    def translate_path(self, path):
        if urlsplit(path).path == DATA_ROUTE and SCRAPED_ARCHIVE.is_file():
            return str(SCRAPED_ARCHIVE)
        return super().translate_path(path)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), HydroHubHandler)
    print(f"AIHydroHUB prototype: http://127.0.0.1:{PORT}/")
    server.serve_forever()
