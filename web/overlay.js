// 2D overlay (1080x1920): captions in reference style (lowercase, 1-2 words, white w/ dark stroke),
// diagram callouts (dimension lines, arrows, red X, alert badges), inset cards, titles.
export const W = 1080, H = 1920;
const FONT = '"PoppinsB", sans-serif';
const INK = '#1d1512';
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const pop = (age, d = 0.22) => { const p = Math.min(1, Math.max(0, age / d)); return p >= 1 ? 1 : ease(p) + Math.sin(p * Math.PI) * 0.18; };

export function buildChunks(words, maxWords = 2, maxChars = 13) {
  const out = []; let buf = [];
  const flush = () => { if (buf.length) out.push({ text: buf.map((w) => w.text).join(' '), start: buf[0].start, end: buf[buf.length - 1].end }); buf = []; };
  for (const w of words) {
    const t = w.text.toLowerCase().replace(/[^a-z0-9'’\- ]/g, '');
    if (!t) continue;
    const len = buf.map((b) => b.text).join(' ').length;
    if (buf.length >= maxWords || (buf.length && len + 1 + t.length > maxChars)) flush();
    buf.push({ ...w, text: t });
    // break after short function-word pairs naturally; keep single long words alone
    if (t.length >= 8) flush();
  }
  flush();
  for (let i = 0; i < out.length - 1; i++) out[i].end = Math.max(out[i].end, Math.min(out[i + 1].start, out[i].end + 0.5));
  return out;
}

export class Overlay {
  constructor(ctx) { this.ctx = ctx; }

  draw(fx, caption, t) {
    const c = this.ctx;
    for (const f of fx) {
      c.save();
      c.globalAlpha = f.alpha ?? 1;
      const fn = this['_' + f.type];
      if (fn) fn.call(this, f, t);
      c.restore();
    }
    if (caption) this._caption(caption, t);
  }

  _caption(ch, t) {
    const c = this.ctx;
    const age = t - ch.start;
    const s = 0.86 + 0.14 * pop(age, 0.12);
    c.save();
    c.translate(W / 2, 1385);
    c.scale(s, s);
    let fs = 78;
    c.font = `700 ${fs}px ${FONT}`;
    while (c.measureText(ch.text).width > 860 && fs > 50) { fs -= 4; c.font = `700 ${fs}px ${FONT}`; }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = 15; c.strokeStyle = 'rgba(0,0,0,0.35)'; c.strokeText(ch.text, 0, 6);
    c.lineWidth = 12; c.strokeStyle = '#121212'; c.strokeText(ch.text, 0, 0);
    c.fillStyle = '#ffffff'; c.fillText(ch.text, 0, 0);
    c.restore();
  }

  _vignette(f) {
    const c = this.ctx;
    const g = c.createRadialGradient(W / 2, H * 0.45, W * 0.45, W / 2, H * 0.5, H * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(40,25,10,${f.k ?? 0.22})`);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  _tint(f) { this.ctx.fillStyle = f.color; this.ctx.fillRect(0, 0, W, H); }

  _alert(f, t) { // red circle "!" badge
    const c = this.ctx, s = pop(t - f.t0) * (f.scale ?? 1);
    if (s <= 0) return;
    c.translate(f.x, f.y + Math.sin((t - f.t0) * 9) * 3); c.scale(s, s);
    c.fillStyle = '#e8242f'; c.strokeStyle = INK; c.lineWidth = 6;
    if (f.round) { c.beginPath(); c.arc(0, 0, 34, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#fff'; c.font = `700 50px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', 0, 3); return; }
    c.beginPath(); c.roundRect(-14, -78, 28, 56, 10); c.fill(); c.stroke();
    c.beginPath(); c.arc(0, -4, 14, 0, 7); c.fill(); c.stroke();
  }

  _dim(f, t) { // dimension line with ticks + label
    const c = this.ctx, p = ease((t - f.t0) / 0.35);
    if (p <= 0) return;
    const x2 = f.a.x + (f.b.x - f.a.x) * p, y2 = f.a.y + (f.b.y - f.a.y) * p;
    const col = f.color ?? '#ffd21f';
    const ang = Math.atan2(f.b.y - f.a.y, f.b.x - f.a.x) + Math.PI / 2;
    const tk = (x, y) => { c.beginPath(); c.moveTo(x - Math.cos(ang) * 18, y - Math.sin(ang) * 18); c.lineTo(x + Math.cos(ang) * 18, y + Math.sin(ang) * 18); c.stroke(); };
    c.lineCap = 'round';
    for (const [w, s] of [[11, INK], [6, col]]) {
      c.lineWidth = w; c.strokeStyle = s;
      if (f.dash) c.setLineDash([22, 16]);
      c.beginPath(); c.moveTo(f.a.x, f.a.y); c.lineTo(x2, y2); c.stroke();
      c.setLineDash([]);
      tk(f.a.x, f.a.y); if (p >= 1) tk(f.b.x, f.b.y);
    }
    if (f.label && p > 0.6) {
      const mx = (f.a.x + f.b.x) / 2 + (f.lx ?? 0), my = (f.a.y + f.b.y) / 2 + (f.ly ?? 0);
      c.font = `700 ${f.fs ?? 54}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.globalAlpha *= ease((p - 0.6) / 0.4);
      c.lineWidth = 10; c.strokeStyle = INK; c.strokeText(f.label, mx, my);
      c.fillStyle = col; c.fillText(f.label, mx, my);
    }
  }

  _arrow(f, t) { // straight arrow from a to b
    const c = this.ctx, p = ease((t - f.t0) / (f.dur ?? 0.3));
    if (p <= 0) return;
    const bx = f.a.x + (f.b.x - f.a.x) * p, by = f.a.y + (f.b.y - f.a.y) * p;
    const ang = Math.atan2(by - f.a.y, bx - f.a.x), w = f.w ?? 16, hs = w * 2.4;
    const col = f.color ?? '#e8242f';
    c.lineJoin = 'round';
    c.beginPath();
    const nx = Math.cos(ang + Math.PI / 2), ny = Math.sin(ang + Math.PI / 2);
    const hx = bx - Math.cos(ang) * hs, hy = by - Math.sin(ang) * hs;
    c.moveTo(f.a.x + nx * w / 2, f.a.y + ny * w / 2); c.lineTo(hx + nx * w / 2, hy + ny * w / 2);
    c.lineTo(hx + nx * hs * 0.8, hy + ny * hs * 0.8); c.lineTo(bx, by);
    c.lineTo(hx - nx * hs * 0.8, hy - ny * hs * 0.8); c.lineTo(hx - nx * w / 2, hy - ny * w / 2);
    c.lineTo(f.a.x - nx * w / 2, f.a.y - ny * w / 2); c.closePath();
    c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 6; c.fill(); c.stroke();
  }

  _curl(f, t) { // curved arrow (rotation indicator)
    const c = this.ctx, p = ease((t - f.t0) / 0.4);
    if (p <= 0) return;
    const a0 = f.a0 + (f.spin ?? 0) * (t - f.t0), a1 = a0 + (f.a1 - f.a0) * p;
    const col = f.color ?? '#ffd21f';
    c.lineCap = 'round';
    for (const [w, s] of [[f.w + 8, INK], [f.w, col]]) { c.lineWidth = w; c.strokeStyle = s; c.beginPath(); c.ellipse(f.x, f.y, f.r, f.r * (f.squash ?? 1), 0, a0, a1, f.ccw); c.stroke(); }
    const ex = f.x + Math.cos(a1) * f.r, ey = f.y + Math.sin(a1) * f.r * (f.squash ?? 1);
    const tang = a1 + (f.ccw ? -Math.PI / 2 : Math.PI / 2);
    const hs = f.w * 2.2;
    c.beginPath();
    c.moveTo(ex + Math.cos(tang) * hs, ey + Math.sin(tang) * hs);
    c.lineTo(ex + Math.cos(tang + 2.3) * hs, ey + Math.sin(tang + 2.3) * hs);
    c.lineTo(ex + Math.cos(tang - 2.3) * hs, ey + Math.sin(tang - 2.3) * hs);
    c.closePath(); c.fillStyle = col; c.strokeStyle = INK; c.lineWidth = 5; c.fill(); c.stroke();
  }

  _cross(f, t) {
    const c = this.ctx, s = pop(t - f.t0);
    if (s <= 0) return;
    c.translate(f.x, f.y); c.scale(s, s); c.rotate(0.05);
    c.lineCap = 'round';
    for (const [w, col] of [[30, INK], [18, '#e8242f']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(-36, -36); c.lineTo(36, 36); c.moveTo(36, -36); c.lineTo(-36, 36); c.stroke(); }
  }

  _check(f, t) {
    const c = this.ctx, s = pop(t - f.t0);
    if (s <= 0) return;
    c.translate(f.x, f.y); c.scale(s, s);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const [w, col] of [[30, INK], [18, '#4fd14a']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(-36, 0); c.lineTo(-10, 28); c.lineTo(40, -32); c.stroke(); }
  }

  _wind(f, t) { // flowing white wind arrows along projected polylines
    const c = this.ctx;
    for (const [k, path] of f.paths.entries()) {
      if (path.length < 2) continue;
      const lens = []; let tot = 0;
      for (let i = 1; i < path.length; i++) { const d = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y); lens.push(d); tot += d; }
      for (let m = 0; m < 2; m++) {
        const ph = ((t * (f.speed ?? 0.45) + k * 0.37 + m * 0.5) % 1);
        const head = ph * tot, tail = Math.max(0, head - tot * 0.28);
        const at = (s) => { let acc = 0; for (let i = 0; i < lens.length; i++) { if (acc + lens[i] >= s) { const u = (s - acc) / lens[i]; return { x: path[i].x + (path[i + 1].x - path[i].x) * u, y: path[i].y + (path[i + 1].y - path[i].y) * u }; } acc += lens[i]; } return path[path.length - 1]; };
        const pts = []; for (let s = tail; s <= head; s += 10) pts.push(at(s));
        if (pts.length < 2) continue;
        const fade = Math.sin(ph * Math.PI);
        c.globalAlpha = (f.alpha ?? 1) * fade;
        c.lineCap = 'round';
        for (const [w, col] of [[14, 'rgba(30,40,50,0.35)'], [8, '#ffffff']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); }
        const a = pts[pts.length - 1], b = pts[pts.length - 2], ang = Math.atan2(a.y - b.y, a.x - b.x);
        c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(a.x + Math.cos(ang) * 20, a.y + Math.sin(ang) * 20);
        c.lineTo(a.x + Math.cos(ang + 2.4) * 18, a.y + Math.sin(ang + 2.4) * 18); c.lineTo(a.x + Math.cos(ang - 2.4) * 18, a.y + Math.sin(ang - 2.4) * 18); c.fill();
      }
    }
  }

  _card(f, t) { // white rounded inset card with custom drawing
    const c = this.ctx, age = t - f.t0, s = pop(age, 0.25), out = f.t1 ? 1 - ease((t - f.t1) / 0.2) : 1;
    if (s <= 0 || out <= 0) return;
    c.translate(f.x, f.y); c.scale(s * out, s * out);
    const w = f.w, h = f.h;
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.roundRect(-w / 2 + 10, -h / 2 + 14, w, h, 22); c.fill();
    c.fillStyle = '#fbf6ec'; c.strokeStyle = INK; c.lineWidth = 9; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 22); c.fill(); c.stroke();
    if (f.kind === 'rock') this._cardRock(f, age);
    if (f.kind === 'roll') this._cardRoll(f, age);
    if (f.kind === 'gauges') this._cardGauges(f, age);
  }

  _cardRock(f, age) {
    const c = this.ctx;
    // rock block
    c.fillStyle = '#9b8a7b'; c.strokeStyle = INK; c.lineWidth = 6;
    c.beginPath(); c.moveTo(-230, 10); c.lineTo(-200, -30); c.lineTo(190, -34); c.lineTo(235, 6); c.lineTo(235, 120); c.lineTo(-230, 120); c.closePath(); c.fill(); c.stroke();
    for (let i = 0; i < 26; i++) { const x = -210 + ((i * 37) % 430), y = 20 + ((i * 53) % 90); c.fillStyle = 'rgba(60,45,35,0.35)'; c.fillRect(x, y, 6, 6); }
    // label
    c.fillStyle = '#a0522d'; c.beginPath(); c.roundRect(-70, -112, 140, 52, 10); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.font = `700 34px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ROCK', 0, -84);
    // rope rubbing back and forth
    const sh = Math.sin(age * 14) * 16;
    c.save(); c.translate(sh, 0);
    c.fillStyle = '#c4935b'; c.beginPath(); c.roundRect(-250, -44, 500, 26, 13); c.fill(); c.stroke();
    c.strokeStyle = '#7d5733'; c.lineWidth = 5;
    for (let x = -240; x < 240; x += 22) { c.beginPath(); c.moveTo(x, -42); c.lineTo(x + 14, -20); c.stroke(); }
    // fray spot
    const fr = Math.min(1, age / 1.2);
    c.fillStyle = '#e8242f'; c.globalAlpha = 0.85; c.beginPath(); c.ellipse(0, -31, 40 + 20 * fr, 15, 0, 0, 7); c.fill(); c.globalAlpha = 1;
    c.strokeStyle = '#e7c690'; c.lineWidth = 3;
    for (let i = 0; i < 10 * fr; i++) { const a = -2.6 + i * 0.5; c.beginPath(); c.moveTo(-30 + i * 6, -31); c.lineTo(-30 + i * 6 + Math.cos(a) * 30, -31 + Math.sin(a) * 30 - 10); c.stroke(); }
    c.restore();
    // badge
    c.save(); c.translate(f.w / 2 - 50, -f.h / 2 + 50); this._alert({ x: 0, y: 0, t0: 0, round: true }, age + 1); c.restore();
  }

  _cardRoll(f, age) {
    const c = this.ctx, r = 95;
    const roll = Math.min(1, Math.max(0, (age - 0.6) / 1.2)) * 2.4;
    c.save(); c.translate(-60, 20); c.rotate(roll);
    c.fillStyle = '#c4935b'; c.strokeStyle = INK; c.lineWidth = 7; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.stroke();
    c.strokeStyle = '#7d5733'; c.lineWidth = 9;
    for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(0, 0, r * 0.62, i * 1.05, i * 1.05 + 0.6); c.stroke(); }
    c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 9, 0, 7); c.fill();
    c.restore();
    // weight arrow off center
    this._arrow({ a: { x: 10, y: -150 }, b: { x: 10, y: -70 }, t0: 0, dur: 0.3, color: '#e8242f', w: 20 }, age);
    if (age > 0.6) this._curl({ x: -60, y: 20, r: 135, a0: -1.2, a1: 0.6, w: 13, t0: 0.6 }, age);
  }

  _cardGauges(f, age) {
    const c = this.ctx;
    const panel = (cx, label, sagPx, val, col) => {
      c.save(); c.translate(cx, 0);
      // posts + rope
      c.fillStyle = '#8a5f3c'; c.strokeStyle = INK; c.lineWidth = 6;
      for (const sx of [-1, 1]) { c.beginPath(); c.roundRect(sx * 150 - 12, -150, 24, 120, 6); c.fill(); c.stroke(); }
      c.strokeStyle = INK; c.lineWidth = 12; c.beginPath(); c.moveTo(-150, -140); c.quadraticCurveTo(0, -140 + sagPx * 2, 150, -140); c.stroke();
      c.strokeStyle = '#c4935b'; c.lineWidth = 7; c.beginPath(); c.moveTo(-150, -140); c.quadraticCurveTo(0, -140 + sagPx * 2, 150, -140); c.stroke();
      // weight
      c.fillStyle = '#e0662c'; c.lineWidth = 5; c.strokeStyle = INK; c.beginPath(); c.roundRect(-34, -140 + sagPx - 6, 68, 52, 8); c.fill(); c.stroke();
      c.fillStyle = '#fff'; c.font = `700 20px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SAME', 0, -140 + sagPx + 20);
      // gauge
      const gy = 90, gr = 82;
      const segs = [['#4fd14a', Math.PI, Math.PI * 1.4], ['#ffd21f', Math.PI * 1.4, Math.PI * 1.65], ['#e8242f', Math.PI * 1.65, Math.PI * 2]];
      for (const [cl, a, b] of segs) { c.strokeStyle = cl; c.lineWidth = 26; c.beginPath(); c.arc(0, gy, gr, a, b); c.stroke(); }
      c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.arc(0, gy, gr + 15, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(0, gy, gr - 15, Math.PI, 0); c.stroke();
      const v = Math.min(1, age / 1.3) * val + Math.sin(age * 20) * 0.015 * val;
      const na = Math.PI + v * Math.PI;
      c.strokeStyle = INK; c.lineWidth = 10; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, gy); c.lineTo(Math.cos(na) * 80, gy + Math.sin(na) * 80); c.stroke();
      c.fillStyle = INK; c.beginPath(); c.arc(0, gy, 14, 0, 7); c.fill();
      c.fillStyle = col; c.font = `700 38px ${FONT}`; c.fillText(label, 0, gy + 60);
      c.restore();
    };
    panel(-205, 'STRAIGHT', 4, 0.93, '#e8242f');
    panel(205, 'CURVED', 46, 0.22, '#3cae38');
    c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.moveTo(0, -f.h / 2 + 30); c.lineTo(0, f.h / 2 - 30); c.stroke();
  }

  _car(f, t) { // cartoon car hanging from a line
    const c = this.ctx, s = pop(t - f.t0, 0.3);
    if (s <= 0) return;
    const sw = Math.sin((t - f.t0) * 3) * 0.08;
    c.translate(f.x, f.y); c.rotate(sw); c.scale(s, s);
    c.strokeStyle = INK; c.lineWidth = 6; c.beginPath(); c.moveTo(0, -f.len); c.lineTo(0, -60); c.stroke();
    c.beginPath(); c.moveTo(0, -60); c.lineTo(-70, 0); c.moveTo(0, -60); c.lineTo(70, 0); c.stroke();
    c.fillStyle = '#2f6fb3'; c.lineWidth = 7;
    c.beginPath(); c.roundRect(-140, 0, 280, 80, 18); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-90, 2); c.lineTo(-60, -50); c.lineTo(70, -50); c.lineTo(100, 2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#bfe3f2'; c.beginPath(); c.moveTo(-70, -2); c.lineTo(-50, -38); c.lineTo(-5, -38); c.lineTo(-5, -2); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(10, -2); c.lineTo(10, -38); c.lineTo(62, -38); c.lineTo(80, -2); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#2a2a2a'; for (const wx of [-85, 85]) { c.beginPath(); c.arc(wx, 82, 32, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#999'; c.beginPath(); c.arc(wx, 82, 12, 0, 7); c.fill(); c.fillStyle = '#2a2a2a'; }
  }

  _title(f, t) {
    const c = this.ctx, s = pop(t - f.t0, 0.25);
    if (s <= 0) return;
    c.translate(f.x, f.y); c.scale(s, s);
    c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    c.font = `800 190px ${FONT}`;
    const bigW = c.measureText(f.big).width;
    c.font = `800 80px ${FONT}`;
    const smW = c.measureText(f.small + ' ').width;
    const x0 = -(bigW + smW) / 2;
    c.textAlign = 'left';
    c.lineWidth = 16; c.strokeStyle = INK; c.strokeText(f.small, x0, 0);
    c.fillStyle = '#ff8a1f'; c.fillText(f.small, x0, 0);
    c.font = `800 190px ${FONT}`;
    c.lineWidth = 22; c.strokeText(f.big, x0 + smW, 0);
    const g = c.createLinearGradient(0, -150, 0, 0); g.addColorStop(0, '#ffc021'); g.addColorStop(1, '#ff7a12');
    c.fillStyle = g; c.fillText(f.big, x0 + smW, 0);
  }

  _label(f, t) { // small pill label
    const c = this.ctx, s = pop(t - f.t0);
    if (s <= 0) return;
    c.translate(f.x, f.y); c.scale(s, s);
    c.font = `700 44px ${FONT}`;
    const w = c.measureText(f.text).width + 44;
    c.fillStyle = f.bg ?? '#b8f227'; c.strokeStyle = INK; c.lineWidth = 6;
    c.beginPath(); c.roundRect(-w / 2, -36, w, 72, 36); c.fill(); c.stroke();
    c.fillStyle = f.fg ?? INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(f.text, 0, 3);
  }
}
