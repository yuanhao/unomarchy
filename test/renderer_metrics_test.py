"""Feed synthetic events to the same reader used in the disposable guest."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("metrics", Path(__file__).resolve().parents[1] / "tools/renderer-metrics.py")
metrics = importlib.util.module_from_spec(spec)
spec.loader.exec_module(metrics)


class MediaTests(unittest.TestCase):
    def setUp(self):
        metrics.streams.clear()
        metrics.media.clear()
        metrics.trace = True

    def send(self, method, key=1, **params):
        metrics.observe(dict(method="Network." + method, params=dict(requestId=key, **params)))

    def request(self, key=1, host="a.googlevideo.com"):
        self.send("requestWillBeSent", key, request=dict(url=f"https://{host}/videoplayback?private"))

    def test_interleaved(self):
        self.request()
        self.request(2)
        self.send("responseReceived", response=dict(status=200))
        self.send("responseReceived", 2, response=dict(status=403))
        self.send("dataReceived", dataLength=123)
        self.send("dataReceived", 2, dataLength=10)
        self.send("loadingFinished", 2)
        self.send("loadingFinished")
        self.request(3)
        self.send("responseReceived", 3, response=dict(status=200))
        self.send("dataReceived", 3, dataLength=129)
        self.send("dataReceived", 3, dataLength=128)
        self.send("loadingFinished", 3)
        self.assertEqual(metrics.media["small200"], 1)
        self.assertEqual(metrics.media["http403"], 1)
        self.assertEqual(metrics.media["bytes"], 390)
        self.assertEqual(metrics.media["finished"], 3)
        self.assertFalse(metrics.streams)

    def test_scope_and_redaction(self):
        self.request(host="googlevideo.com.example.org")
        self.request(host="othergooglevideo.com")
        self.assertFalse(metrics.media)
        self.request()
        self.request(host="example.org")
        self.send("loadingFailed", errorText="private")
        self.assertFalse(metrics.media["otherFailure"])
        self.request()
        self.send("loadingFailed", errorText="private")
        self.assertEqual(metrics.media["otherFailure"], 1)
        metrics.observe(dict(method="Media.playerErrorsRaised", params=dict(errors=[dict(message="private")])))
        self.assertEqual(metrics.media["playerErrors"], 1)
        self.assertNotIn("private", str(metrics.media))
        metrics.trace = False
        self.request()
        self.assertFalse(metrics.streams)


if __name__ == "__main__":
    unittest.main()
