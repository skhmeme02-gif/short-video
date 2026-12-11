"""HTTP/1.1 Range-streaming preview server (200/206 + HEAD) for rendered video + live 3D WebGL view."""
import http.server, json, mimetypes, os, re, socketserver, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


def _episode_meta():
    tl_path = os.path.join(ROOT, "build", "timeline.json")
    if os.path.isfile(tl_path):
        tl = json.load(open(tl_path))
        return tl.get("slug", "rope_bridge"), tl.get("title", "3D Short Video")
    return "rope_bridge", "3D Short Video"


class RangeHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_HEAD(self):
        self._serve(head_only=True)

    def do_GET(self):
        if self.path in ("/", "/index.html"):
            slug, title = _episode_meta()
            html = f"""<!doctype html><html><head><meta charset="utf-8"><title>{title} — Preview</title>
<style>body{{margin:0;background:#121318;color:#eef;font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;padding:20px;gap:14px}}
video{{height:78vh;aspect-ratio:9/16;border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.6);background:#000}}
.bar{{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}}
a,button{{background:#242838;color:#fff;border:1px solid #3c425a;border-radius:10px;padding:8px 14px;text-decoration:none;cursor:pointer;font-weight:600}}
a:hover,button:hover{{background:#343a52}}</style></head><body>
<h2 style="margin:0">{title}</h2>
<video id="v" controls playsinline src="/out/{slug}_preview.mp4"></video>
<div class="bar">
<button onclick="v.src='/out/{slug}_preview.mp4';v.play()">Fast Preview (540p)</button>
<button onclick="v.src='/out/{slug}_1080p.mp4';v.play()">Full HD (1080×1920)</button>
<a href="/out/{slug}_1080p.mp4" download>Download 1080p MP4</a>
<a href="/out/{slug}.srt" download>Download SRT</a>
<a href="/web/index.html" target="_blank">Live 3D WebGL</a>
</div></body></html>""".encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)
            return
        self._serve(head_only=False)

    def _serve(self, head_only=False):
        path = self.translate_path(self.path)
        if not os.path.isfile(path):
            self.send_error(404)
            return
        size = os.path.getsize(path)
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        rng = self.headers.get("Range")
        if rng:
            m = re.match(r"bytes=(\d+)-(\d*)", rng)
            if m:
                start = int(m.group(1))
                end = int(m.group(2)) if m.group(2) else size - 1
                end = min(end, size - 1)
                length = max(0, end - start + 1)
                self.send_response(206)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.send_header("Content-Length", str(length))
                self.end_headers()
                if not head_only:
                    with open(path, "rb") as f:
                        f.seek(start)
                        rem = length
                        while rem > 0:
                            chunk = f.read(min(65536, rem))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            rem -= len(chunk)
                return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        self.end_headers()
        if not head_only:
            with open(path, "rb") as f:
                while True:
                    chunk = f.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True


if __name__ == "__main__":
    with ReusableTCPServer(("0.0.0.0", PORT), RangeHandler) as httpd:
        print(f"Serving preview at http://localhost:{PORT}", flush=True)
        httpd.serve_forever()
