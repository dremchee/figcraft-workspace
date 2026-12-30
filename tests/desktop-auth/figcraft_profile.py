"""Isolated macOS profile for FigCraft integration tests."""

import contextlib
import json
import os
import secrets
import socket
import subprocess
import time
from pathlib import Path

host = "127.0.0.1"


def port():
    with socket.socket() as s:
        s.bind((host, 0))
        return s.getsockname()[1]


@contextlib.contextmanager
def desktop(profile):
    p = port()
    d = Path(profile).resolve()
    d.mkdir(mode=0o700)
    key = secrets.token_urlsafe(36)
    env = dict(
        os.environ,
        FIGCRAFT_CONFIG_DIR=str(d),
        FIGCRAFT_CONTROL_DIR=str(d),
        FIGCRAFT_CONTROL_TOKEN=key,
    )
    exe = "/Applications/FigCraft.app/Contents/MacOS/FigCraft"
    proc = subprocess.Popen(
        [exe, "--fresh", "--control", str(p)],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    def method(name, args=None):
        with socket.create_connection((host, p), timeout=10) as s:
            s.sendall(
                (
                    json.dumps(
                        {"id": 1, "token": key, "method": name, "params": args or {}}
                    )
                    + "\n"
                ).encode()
            )
            r = json.loads(s.makefile("rb").readline())
        if not r["ok"]:
            raise RuntimeError(r["error"])
        return r.get("result")

    def execute(command, **params):
        return method("engine.execute", {"command": command, "params": params})

    try:
        for _ in range(120):
            if proc.poll() is not None:
                raise RuntimeError("Exited " + str(proc.returncode))
            try:
                execute("collab.peers")
                break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError("No control")
        yield execute
    finally:
        if proc.poll() is None:
            with contextlib.suppress(OSError, RuntimeError, ValueError):
                method("app.quit")
            try:
                proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                proc.terminate()
                proc.wait(timeout=4)


def wait(
    c, command="collab.peers", predicate=lambda r: r.get("status") in ("live", "failed")
):
    for _ in range(80):
        r = c(command)
        if predicate(r):
            return r
        time.sleep(0.1)
    return r


if __name__ == "__main__":
    import sys
    import tempfile

    with tempfile.TemporaryDirectory() as root, desktop(Path(root) / "test") as call:
        for line in sys.stdin:
            command, params = json.loads(line)
            try:
                reply = call(command, **params)
                print(json.dumps({"result": reply}), flush=True)
            except RuntimeError:
                print(json.dumps({"error": "Desktop rejected " + command}), flush=True)
