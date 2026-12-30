#!/usr/bin/env python3
"""Upload a local file to Rin Index in 64 MiB chunks; rerun to resume."""
import argparse
import json
import mimetypes
import os
from pathlib import Path
import sys
import tempfile
import time
from urllib.parse import urlsplit

import requests

CHUNK = 64 * 1024 * 1024
ALIGN = 256 * 1024
RETRIES = 6


def transient(response):
    return response.status_code in (408, 429) or response.status_code >= 500


def result(response, total):
    if response.status_code not in (200, 201, 308):
        raise RuntimeError(f"HTTP {response.status_code}; upload state retained")
    data = response.json()
    offset = data.get("committed")
    done = data.get("done")
    if (type(offset) is not int or not 0 <= offset <= total
            or type(done) is not bool
            or done != (response.status_code in (200, 201))
            or (done and offset != total)
            or (not done and (offset % ALIGN or (total > 0 and offset == total)))):
        raise RuntimeError("Unexpected or unaligned Drive status; upload state retained")
    return data


def save_state(path, data):
    # The opaque session token is sensitive too. Write it atomically and privately.
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as tmp:
        temp = Path(tmp.name)
        json.dump(data, tmp)
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="HTTPS Rin Index origin")
    parser.add_argument("file", type=Path)
    parser.add_argument("--path", default="/", help="Existing destination folder")
    parser.add_argument("--drive", type=int, default=0)
    parser.add_argument("--state", type=Path, help="Private resume state file")
    args = parser.parse_args()
    url = args.url.rstrip("/")
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.path or parsed.query or parsed.fragment:
        parser.error("Use an HTTPS origin with no path or credentials")
    if args.drive < 0:
        parser.error("Drive index must be nonnegative")
    token = os.environ.get("API_TOKEN")
    if not token:
        parser.error("Set API_TOKEN in your environment (not in source code)")
    file = args.file.resolve(strict=True)
    stat = file.stat()
    total = stat.st_size
    state = args.state or file.with_name(file.name + ".rin-upload.json")
    if state.resolve() == file:
        parser.error("Resume state must not be the source file")
    identity = dict(url=url, file=str(file), size=total, mtime_ns=stat.st_mtime_ns,
                    path=args.path, drive=args.drive)
    base = url + "/api/uploads/"
    # Deliberately never follow redirects (308 is progress, not a redirect).
    with requests.Session() as client:
        client.headers["Authorization"] = "Bearer " + token

        def request(method, endpoint, **kwargs):
            return client.request(method, base + endpoint, params={"drive": args.drive},
                                  timeout=(20, 600), allow_redirects=False, **kwargs)

        if state.exists():
            saved = json.loads(state.read_text())
            if saved.get("identity") != identity:
                raise RuntimeError("Resume state belongs to a different file or destination")
            upload_token = saved["token"]
        else:
            response = request("POST", "session", json={
                "name": file.name, "size": total, "path": args.path,
                "type": mimetypes.guess_type(file.name)[0] or "application/octet-stream",
            })
            if response.status_code != 200:
                raise RuntimeError(f"Session creation failed: HTTP {response.status_code}")
            session = response.json()
            if session["total"] != total or session["maxChunk"] < CHUNK:
                raise RuntimeError("Unexpected session limits")
            upload_token = session["token"]
            save_state(state, {"identity": identity, "token": upload_token})

        client.headers["X-Upload-Token"] = upload_token

        def status():
            for attempt in range(RETRIES):
                try:
                    response = request("GET", "status")
                    if not transient(response):
                        return result(response, total)
                except (requests.RequestException, requests.exceptions.JSONDecodeError):
                    pass
                time.sleep(min(2 ** attempt, 30))
            raise RuntimeError("Status retry limit reached; rerun to resume")

        progress = status()
        stalled = 0
        with file.open("rb") as source:
            while not progress["done"]:
                offset = progress["committed"]
                current = file.stat()
                if current.st_size != total or current.st_mtime_ns != stat.st_mtime_ns:
                    raise RuntimeError("Source file changed during upload")
                source.seek(offset)
                data = source.read(min(CHUNK, total - offset))
                if len(data) != min(CHUNK, total - offset):
                    raise RuntimeError("Source file changed during upload")
                range_value = f"bytes {offset}-{offset + len(data) - 1}/{total}" if total else "bytes */0"
                try:
                    response = request("PUT", "chunk", data=data, headers={
                        "Content-Type": "application/octet-stream",
                        "Content-Length": str(len(data)), "Content-Range": range_value,
                    })
                    progress = status() if transient(response) else result(response, total)
                except (requests.RequestException, requests.exceptions.JSONDecodeError):
                    # A lost response does not tell us whether Drive committed the bytes.
                    progress = status()
                if not progress["done"] and progress["committed"] <= offset:
                    stalled += 1
                    if stalled >= RETRIES:
                        raise RuntimeError("No upload progress; rerun to resume")
                    time.sleep(min(2 ** stalled, 30))
                else:
                    stalled = 0
                print(f"{progress['committed']}/{total} bytes", file=sys.stderr)
        state.unlink()
        print(json.dumps(progress, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, ValueError, KeyError, requests.RequestException) as error:
        # Do not print raw HTTP exception details (URLs/headers) or session tokens.
        print(str(error) if isinstance(error, RuntimeError) else
              f"{type(error).__name__}; check file/network and rerun with the same state.",
              file=sys.stderr)
        sys.exit(1)
