import threading
import unittest
from urllib.error import HTTPError
from pathlib import Path
from http.server import ThreadingHTTPServer
from urllib.request import urlopen

from serve import DATA_ROUTE, SCRAPED_ARCHIVE, HydroHubHandler


class PrototypeSmokeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), HydroHubHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def fetch(self, path, expected_status=200):
        try:
            with urlopen(self.base_url + path, timeout=5) as response:
                self.assertEqual(response.status, expected_status)
                return response.read()
        except HTTPError as error:
            self.assertEqual(error.code, expected_status)
            return error.read()

    def test_application_assets_are_served(self):
        expected_markers = {
            "/": b"AIHydroHUB",
            "/app.js": b"DEVIN_DATA_URL",
            "/styles.css": b".app-shell",
        }
        for path, marker in expected_markers.items():
            with self.subTest(path=path):
                self.assertIn(marker, self.fetch(path))

    def test_csv_data_routes_follow_local_data_presence(self):
        root = Path(__file__).resolve().parents[1]
        expected_headers = {
            "/data/devin_2025_wide.csv": b"time_utc,Q,h",
            "/data/devin_long_history.csv": (
                b"period_month,Q_m3s,h_cm,q_coverage_pct,h_coverage_pct,"
            ),
        }
        for path, header in expected_headers.items():
            with self.subTest(path=path):
                local_file = root / path.lstrip("/")
                route_is_available = (
                    local_file.is_file()
                    or (path == DATA_ROUTE and SCRAPED_ARCHIVE.is_file())
                )
                if route_is_available:
                    self.assertTrue(self.fetch(path).startswith(header))
                else:
                    self.assertTrue(self.fetch(path, expected_status=404))

    def test_english_locale_and_document_language(self):
        root = Path(__file__).resolve().parents[1]
        index = (root / "index.html").read_text(encoding="utf-8")
        app = (root / "app.js").read_text(encoding="utf-8")
        readme = (root / "README.md").read_text(encoding="utf-8")
        self.assertIn('<html lang="en"', index)
        self.assertIn('new Intl.NumberFormat("en-US"', app)
        self.assertNotIn('sk-SK', app)
        self.assertNotIn('toLocaleLowerCase("sk")', app)
        for slovak_marker in (
            "Zariadenia",
            "Riadiace centrum",
            "Spustiť demo kontroly",
            "Zaznamenať schválenie",
            "Pre zadaný filter",
        ):
            self.assertNotIn(slovak_marker, index + app)
        self.assertNotIn("## Spustenie", readme)
        self.assertIn("data/", (root / ".gitignore").read_text(encoding="utf-8"))
        self.assertIn("*.csv", (root / ".gitignore").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
