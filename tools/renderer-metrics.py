"""Profile one disposable Chromium process over inherited pipes, never a TCP port."""
from collections import Counter
import json
import os
import re
import select
import sys
import time

start = time.monotonic()
seq = 0
buf = bytearray()
session = None
events = {}
metrics = {"TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration",
           "TaskOtherDuration", "ThreadTime", "JSHeapUsedSize", "Nodes", "Documents",
           "LayoutCount", "RecalcStyleCount", "V8CompileDuration"}

def elapsed():
    return round((time.monotonic() - start) * 1000)

# Optional stream accounting. Only numeric totals and a small set of
# status names leave the pipe reader. Discard URLs and headers immediately.
streams = {}
media = Counter()
trace = sys.argv[2:] == ["--media"]
video = re.compile(r"https://(?:[a-zA-Z0-9-]+[.])*googlevideo[.]com/videoplayback(?:[?/]|$)")

def observe(data):
    method = data.get("method")
    if method in ("Page.loadEventFired", "Page.domContentEventFired", "Inspector.targetCrashed"):
        events.setdefault(method.split(".")[1], elapsed())
    if not trace:
        return
    params = data.get("params", {})
    key = params.get("requestId")
    if method == "Network.requestWillBeSent":
        streams.pop(key, None)
        if video.match(params["request"]["url"]):
            streams[key] = {"size": 0}
            media["requests"] += 1
            media["lastRequestMs"] = elapsed()
    elif method == "Media.playerErrorsRaised":
        media["playerErrors"] += len(params["errors"])
    elif key in streams:
        if method == "Network.responseReceived":
            status = int(params["response"]["status"])
            streams[key]["status"] = status
            media[f"http{status}"] += 1
        elif method == "Network.dataReceived":
            streams[key]["size"] += params["dataLength"]
            media["bytes"] += params["dataLength"]
        elif method == "Network.loadingFinished":
            media["finished"] += 1
            stream = streams.pop(key)
            if stream.get("status") == 200 and stream["size"] <= 256:
                media["small200"] += 1
        elif method == "Network.loadingFailed":
            reason = params.get("errorText")
            if reason not in ("net::ERR_ABORTED", "net::ERR_TIMED_OUT", "net::ERR_CONNECTION_RESET",
                              "net::ERR_CONNECTION_CLOSED", "net::ERR_NAME_NOT_RESOLVED",
                              "net::ERR_NETWORK_CHANGED", "net::ERR_FAILED", "net::ERR_QUIC_PROTOCOL_ERROR"):
                reason = "otherFailure"
            media[reason] += 1
            del streams[key]

def receive(deadline):
    while 0 not in buf:
        remaining = deadline - time.monotonic()
        if remaining <= 0 or not select.select([read_reply], [], [], remaining)[0]:
            return None
        chunk = os.read(read_reply, 65536)
        if not chunk:
            raise EOFError("pipe closed")
        buf.extend(chunk)
    end = buf.index(0)
    data = json.loads(buf[:end])
    del buf[:end+1]
    return data

def call(method, **params):
    global seq
    seq += 1
    msg = dict(id=seq, method=method, params=params)
    if session:
        msg["sessionId"] = session
    os.write(write_cmd, json.dumps(msg).encode() + b"\0")
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        data = receive(deadline)
        if data is None:
            break
        if data.get("id") == seq:
            if "error" in data:
                raise RuntimeError(method, data["error"]["code"])
            return data["result"]
        observe(data)
    raise TimeoutError(method)

def record(data):
    with open("/tmp/watch-metrics.tmp", "w") as f:
        json.dump(data, f, separators=(",", ":"))
    os.replace("/tmp/watch-metrics.tmp", "/tmp/watch-metrics")

if __name__ == "__main__":
    url = sys.argv[1]
    if not (re.fullmatch(r"https://www\.youtube\.com/watch\?v=[\w-]{11}", url) or url == "file:///tmp/test.html"):
        raise ValueError("Unexpected workload")
    read_cmd, write_cmd = os.pipe()
    read_reply, write_reply = os.pipe()
    pid = os.fork()
    if pid == 0:
        os.dup2(read_cmd, 3, inheritable=True)
        os.dup2(write_reply, 4, inheritable=True)
        os.set_inheritable(3, True)
        os.set_inheritable(4, True)
        os.closerange(5, 256)
        args = ["chromium", "--user-data-dir=/tmp/watch-profile", "--remote-debugging-pipe"]
        if url.startswith("file:"):
            args += ["--headless=new"]
        os.execvp("chromium", args + ["about:blank" if url.startswith("file:") else url])
    os.close(read_cmd)
    os.close(write_reply)
    try:
        while elapsed() < 90000:
            pages = [p for p in call("Target.getTargets")["targetInfos"] if p["type"] == "page"]
            if len(pages) == 1:
                break
            time.sleep(0.5)
        if len(pages) != 1:
            raise RuntimeError("Expected one page")
        session = call("Target.attachToTarget", targetId=pages[0]["targetId"], flatten=True)["sessionId"]
        call("Performance.enable")
        call("Page.enable")
        call("Inspector.enable")
        if trace:
            call("Network.enable", maxTotalBufferSize=1, maxResourceBufferSize=1, maxPostDataSize=0)
            call("Media.enable")
            events["media"] = media
        events["attached"] = elapsed()
        # A local fixture can finish layout before the pipe has attached.
        if url.startswith("file:"):
            call("Page.navigate", url=url)
        while True:
            values = call("Performance.getMetrics")["metrics"]
            record(dict(ms=elapsed(), **events, **{m["name"]:round(m["value"],4)
                   for m in values if m["name"] in metrics}))
            # Drain events between polls so the pipe cannot stall resource delivery.
            deadline = time.monotonic() + (3 if elapsed() < 180000 else 15)
            while time.monotonic() < deadline:
                data = receive(deadline)
                if data is None:
                    break
                observe(data)
    except Exception as exc:
        record(dict(ms=elapsed(), **events, error=type(exc).__name__))
        raise SystemExit(1) from None
