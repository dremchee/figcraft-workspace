"""Test harness only. A local helper simulates a paired device for each profile."""

import asyncio as aio
import os
import secrets
import ssl
import time
from pathlib import Path
from urllib.parse import unquote

from figcraft_profile import desktop, host, wait


def files(c):
    c("collab.files", refresh=True)
    time.sleep(0.6)
    return wait(c, "collab.files", lambda r: r.get("team") is not None)


if __name__ != "__main__" or not __debug__ or not Path("team.port").is_file():
    raise SystemExit("Run using run.sh with Python assertions enabled")
os.environ["FIGCRAFT_CA_FILE"] = str(Path("ca.pem").resolve())
ssl_in = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ssl_in.load_cert_chain("local.pem", "local.key")
ssl_out = ssl.create_default_context(cafile="ca.pem")
allowed = set()
devices = {k: secrets.token_urlsafe(32) for k in ("A", "B")}
active = {k: set() for k in devices}
denied = []


async def pipe(r, w):
    while data := await r.read(65536):
        w.write(data)
        await w.drain()


async def handle(r, w, local=None):
    dest = None
    tasks = []
    device = None
    try:
        req = await aio.wait_for(r.readuntil(b"\r\n\r\n"), 5)
        first, *rest = req.decode("ascii").split("\r\n")
        heads = [h for h in rest if h and not h.lower().startswith("authorization:")]
        if local:
            # Test only. The loopback port does not authenticate local processes.
            if first != "GET /ws/ HTTP/1.1" or any(
                h.lower().startswith("origin:") for h in heads
            ):
                return
            heads.append("Authorization: Bearer " + devices[local])
            src, dest = await aio.open_connection(host, gport, ssl=ssl_out)
        else:
            device = next(
                (k for k, v in devices.items() if "Authorization: Bearer " + v in rest),
                None,
            )
            if device not in allowed or first != "GET /ws/ HTTP/1.1":
                denied.append(device)
                w.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n")
                await w.drain()
                return
            active[device].add(w)
            src, dest = await aio.open_connection(
                host, int(Path("team.port").read_text())
            )
        dest.write(("\r\n".join([first, *heads, "", ""])).encode())
        await dest.drain()
        tasks = [aio.create_task(pipe(r, dest)), aio.create_task(pipe(src, w))]
        await aio.wait(tasks, return_when=aio.FIRST_COMPLETED)
    except (OSError, aio.IncompleteReadError, TimeoutError):
        pass
    finally:
        if device:
            active[device].discard(w)
        for t in tasks:
            t.cancel()
        await aio.gather(*tasks, return_exceptions=True)
        if dest:
            dest.close()
        w.close()


def revoke(d):
    allowed.discard(d)
    for w in list(active[d]):
        w.close()


def run():
    def url(p, protocol="ws"):
        return f"{protocol}://127.0.0.1:{p}/ws/"

    with desktop("sender" + str(gport)) as a, desktop("second" + str(gport)) as b:
        for suffix in ["?device=test", "#device"]:
            try:
                a("pref.publishServer", url=url(gport, "wss") + suffix)
            except RuntimeError as err:
                assert "pref.publishServer" in str(err)
            else:
                raise AssertionError("Query or fragment accepted")
        print("Query and fragment refused")
        a("pref.publishServer", url=url(gport, "wss"))
        assert files(a)["team"]["state"] == "offline" and None in denied
        print("Desktop WSS without device session: denied")
        direct = url(int(Path("team.port").read_text()))
        a("pref.publishServer", url=direct + "member/a/")
        b("pref.publishServer", url=direct + "member/b/")
        a("file.new")
        a("collab.share", name="Path test")
        test = wait(a)
        assert test["status"] == "live"
        assert "/member/a/" in unquote(test["share"]["viewLink"])
        team = files(b)["team"]
        assert any(
            row["file"] == test["published"]["file"] and row["access"] == "edit"
            for row in team["files"]
        )
        print("Path copied into view link; different path still sees same team file")
        a("collab.leave")
        a("pref.publishServer", url=url(aport))
        b("pref.publishServer", url=url(bport))
        assert files(b)["team"]["state"] == "offline" and "B" in denied
        print("B before grant: denied")
        a("file.new")
        a("collab.share", name="Synthetic device project")
        pub = wait(a)
        assert pub["status"] == "live", pub["reason"]
        fid = pub["published"]["file"]
        print("A publishes through local helper + WSS: live")
        loop.call_soon_threadsafe(allowed.add, "B")
        time.sleep(0.2)
        items = files(b)["team"]["files"]
        item = next(i for i in items if i["file"] == fid)
        b("collab.join", link=item["link"])
        time.sleep(0.6)
        assert wait(b)["status"] == "live" and active["B"]
        print("B after grant: listed and joined, same document")
        denied.clear()
        loop.call_soon_threadsafe(revoke, "B")
        for _ in range(60):
            if "B" in denied:
                break
            time.sleep(0.1)
        assert (
            "B" in denied and not active["B"] and a("collab.peers")["status"] == "live"
        )
        print(
            "B after revoke: connection closed, automatic reconnect denied, A still live"
        )


async def main():
    global loop, gport, aport, bport
    loop = aio.get_running_loop()
    allowed.add("A")
    async with (
        await aio.start_server(handle, host, 0, ssl=ssl_in) as gate,
        await aio.start_server(lambda r, w: handle(r, w, "A"), host, 0) as aa,
        await aio.start_server(lambda r, w: handle(r, w, "B"), host, 0) as bb,
    ):
        gport, aport, bport = [s.sockets[0].getsockname()[1] for s in (gate, aa, bb)]
        await aio.to_thread(run)


aio.run(main())
