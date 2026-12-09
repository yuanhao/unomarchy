# Spike: runs in the guest. HTTP on 127.0.0.1:11400 -> the page's `llm-page` host command, streamed.
import http.server, socketserver, subprocess

class H(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    def relay(self):
        body = self.rfile.read(int(self.headers.get("content-length") or 0))
        p = subprocess.Popen(["llm-page", self.command, self.path], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        p.stdin.write(body); p.stdin.close()
        head = p.stdout.readline().decode().strip().split(" ", 1)
        if len(head) < 2 or not head[0].isdigit(): head = ["502", "text/plain"]
        self.send_response(int(head[0])); self.send_header("content-type", head[1]); self.send_header("transfer-encoding", "chunked"); self.end_headers()
        while True:
            c = p.stdout.read1(65536)
            if not c: break
            self.wfile.write(b"%x\r\n" % len(c) + c + b"\r\n"); self.wfile.flush()
        self.wfile.write(b"0\r\n\r\n"); p.wait()
    do_GET = do_POST = relay
    def log_message(self, *a): pass

socketserver.ThreadingTCPServer.allow_reuse_address = True
socketserver.ThreadingTCPServer(("127.0.0.1", 11400), H).serve_forever()
