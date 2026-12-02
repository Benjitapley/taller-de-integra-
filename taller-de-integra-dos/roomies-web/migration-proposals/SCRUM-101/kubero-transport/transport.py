"""Operator-invoked HTTPS pull for an approved encrypted artifact."""

import argparse
import getpass
import hashlib
import os
from pathlib import Path
import re
import signal
import ssl
import tempfile
import time
import urllib.parse
import urllib.request
import warnings


LIMIT = 16 * 1024 * 1024


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def download(url, host, expected, directory, *, context=None):
    parsed = urllib.parse.urlsplit(url)
    if (parsed.scheme != "https" or parsed.hostname != host or parsed.port not in (None, 443)
            or parsed.username is not None or parsed.password is not None or parsed.fragment
            or any(ord(char) <= 32 or ord(char) == 127 for char in url)
            or not re.fullmatch(r"[a-z0-9.-]+", host)
            or not re.fullmatch(r"[a-f0-9]{64}", expected)):
        raise ValueError("URL, host o huella no aprobados")
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({}), NoRedirect(),
        urllib.request.HTTPSHandler(context=context or ssl.create_default_context()),
    )
    destination = directory / "historical.gpg"
    if destination.exists():
        raise FileExistsError("Ya existe un paquete")
    with tempfile.NamedTemporaryFile(dir=directory, prefix=".download-", delete=False) as file:
        temporary = Path(file.name)
        try:
            check = hashlib.sha256()
            received = 0
            request = urllib.request.Request(url, headers={"Accept-Encoding": "identity"})
            with opener.open(request, timeout=15) as response:
                if response.status != 200:
                    raise ValueError("Respuesta inesperada")
                deadline = time.monotonic() + 60
                while chunk := response.read1(65536):
                    if time.monotonic() > deadline:
                        raise TimeoutError("Descarga excedió el plazo")
                    received += len(chunk)
                    if received > LIMIT:
                        raise ValueError("Paquete demasiado grande")
                    check.update(chunk)
                    file.write(chunk)
            if received == 0 or check.hexdigest() != expected:
                raise ValueError("Contenido distinto del paquete aprobado")
            file.flush()
            file.close()
            os.link(temporary, destination)
        finally:
            file.close()
            temporary.unlink()
    return received


def main():
    if os.geteuid() == 0 or os.getegid() == 0:
        raise SystemExit("Inicio rechazado: el cliente requiere UID y GID no privilegiados.")
    parser = argparse.ArgumentParser(description=__doc__)
    phases = parser.add_subparsers(dest="phase", required=True)
    phases.add_parser("idle")
    pull = phases.add_parser("pull")
    pull.add_argument("--host", required=True)
    pull.add_argument("--sha256", required=True)
    pull.add_argument("--directory", type=Path, required=True)
    args = parser.parse_args()
    if args.phase == "idle":
        signal.signal(signal.SIGTERM, stop)
        while True:
            signal.pause()
    try:
        if not os.isatty(0):
            raise ValueError("Se requiere terminal interactiva")
        directory = args.directory.resolve(strict=True)
        metadata = directory.stat()
        if (not directory.is_relative_to(Path("/dev/shm")) or metadata.st_mode & 0o077
                or metadata.st_uid != os.getuid()):
            raise ValueError("Usar directorio privado en /dev/shm")
        with warnings.catch_warnings():
            warnings.simplefilter("error", getpass.GetPassWarning)
            url = getpass.getpass("URL HTTPS temporal (oculta): ")
        length = download(url, args.host, args.sha256, directory)
    except Exception as exc:
        # urllib exceptions can contain the signed URL.
        parser.exit(1, f"Descarga rechazada ({type(exc).__name__}).\n")
    print(f"Paquete cifrado aceptado: {length} bytes; SHA-256 {args.sha256}")


def stop(*_):
    raise SystemExit(0)


if __name__ == "__main__":
    main()
