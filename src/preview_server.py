"""HTTP/1.1 Range-streaming gallery preview server (200/206 + HEAD) for all rendered episodes + live 3D WebGL."""
import glob, http.server, json, mimetypes, os, re, socketserver, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765


def _list_episodes():
    items = []
    seen = set()
    script_dir = os.path.join(ROOT, "scripts")
    out_dir = os.path.join(ROOT, "out")
    for fp in sorted(glob.glob(os.path.join(script_dir, "*.json"))):
        slug = os.path.basename(fp).replace(".json", "")
        if slug == "template_episode":
            continue
        meta = json.load(open(fp))
        slug = meta.get("slug", slug)
        if slug in seen:
            continue
        seen.add(slug)
        title = meta.get("title", slug.replace("_", " ").title())
        ep = meta.get("episode", slug)
        engine = meta.get("engine", "three")
        has_mp4 = os.path.isfile(os.path.join(out_dir, f"{slug}_1080p.mp4"))
        has_preview = os.path.isfile(os.path.join(out_dir, f"{slug}_preview.mp4"))
        has_srt = os.path.isfile(os.path.join(out_dir, f"{slug}.srt"))
        tl_cand = os.path.join(ROOT, "build", slug, "timeline.json")
        tl_rel = f"/build/{slug}/timeline.json" if os.path.isfile(tl_cand) else ""
        items.append({
            "slug": slug, "title": title, "episode": ep, "engine": engine,
            "script": f"/scripts/{os.path.basename(fp)}", "timeline": tl_rel,
            "hasMp4": has_mp4, "hasPreview": has_preview, "hasSrt": has_srt,
        })
    # Put Babylon.js PS2 episodes first (v01..v10, brazil_test, italian_test), then Three.js explainers
    items.sort(key=lambda x: (0 if x["engine"] == "babylon" else 1, x["slug"]))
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
            html = f"""<!doctype html><html><head><meta charset="utf-8"><title>3D Shorts Live & MP4 Gallery</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#101218;color:#eef;font-family:system-ui,sans-serif;display:flex;min-height:100vh}}
.side{{width:340px;background:#171a24;border-right:1px solid #282d3e;padding:16px;overflow-y:auto;height:100vh;display:flex;flex-direction:column;gap:8px}}
.side h2{{margin:0 0 8px;font-size:17px;color:#ffd21f}}
.ep{{background:#202433;border:1px solid #2e3449;border-radius:10px;padding:10px 12px;cursor:pointer;text-align:left;color:#eef;font-size:14px}}
.ep:hover,.ep.act{{background:#2c334a;border-color:#b8f227}}
.ep small{{display:block;color:#99a3b8;font-size:11px;margin-top:2px}}
.main{{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;gap:12px}}
video,iframe#stage{{height:74vh;width:min(74vh,92%);border:0;border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.6);background:#000}}
.bar{{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}}
a,button.btn{{background:#242838;color:#fff;border:1px solid #3c425a;border-radius:10px;padding:8px 14px;text-decoration:none;cursor:pointer;font-weight:600;font-size:13px}}
a:hover,button.btn:hover{{background:#343a52}}
.btn.active{{background:#ffd21f;color:#111;border-color:#ffd21f}}
.hidden{{display:none!important}}
</style></head><body>
<div class="side"><h2>3D Shorts Gallery ({len(eps)} Episodes)</h2><div id="list"></div></div>
<div class="main">
  <h2 id="title" style="margin:0;text-align:center"></h2>
  <video id="v" controls playsinline preload="metadata" class="hidden"></video>
  <iframe id="stage" class="hidden"></iframe>
  <div class="bar">
    <button id="btnLive" class="btn" onclick="setMode('live')">Live 3D WebGL</button>
    <button id="btnPrev" class="btn" onclick="setMode('preview')">MP4 Preview (540p)</button>
    <button id="btnFull" class="btn" onclick="setMode('1080p')">MP4 Full HD (1080p)</button>
    <a id="dl" download>Download 1080p MP4</a>
    <a id="srt" download>Download SRT</a>
    <a id="popout" target="_blank">Open 3D Tab</a>
  </div>
</div>
<script>
const EPS={eps_json}; let cur=EPS[0], mode='auto';
const list=document.getElementById('list'), v=document.getElementById('v'), stage=document.getElementById('stage');
function liveUrl(ep){{
  const page = ep.engine === 'babylon' ? '/web/babylon.html' : '/web/index.html';
  const src = ep.timeline ? `timeline=${{encodeURIComponent(ep.timeline)}}` : `script=${{encodeURIComponent(ep.script)}}`;
  return `${{page}}?${{src}}&episode=${{encodeURIComponent(ep.episode)}}&live=1&scale=0.85&compScale=0.65`;
}}
function load(ep, play=false){{
  cur=ep;
  document.getElementById('title').textContent=ep.title;
  const eff = (mode === 'auto') ? (ep.hasMp4 ? (ep.hasPreview ? 'preview' : '1080p') : 'live') : mode;
  const useLive = (eff === 'live') || !ep.hasMp4;
  document.getElementById('btnLive').classList.toggle('active', useLive);
  document.getElementById('btnPrev').classList.toggle('hidden', !ep.hasPreview);
  document.getElementById('btnPrev').classList.toggle('active', !useLive && eff === 'preview');
  document.getElementById('btnFull').classList.toggle('hidden', !ep.hasMp4);
  document.getElementById('btnFull').classList.toggle('active', !useLive && eff === '1080p');
  document.getElementById('dl').classList.toggle('hidden', !ep.hasMp4);
  document.getElementById('srt').classList.toggle('hidden', !ep.hasSrt);
  document.getElementById('dl').href=`/out/${{ep.slug}}_1080p.mp4`;
  document.getElementById('srt').href=`/out/${{ep.slug}}.srt`;
  document.getElementById('popout').href=liveUrl(ep);
  if(useLive){{
    v.pause(); v.classList.add('hidden');
    stage.classList.remove('hidden'); stage.src=liveUrl(ep);
  }} else {{
    stage.src='about:blank'; stage.classList.add('hidden');
    v.classList.remove('hidden');
    v.src=`/out/${{ep.slug}}_${{eff === 'preview' && ep.hasPreview ? 'preview' : '1080p'}}.mp4`;
    if(play) v.play().catch(()=>{{}});
  }}
  document.querySelectorAll('.ep').forEach((b,i)=>b.classList.toggle('act', EPS[i].slug===ep.slug));
}}
function setMode(m){{ mode=m; load(cur, true); }}
EPS.forEach((ep,i)=>{{
  const b=document.createElement('button'); b.className='ep';
  const tag = ep.hasMp4 ? 'MP4 + Live 3D' : 'Live 3D WebGL';
  b.innerHTML=`<b>${{i+1}}. ${{ep.title}}</b><small>${{ep.slug}} · ${{ep.engine === 'babylon' ? 'Babylon.js PS2' : 'Three.js'}} · ${{tag}}</small>`;
  b.onclick=()=>{{ mode='auto'; load(ep, true); }};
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
