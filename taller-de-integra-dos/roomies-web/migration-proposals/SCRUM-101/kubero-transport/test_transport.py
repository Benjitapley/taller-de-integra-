"""Local tests with a real synthetic GPG payload and a simulated HTTPS server."""

import hashlib
import io
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from transport import download, main, NoRedirect


class RuntimeUserTests(unittest.TestCase):
    def test_refuse_root_user_or_group_before_parsing(self):
        for uid, gid in ((0, 10001), (10001, 0), (0, 0)):
            with self.subTest(uid=uid, gid=gid), \
                    patch("os.geteuid", return_value=uid, create=True), \
                    patch("os.getegid", return_value=gid, create=True), \
                    patch("argparse.ArgumentParser") as parser:
                with self.assertRaisesRegex(SystemExit, "UID y GID"):
                    main()
                parser.assert_not_called()


class Response(io.BytesIO):
    status = 200


class TransportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        gpg = os.environ.get("SCRUM101_TEST_GPG") or shutil.which("gpg")
        if not gpg:
            raise unittest.SkipTest("GPG no disponible")
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run(
                [gpg, "--no-options", "--homedir", directory, "--batch", "--pinentry-mode",
                 "loopback", "--passphrase", "fictitious-test-only", "--symmetric"],
                input=b"SCRUM-101 synthetic encrypted artifact", capture_output=True, check=True,
            )
            cls.packet = result.stdout
        cls.digest = hashlib.sha256(cls.packet).hexdigest()

    def test_accept_and_do_not_overwrite(self):
        with tempfile.TemporaryDirectory() as folder, patch("urllib.request.build_opener") as opener:
            directory = Path(folder)
            opener.return_value.open.return_value = Response(self.packet)
            self.assertEqual(download("https://vault.test/object?synthetic=1",
                                      "vault.test", self.digest, directory), len(self.packet))
            self.assertEqual((directory / "historical.gpg").read_bytes(), self.packet)
            with self.assertRaises(FileExistsError):
                download("https://vault.test/object", "vault.test", self.digest, directory)

    def test_reject_truncation_and_unsafe_url(self):
        with tempfile.TemporaryDirectory() as folder, patch("urllib.request.build_opener") as opener:
            directory = Path(folder)
            for url in ("http://vault.test/object", "https://other.test/object",
                        "https://user@vault.test/object", "https://vault.test:8443/object"):
                with self.assertRaises(ValueError):
                    download(url, "vault.test", self.digest, directory)
            opener.assert_not_called()
            opener.return_value.open.return_value = Response(self.packet[:-1])
            with self.assertRaises(ValueError):
                download("https://vault.test/object", "vault.test", self.digest, directory)
            self.assertEqual(list(directory.iterdir()), [])

    def test_redirect_handler_never_follows_location(self):
        self.assertIsNone(NoRedirect().redirect_request(None, None, 302, None, None,
                                                        "https://vault.test/redirect"))


if __name__ == "__main__":
    unittest.main()
