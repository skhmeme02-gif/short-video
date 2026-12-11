"""HTTP/1.1 Range-streaming gallery preview server (200/206 + HEAD) for all rendered episodes + live 3D WebGL."""
import glob, http.server, json, mimetypes, os, re, socketserver, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


def _list_episodes():
    items = []
    out_dir = os.path.join(ROOT, "out")
    if not os.path.isdir(out_dir):
        return items
    for mp4 in sorted(glob.glob(os.path.join(out_dir, "*_1080p.mp4"))):
        slug = os.path.basename(mp4).replace("_1080p.mp4", "")
        title = slug.replace("_", " ").title()
        ep = slug
        tl_rel = "/build/timeline.json"
        for cand in [os.path.join(ROOT, "build", slug, "timeline.json"), os.path.join(ROOT, "scripts", f"{slug}.json")]:
            if os.path.isfile(cand):
                meta = json.load(open(cand))
                title = meta.get("title", title)
                ep = meta.get("episode", slug)
                if cand.endswith("timeline.json"):
                    tl_rel = f"/build/{slug}/timeline.json"
                break
        items.append({"slug": slug, "title": title, "episode": ep, "timeline": tl_rel})
    return items


class RangeHandler(http.server.SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_HEAD(self):
        self._dispatch(head_only=True)

    def do_GET(self):
        self._dispatch(head_only=False)

    def _dispatch(self, head_only=False):
        clean_path = self.path.split("?", 1)[0]
        if clean_path in ("/", "/index.html"):
            eps = _list_episodes()
            eps_json = json.dumps(eps)
            html = f"""<!doctype html><html><head><meta charset="utf-8"><title>3D Engineering Shorts Gallery</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#101218;color:#eef;font-family:system-ui,sans-serif;display:flex;min-height:100vh}}
.side{{width:340px;background:#171a24;border-right:1px solid #282d3e;padding:16px;overflow-y:auto;display:flex;flex-direction:column;gap:8px}}
.side h2{{margin:0 0 8px;font-size:17px;color:#ffd21f}}
.ep{{background:#202433;border:1px solid #2e3449;border-radius:10px;padding:10px 12px;cursor:pointer;text-align:left;color:#eef;font-size:14px}}
.ep:hover,.ep.act{{background:#2c334a;border-color:#b8f227}}
.ep small{{display:block;color:#99a3b8;font-size:11px;margin-top:2px}}
.main{{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;gap:14px}}
video{{height:76vh;aspect-ratio:9/16;border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.6);background:#000}}
.bar{{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}}
a,button.btn{{background:#242838;color:#fff;border:1px solid #3c425a;border-radius:10px;padding:8px 14px;text-decoration:none;cursor:pointer;font-weight:600;font-size:13px}}
a:hover,button.btn:hover{{background:#343a52}}
</style></head><body>
<div class="side"><h2>3D Shorts Gallery ({len(eps)} Videos)</h2><div id="list"></div></div>
<div class="main">
  <h2 id="title" style="margin:0;text-align:center"></h2>
  <video id="v" controls playsinline preload="metadata"></video>
  <div class="bar">
    <button class="btn" onclick="setQ('preview')">Fast Preview (540p)</button>
    <button class="btn" onclick="setQ('1080p')">Full HD (1080×1920)</button>
    <a id="dl" download>Download 1080p MP4</a>
    <a id="srt" download>Download SRT</a>
    <a id="live" target="_blank">Live 3D WebGL</a>
  </div>
</div>
<script>
const EPS={eps_json}; let cur=EPS[0], qual='preview';
const list=document.getElementById('list'), v=document.getElementById('v');
function load(ep, play=false){{
  cur=ep;
  document.getElementById('title').textContent=ep.title;
  v.src=`/out/${{ep.slug}}_${{qual}}.mp4`;
  document.getElementById('dl').href=`/out/${{ep.slug}}_1080p.mp4`;
  document.getElementById('srt').href=`/out/${{ep.slug}}.srt`;
  document.getElementById('live').href=`/web/index.html?timeline=${{encodeURIComponent(ep.timeline)}}`;
  document.querySelectorAll('.ep').forEach((b,i)=>b.classList.toggle('act', EPS[i].slug===ep.slug));
  if(play) v.play().catch(()=>{{}});
}}
function setQ(q){{ qual=q; load(cur, true); }}
EPS.forEach((ep,i)=>{{
  const b=document.createElement('button'); b.className='ep';
  b.innerHTML=`<b>${{i+1}}. ${{ep.title}}</b><small>${{ep.slug}}</small>`;
  b.onclick=()=>load(ep, true);
  list.appendChild(b);
}});
if(cur) load(cur, false);
</script></body></html>""".encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            if not head_only:
                self.wfile.write(html)
            return
        self._serve(head_only=head_only)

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
        print(f"Serving gallery preview at http://localhost:{PORT}", flush=True)
        httpd.serve_forever()
