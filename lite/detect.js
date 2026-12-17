/* NXPDF-Lite 格仔偵測:由主版 index.html 嘅 blur3()…detect() 原樣抄過嚟(改主版時記得同步)。
   detect(gray, W, H, opts, u):gray = 灰階像素,u = 解像度 / 200dpi;回傳像素座標 { kind: text|check, x0, y0, x1, y1, multiline } */
(function (root) {
'use strict';
/* ------------------------------------------------------------------ 影像運算(純 JS,取代 OpenCV) */
function blur3(g, W, H) {
  const t = new Uint8Array(W * H), o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const r = y * W;
    for (let x = 0; x < W; x++) { const a = g[r + (x > 0 ? x - 1 : 0)], b = g[r + x], c = g[r + (x < W - 1 ? x + 1 : x)]; t[r + x] = (a + 2 * b + c + 2) >> 2; } }
  for (let y = 0; y < H; y++) { const up = (y > 0 ? y - 1 : 0) * W, mid = y * W, dn = (y < H - 1 ? y + 1 : y) * W;
    for (let x = 0; x < W; x++) o[mid + x] = (t[up + x] + 2 * t[mid + x] + t[dn + x] + 2) >> 2; }
  return o;
}
function otsu(g) {
  const h = new Float64Array(256); for (let i = 0; i < g.length; i++) h[g[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * h[i];
  let wB = 0, sB = 0, best = 0, thr = 128; const tot = g.length;
  for (let t = 0; t < 256; t++) { wB += h[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break;
    sB += t * h[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = t; } }
  return thr;
}
function dilate(src, W, H, rx, ry) {          // 二值膨脹,視窗 (2rx+1)×(2ry+1)
  let tmp = src;
  if (rx > 0) { tmp = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) { const r = y * W; let c = 0;
      for (let x = 0; x <= Math.min(rx, W - 1); x++) c += src[r + x];
      for (let x = 0; x < W; x++) { tmp[r + x] = c > 0 ? 1 : 0; const a = x + rx + 1, d = x - rx; if (a < W) c += src[r + a]; if (d >= 0) c -= src[r + d]; } } }
  if (ry === 0) return tmp;
  const out = new Uint8Array(W * H), cnt = new Int32Array(W);
  for (let y = 0; y <= Math.min(ry, H - 1); y++) for (let x = 0; x < W; x++) cnt[x] += tmp[y * W + x];
  for (let y = 0; y < H; y++) { const r = y * W;
    for (let x = 0; x < W; x++) out[r + x] = cnt[x] > 0 ? 1 : 0;
    const a = y + ry + 1, d = y - ry;
    if (a < H) for (let x = 0; x < W; x++) cnt[x] += tmp[a * W + x];
    if (d >= 0) for (let x = 0; x < W; x++) cnt[x] -= tmp[d * W + x]; }
  return out;
}
function closeBin(src, W, H, r) {
  const d = dilate(src, W, H, r, r), inv = new Uint8Array(W * H);
  for (let i = 0; i < inv.length; i++) inv[i] = d[i] ? 0 : 1;
  const e = dilate(inv, W, H, r, r); for (let i = 0; i < e.length; i++) e[i] = e[i] ? 0 : 1; return e;
}
function runsH(src, W, H, k) {                // 開運算(1×k) = 保留長度 ≥ k 嘅橫向連續段
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const r = y * W; let x = 0;
    while (x < W) { if (src[r + x]) { const s = x; while (x < W && src[r + x]) x++; if (x - s >= k) out.fill(1, r + s, r + x); } else x++; } }
  return out;
}
function runsV(src, W, H, k) {
  const out = new Uint8Array(W * H);
  for (let x = 0; x < W; x++) { let y = 0;
    while (y < H) { if (src[y * W + x]) { const s = y; while (y < H && src[y * W + x]) y++; if (y - s >= k) for (let j = s; j < y; j++) out[j * W + x] = 1; } else y++; } }
  return out;
}
function components(mask, W, H, conn8) {      // 連通元件:回傳 bbox + 面積
  const vis = new Uint8Array(mask), stack = new Int32Array(W * H), out = [];
  for (let i = 0; i < vis.length; i++) {
    if (!vis[i]) continue;
    let sp = 0; stack[sp++] = i; vis[i] = 0;
    let x0 = W, y0 = H, x1 = -1, y1 = -1, area = 0;
    while (sp) {
      const p = stack[--sp], y = (p / W) | 0, x = p - y * W; area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && vis[p - 1]) { vis[p - 1] = 0; stack[sp++] = p - 1; }
      if (x < W - 1 && vis[p + 1]) { vis[p + 1] = 0; stack[sp++] = p + 1; }
      if (y > 0 && vis[p - W]) { vis[p - W] = 0; stack[sp++] = p - W; }
      if (y < H - 1 && vis[p + W]) { vis[p + W] = 0; stack[sp++] = p + W; }
      if (conn8) {
        if (x > 0 && y > 0 && vis[p - W - 1]) { vis[p - W - 1] = 0; stack[sp++] = p - W - 1; }
        if (x < W - 1 && y > 0 && vis[p - W + 1]) { vis[p - W + 1] = 0; stack[sp++] = p - W + 1; }
        if (x > 0 && y < H - 1 && vis[p + W - 1]) { vis[p + W - 1] = 0; stack[sp++] = p + W - 1; }
        if (x < W - 1 && y < H - 1 && vis[p + W + 1]) { vis[p + W + 1] = 0; stack[sp++] = p + W + 1; }
      }
    }
    out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area });
  }
  return out;
}

/* ------------------------------------------------------------------ 欄位偵測 */
function overlap(a, b) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w <= 0 || h <= 0 ? 0 : (w * h) / ((a.x1 - a.x0) * (a.y1 - a.y0));
}
function detect(gray, W, H, o, u) {
  const px = (v) => Math.max(1, Math.round(v * u));
  const N = W * H;
  const blur = blur3(gray, W, H);
  const thr = Math.min(Math.max(otsu(blur), 100), 165);
  const ink = new Uint8Array(N); for (let i = 0; i < N; i++) ink[i] = blur[i] < thr ? 1 : 0;
  const inkD = dilate(ink, W, H, 1, 1);
  const hmask = runsH(inkD, W, H, px(30)), vmask = runsV(inkD, W, H, px(30));
  let grid = new Uint8Array(N); for (let i = 0; i < N; i++) grid[i] = hmask[i] | vmask[i];
  grid = closeBin(grid, W, H, px(3));
  const gridD = dilate(grid, W, H, 1, 1);
  const rowFrac = (y, a, b) => { let c = 0; for (let x = a; x < b; x++) c += ink[y * W + x]; return b > a ? c / (b - a) : 0; };
  const cells = [], unders = [], boxes = [];

  /* 1. 表格空白格 */
  if (o.cells) {
    const free = new Uint8Array(N); for (let i = 0; i < N; i++) free[i] = gridD[i] ? 0 : 1;
    for (const c of components(free, W, H, false)) {
      const { x, y, w, h, area } = c;
      if (w < px(40) || h < px(40) || w > 0.9 * W || h > 0.6 * H) continue;
      if (area / (w * h) < 0.8) continue;
      if (w > 0.85 * W && h < px(70)) continue;
      const m = px(5); if (w <= 2 * m || h <= 2 * m) continue;
      const hist = new Uint32Array(256); let inkCnt = 0; const cols = new Uint32Array(w - 2 * m);
      for (let yy = y + m; yy < y + h - m; yy++) for (let xx = x + m; xx < x + w - m; xx++) {
        const p = yy * W + xx; hist[gray[p]]++;
        if (ink[p] && !gridD[p]) { inkCnt++; cols[xx - x - m]++; } }
      const tot = (w - 2 * m) * (h - 2 * m); let acc = 0, med = 255;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= tot / 2) { med = v; break; } }
      if (med < 242) continue;                                  // 灰底標題格
      if (inkCnt / tot < 0.004 && inkCnt < 120 * u * u) { cells.push({ kind: 'text', x0: x + px(3), y0: y + px(3), x1: x + w - px(3), y1: y + h - px(3), source: 'cell' }); continue; }
      let xr = -1; for (let j = cols.length - 1; j >= 0; j--) if (cols[j] >= 2) { xr = j; break; }
      if (xr >= 0 && xr < 0.25 * (w - 2 * m) && (w - 2 * m - xr) > px(60))     // 格內左面有少量字(例如 "$")
        cells.push({ kind: 'text', x0: x + m + xr + px(6), y0: y + px(3), x1: x + w - px(3), y1: y + h - px(3), source: 'cell' });
    }
  }

  /* 2. 底線 */
  if (o.ul) {
    const v2 = runsV(inkD, W, H, px(42));
    const touch = (yc, xe) => { for (let yy = Math.max(0, yc - px(14)); yy < Math.min(H, yc + px(14)); yy++)
      for (let xx = Math.max(0, xe - px(8)); xx < Math.min(W, xe + px(8)); xx++) if (v2[yy * W + xx]) return true; return false; };
    for (const c of components(hmask, W, H, true)) {
      const { x, y, w, h } = c;
      if (w < px(o.minUl) || h > px(9)) continue;
      const yc = y + (h >> 1);
      if (touch(yc, x) && touch(yc, x + w)) continue;           // 表格邊線
      const yHi = y - px(3), yLo = y - px(23); if (yLo < 0) continue;
      const free = new Uint8Array(w);                           // 底線可能同旁邊嘅字連埋 -> 按欄拆開
      for (let xx = 0; xx < w; xx++) { let ok = 1; for (let yy = yLo; yy < yHi; yy++) if (ink[yy * W + x + xx]) { ok = 0; break; } free[xx] = ok; }
      const runs = []; let st = -1;
      for (let j = 0; j <= w; j++) { const f = j < w && free[j];
        if (f && st < 0) st = j;
        else if (!f && st >= 0) { if (runs.length && st - runs[runs.length - 1][1] <= px(3)) runs[runs.length - 1][1] = j; else runs.push([st, j]); st = -1; } }
      for (const [r0, r1] of runs) {
        if (r1 - r0 < px(o.minUl)) continue;
        const rx0 = x + r0, rx1 = x + r1;
        let bs = 0, bn = 0; for (let yy = y + h + px(4); yy < Math.min(H, y + h + px(9)); yy++) { bs += rowFrac(yy, rx0, rx1); bn++; }
        if (bn && bs / bn > 0.06) continue;                     // 字嘅橫劃
        let clear = 0; for (let yy = yHi - 1; yy >= Math.max(0, y - px(52)); yy--) { if (rowFrac(yy, rx0, rx1) > 0.03) break; clear++; }
        clear += px(3); if (clear < px(20)) continue;
        const fh = Math.min(clear, px(36));
        unders.push({ kind: 'text', x0: rx0 + px(3), y0: y - fh, x1: rx1 - px(3), y1: y - px(2), source: 'underline' });
      }
    }
  }

  /* 3. 剔選框 */
  if (o.cb) {
    for (const c of components(ink, W, H, true)) {
      const { x, y, w, h } = c;
      if (w < px(26) || w > px(70) || h < px(26) || h > px(70)) continue;
      const asp = w / h; if (asp < 0.8 || asp > 1.25) continue;
      const ins = Math.floor(0.25 * Math.min(w, h)); let s = 0, n = 0;
      for (let yy = y + ins; yy < y + h - ins; yy++) for (let xx = x + ins; xx < x + w - ins; xx++) { s += ink[yy * W + xx]; n++; }
      if (!n || s / n > 0.03) continue;
      const t = px(4), frac = (a, b, c2, d) => { let q = 0, m = 0; for (let yy = a; yy < b; yy++) for (let xx = c2; xx < d; xx++) { q += ink[yy * W + xx]; m++; } return m ? q / m : 0; };
      if (frac(y, y + t, x, x + w) < 0.5 || frac(y + h - t, y + h, x, x + w) < 0.5 || frac(y, y + h, x, x + t) < 0.5 || frac(y, y + h, x + w - t, x + w) < 0.5) continue;
      boxes.push({ kind: 'check', x0: x, y0: y, x1: x + w, y1: y + h, source: 'checkbox' });
    }
  }

  const out = cells.slice();
  for (const f of boxes) if (!cells.some((c) => overlap(f, c) > 0.3)) out.push(f);
  for (const f of unders) if (!out.some((c) => overlap(f, c) > 0.3)) out.push(f);
  for (const f of out) f.multiline = f.kind === 'text' && (f.y1 - f.y0) * 72 / (u * 200) > 40;
  out.sort((a, b) => Math.round(((a.y0 + a.y1) / 2) / (200 * u * 0.1)) - Math.round(((b.y0 + b.y1) / 2) / (200 * u * 0.1)) || a.x0 - b.x0);
  return out;
}

root.DETECT = { detect };
})(typeof window !== 'undefined' ? window : globalThis);
