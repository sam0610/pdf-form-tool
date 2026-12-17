/* NXPDF-Lite —— 唔用 pdf-lib:pdf.js 顯示/讀欄位,qpdf 處理結構(解密、修復、填表、頁面、疊加),pdfw.js 砌疊加層 */
'use strict';
(() => {
const VER = 'v0.5.0';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
const SVG = 'http://www.w3.org/2000/svg';
const FONT = '"Noto Sans TC","PingFang HK","Microsoft JhengHei",system-ui,sans-serif';
const tick = () => new Promise((r) => setTimeout(r, 0));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 10);
const num = PDFW.num;
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
const isPdf = (f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
const isImg = (f) => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp|heic)$/i.test(f.name);
const baseName = () => (S.name || 'document').replace(/\.pdf$/i, '');
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 80) || 'file';
const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const lastLine = (s) => String(s || '').trim().split('\n').filter(Boolean).slice(-1)[0] || '';
pdfjsLib.GlobalWorkerOptions.workerSrc = '../lib/pdf.worker.min.js';
$('#ver').textContent = VER;

/* ================================================================ 狀態 */
const S = {
  srcs: [], pages: [], objs: [], vals: {}, imgs: {}, name: '', fh: null, z: 1, tool: 'select', sel: null,
  und: [], red: [], last: '', dirty: false, cur: 0, rsel: new Set(), homeOpen: false, edit: null,
  def: Object.assign({ fs: 12, color: '#1a1a1a', bold: false, mark: 'v', ccolor: '#1a1a1a', pen: 'pen', pcolor: '#1f3fbf', plw: 1.5, hcolor: '#ffe600', hlw: 12, shape: 'rect', scolor: '#c0392b', slw: 1.5, dfmt: 'YYYY-MM-DD', sense: true }, lsGet('nxl-def', {})),
};
window.__lite = S;
const saveDef = () => lsSet('nxl-def', S.def);

/* ================================================================ 提示、忙碌、彈出視窗、選單 */
let toastT;
function toast(m, ms = 3200) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
function busy(on, txt) { $('#busy').hidden = !on; if (txt) $('#busyt').textContent = txt; S.busy = on; }
async function withBusy(txt, fn) {
  busy(true, txt); await tick();
  try { return await fn(async (t) => { $('#busyt').textContent = t; await tick(); }); }
  catch (e) { console.error(e); toast('失敗:' + (e && e.message ? e.message : e), 7000); return undefined; }
  finally { busy(false); }
}
const MD = { onClose: null };
function modal(title, { wide, onClose } = {}) {
  closeMenu(); $('#mtitle').textContent = title; const b = $('#mbody'), f = $('#mfoot'); b.textContent = ''; f.textContent = '';
  $('#modal').classList.toggle('wide', !!wide); $('#mback').hidden = false; MD.onClose = onClose || null; return { body: b, foot: f };
}
function closeModal() { if ($('#mback').hidden) return; $('#mback').hidden = true; $('#mbody').textContent = ''; $('#mfoot').textContent = ''; const f = MD.onClose; MD.onClose = null; if (f) f(); }
$('#mx').onclick = closeModal;
$('#mback').addEventListener('pointerdown', (e) => { if (e.target === $('#mback')) closeModal(); });
const btn = (txt, cls, fn) => { const b = el('button', 'btn' + (cls ? ' ' + cls : ''), txt); b.type = 'button'; b.onclick = fn; return b; };
function ask(title, msg, ok = '確定', cancel = '取消') {
  return new Promise((res) => { let v = false; const { body, foot } = modal(title, { onClose: () => res(v) }); body.append(el('p', '', msg));
    foot.append(btn(cancel, '', closeModal), btn(ok, 'p', () => { v = true; closeModal(); })); });
}
function askText(title, label, { type = 'text', value = '', hint = '' } = {}) {
  return new Promise((res) => { let v = null; const { body, foot } = modal(title, { onClose: () => res(v) });
    const g = el('label', 'fg'); g.append(el('span', '', label)); const i = el('input'); i.type = type; i.value = value; g.append(i); body.append(g); if (hint) body.append(el('p', 'hint', hint));
    const go = () => { v = i.value; closeModal(); }; i.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    foot.append(btn('取消', '', closeModal), btn('確定', 'p', go)); setTimeout(() => i.focus(), 50); });
}
let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener('pointerdown', menuOut, true); } }
function menuOut(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
function menu(at, items) {
  closeMenu(); const m = el('div', 'menu'); m.setAttribute('role', 'menu');
  for (const it of items) {
    if (it === '-') { m.append(el('hr')); continue; } if (!it) continue;
    const b = el('button'); b.type = 'button'; if (it.icon) b.innerHTML = it.icon;
    const s = el('span', '', it.label); if (it.sub) s.append(el('small', '', it.sub)); b.append(s);
    if (it.cls) b.className = it.cls; if (it.disabled) b.disabled = true; b.onclick = () => { closeMenu(); it.fn(); }; m.append(b);
  }
  document.body.append(m); menuEl = m;
  const r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y };
  const mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = clamp(r.left, 6, innerWidth - mw - 6) + 'px'; m.style.top = (r.bottom + mh + 6 > innerHeight ? Math.max(6, r.top - mh - 4) : r.bottom + 4) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', menuOut, true), 0);
}

/* ================================================================ IndexedDB(草稿、最近、範本) */
let dbP = null;
function idb() {
  return dbP || (dbP = new Promise((ok, no) => {
    const r = indexedDB.open('nxpdf-lite', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('kv'); d.createObjectStore('recent', { keyPath: 'id' }); d.createObjectStore('lib', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  }));
}
async function tx(store, mode, fn) {
  const d = await idb();
  return new Promise((ok, no) => { const t = d.transaction(store, mode), rq = fn(t.objectStore(store)); t.oncomplete = () => ok(rq && rq.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); });
}
const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k)).catch(() => null);
const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k)).catch((e) => console.warn('kv', e));
const kvDel = (k) => tx('kv', 'readwrite', (s) => s.delete(k)).catch(() => {});

/* ================================================================ qpdf(wasm) */
let qFactory = null, qBin = null;
async function qpdf(args, inputs = {}, outputs = []) {
  if (!qFactory) {
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '../lib/qpdf.js'; s.onload = ok; s.onerror = () => no(new Error('載入 qpdf 失敗')); document.head.append(s); });
    qFactory = window.Module; qBin = new Uint8Array(await (await fetch('../lib/qpdf.wasm')).arrayBuffer());
  }
  let log = '';
  const q = await qFactory({ wasmBinary: qBin, noInitialRun: true, print: (t) => { log += t + '\n'; }, printErr: (t) => { log += t + '\n'; } });
  for (const [k, v] of Object.entries(inputs)) q.FS.writeFile(k, v);
  let rc; try { rc = q.callMain(args); } catch (e) { if (e && e.status != null) rc = e.status; else { rc = 2; log += String(e); } }
  const out = {}; for (const o of outputs) { try { out[o] = q.FS.readFile(o); } catch (e) { /* 冇輸出 */ } }
  return { rc, log, out };
}
async function qjson(bytes) {
  const r = await qpdf(['--json-output=2', '--json-stream-data=none', '/i.pdf', '/j.json'], { '/i.pdf': bytes }, ['/j.json']);
  if (!r.out['/j.json']) throw new Error('讀唔到 PDF 結構:' + lastLine(r.log));
  return JSON.parse(new TextDecoder().decode(r.out['/j.json']));
}
const okey = (id) => { const m = /^(\d+)R(\d*)$/.exec(id); return m ? `obj:${m[1]} ${m[2] || 0} R` : null; };
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }

/* 開檔前先經 qpdf:解密 + 修復損壞結構 */
async function normalize(bytes, name) {
  let r = await qpdf(['--decrypt', '/i.pdf', '/o.pdf'], { '/i.pdf': bytes }, ['/o.pdf']);
  if (/password/i.test(r.log) && !(r.rc !== 2 && r.out['/o.pdf'])) {
    const wasBusy = S.busy;
    for (;;) {
      busy(false); const pw = await askText('「' + name + '」需要密碼', '開檔密碼', { type: 'password' }); if (wasBusy) busy(true);
      if (pw == null) throw new Error('需要密碼先開到');
      r = await qpdf(['--decrypt', '--password=' + pw, '/i.pdf', '/o.pdf'], { '/i.pdf': bytes }, ['/o.pdf']);
      if (r.rc !== 2 && r.out['/o.pdf']) break; toast('密碼唔啱,請再試');
    }
  }
  if (r.rc !== 2 && r.out['/o.pdf']) return { bytes: r.out['/o.pdf'], warn: r.rc === 3 };
  console.warn('qpdf 處理唔到,改用原檔', r.log);
  return { bytes, warn: true, raw: true };
}

/* ================================================================ 讀入 PDF(pdf.js) */
const rgbHex = (c) => (c && c.length >= 3 ? '#' + [0, 1, 2].map((i) => Math.round(c[i]).toString(16).padStart(2, '0')).join('') : '#000000');
function fType(a) { if (a.fieldType === 'Tx') return 'text'; if (a.fieldType === 'Ch') return 'choice'; if (a.fieldType === 'Btn') { if (a.checkBox) return 'check'; if (a.radioButton) return 'radio'; } return null; }
async function loadSrc(bytes, name) {
  const nx = await takeNx(bytes); if (nx) bytes = nx.bytes;
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const src = { bytes, pdf, name: name || '', pages: [], annots: [], fields: {}, sig: false, xfa: !!pdf.isPureXfa, tc: [], nx: nx ? nx.items : [] };
  for (let i = 1; i <= pdf.numPages; i++) src.pages.push(await pdf.getPage(i));
  for (let i = 0; i < src.pages.length; i++) {
    let an = []; try { an = await src.pages[i].getAnnotations({ intent: 'display' }); } catch (e) { console.warn(e); }
    an = an.filter((a) => a.subtype === 'Widget' && a.fieldName);
    for (const a of an) { if (a.fieldType === 'Sig' && a.fieldValue) src.sig = true; addField(src, a, i); }
    src.annots.push(an.filter((a) => !a.hidden && src.fields[a.fieldName]));
  }
  return src;
}
function addField(src, a, pi) {
  const t = fType(a); if (!t || a.pushButton) return;
  let f = src.fields[a.fieldName];
  if (!f) {
    const da = a.defaultAppearanceData || {};
    f = src.fields[a.fieldName] = { name: a.fieldName, t, w: [], ro: !!a.readOnly, multi: !!a.multiLine, comb: a.comb && a.maxLen ? a.maxLen : 0, maxLen: a.maxLen || 0,
      align: a.textAlignment || 0, fs: da.fontSize || 0, color: rgbHex(da.fontColor), opts: a.options || [], multiSel: !!a.multiSelect };
    const fv = a.fieldValue;
    f.v0 = t === 'text' ? (fv == null ? '' : String(fv)) : t === 'choice' ? (Array.isArray(fv) ? fv[0] || '' : fv || '') : t === 'check' ? !!(fv && fv !== 'Off') : null;
  }
  const on = t === 'check' ? a.exportValue : t === 'radio' ? a.buttonValue : null;
  f.w.push({ id: a.id, pi, rect: a.rect, on });
  if (t === 'radio' && a.fieldValue != null && a.fieldValue === a.buttonValue) f.v0 = a.buttonValue;
}
const vk = (si, name) => si + '\u0001' + name;
const getVal = (si, f, ov) => { const k = vk(si, f.name), m = ov || S.vals; return k in m ? m[k] : f.v0; };
const sameVal = (a, b) => (a == null ? '' : a) === (b == null ? '' : b);
const pjOf = (e) => S.srcs[e.src].pages[e.idx];
const vpOf = (e, scale = 1) => { const p = pjOf(e); return p.getViewport({ scale, rotation: (p.rotate + e.rot) % 360 }); };
const entry = (u) => S.pages.find((p) => p.uid === u);

/* ================================================================ 復原 / 重做 / 草稿 */
const snap = () => JSON.stringify({ pages: S.pages.map(({ uid: u, src, idx, rot }) => ({ uid: u, src, idx, rot })), objs: S.objs, vals: S.vals });
function commit() { senseSoon(); const s = snap(); if (s === S.last) return; S.und.push(S.last); if (S.und.length > 100) S.und.shift(); S.red = []; S.last = s; S.dirty = true; updUI(); draftSoon(); }
function restore(s) {
  const o = JSON.parse(s), pg = JSON.stringify(S.pages.map(({ uid: u, src, idx, rot }) => ({ uid: u, src, idx, rot })));
  S.objs = o.objs; S.vals = o.vals; S.sel = null; S.edit = null;
  if (pg !== JSON.stringify(o.pages)) { S.pages = o.pages; renderAll(); } else refreshLayers();
  S.dirty = true; showFmt(); updUI(); draftSoon();
}
function undo() { if (!S.und.length) return; finishEdit(); S.red.push(S.last); S.last = S.und.pop(); restore(S.last); }
function redo() { if (!S.red.length) return; finishEdit(); S.und.push(S.last); S.last = S.red.pop(); restore(S.last); }
let draftT = 0, draftSrcN = -1;
function draftSoon() { clearTimeout(draftT); draftT = setTimeout(saveDraft, 1500); }
async function saveDraft() {
  if (!S.pages.length || !S.dirty) return;
  if (draftSrcN !== S.srcs.length) { await kvSet('draft-src', S.srcs.map((s) => ({ bytes: s.bytes, name: s.name }))); draftSrcN = S.srcs.length; }
  await kvSet('draft', { name: S.name, state: S.last, imgs: S.imgs, t: Date.now(), n: S.srcs.length });
}
async function clearDraft() { clearTimeout(draftT); draftSrcN = -1; await kvDel('draft'); await kvDel('draft-src'); }
async function restoreDraft() {
  const d = await kvGet('draft'), ds = await kvGet('draft-src'); if (!d || !ds || ds.length !== d.n) { toast('草稿唔完整,未能還原'); await clearDraft(); renderHome(); return; }
  await withBusy('還原草稿…', async () => {
    resetDoc(); for (const s of ds) S.srcs.push(await loadSrc(s.bytes, s.name));
    const o = JSON.parse(d.state); S.pages = o.pages; S.objs = o.objs; S.vals = o.vals; S.imgs = d.imgs || {}; S.name = d.name; S.last = snap(); S.dirty = true; draftSrcN = S.srcs.length;
    showDoc(); toast('已還原上次未儲存嘅編輯(未有原檔位置,儲存時會問你存去邊)', 5000);
  });
}

/* ================================================================ 開檔 */
function resetDoc() { for (const s of S.srcs) { try { s.pdf.destroy(); } catch (e) { /* ignore */ } } Object.assign(S, { srcs: [], pages: [], objs: [], vals: {}, imgs: {}, name: '', fh: null, und: [], red: [], sel: null, edit: null, dirty: false, cur: 0, homeOpen: false }); S.rsel.clear(); thumbCache.clear(); }
async function confirmDiscard() { return !(S.dirty && S.pages.length) || ask('目前檔案未儲存', '繼續會關閉目前檔案,未儲存嘅改動會無咗。', '繼續'); }
async function openDoc(bytes, name, handle) {
  if (!(await confirmDiscard())) return false;
  return !!(await withBusy('開啟中…', async () => {
    const n = await normalize(bytes, name), src = await loadSrc(n.bytes, name);
    await clearDraft(); resetDoc();
    S.srcs = [src]; S.name = name; S.fh = handle || null;
    S.pages = src.pages.map((p, i) => ({ uid: uid(), src: 0, idx: i, rot: 0 }));
    const nAdopt = adoptNx(0, S.pages);
    S.last = snap(); showDoc(); fitWidth();
    const warn = [];
    if (nAdopt) warn.push(`已還原 ${nAdopt} 個之前加嘅文字/線條,可以照改`);
    if (src.xfa) warn.push('呢份係 XFA 表單,本程式只可以加文字/簽名,唔可以填 XFA 欄位');
    if (src.sig) warn.push('呢份有數碼簽署,儲存後簽署會失效');
    if (n.raw) warn.push('呢份 PDF 結構有問題,儲存時可能失敗(可改用「圖像版 PDF」)');
    if (warn.length) toast(warn.join(';'), 8000);
    return true;
  }));
}
async function openFiles(files, handle) {
  files = [...files]; if (!files.length) return;
  const pdfs = files.filter(isPdf), imgs = files.filter((f) => !isPdf(f) && isImg(f));
  if (!pdfs.length && imgs.length) { const b = await withBusy('相片轉 PDF…', () => photosPdf(imgs)); if (b) await openDoc(b, '相片_' + today('YYYYMMDD') + '.pdf', null); return; }
  if (!pdfs.length) { toast('只支援 PDF 同相片'); return; }
  const f0 = pdfs[0], b0 = new Uint8Array(await f0.arrayBuffer());
  if (!(await openDoc(b0, f0.name, pdfs.length === 1 ? handle : null))) return;
  addRecent(f0, pdfs.length === 1 ? handle : null);
  if (pdfs.length > 1 || imgs.length) await addFiles([...pdfs.slice(1), ...imgs], S.pages.length - 1);
}
async function addFiles(files, after) {
  await withBusy('加入檔案…', async () => {
    let at = after;
    const pdfs = files.filter(isPdf), imgs = files.filter((f) => !isPdf(f) && isImg(f));
    const srcBytes = [];
    for (const f of pdfs) srcBytes.push([(await normalize(new Uint8Array(await f.arrayBuffer()), f.name)).bytes, f.name]);
    if (imgs.length) srcBytes.push([await photosPdf(imgs), '相片']);
    for (const [b, nm] of srcBytes) {
      const src = await loadSrc(b, nm), si = S.srcs.push(src) - 1;
      const add = src.pages.map((p, i) => ({ uid: uid(), src: si, idx: i, rot: 0 }));
      S.pages.splice(at + 1, 0, ...add); at += add.length; adoptNx(si, add);
    }
    commit(); renderAll(); toast('已加入 ' + files.length + ' 個檔案');
  });
}
$('#f-open').onchange = (e) => { openFiles(e.target.files); e.target.value = ''; };
$('#f-add').onchange = (e) => { if (e.target.files.length) addFiles([...e.target.files], S.cur); e.target.value = ''; };
async function pickOpen() {
  if (window.showOpenFilePicker) {
    try { const hs = await showOpenFilePicker({ multiple: true, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); const fs = []; for (const h of hs) fs.push(await h.getFile()); await openFiles(fs, hs.length === 1 ? hs[0] : null); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  $('#f-open').click();
}
if ('launchQueue' in window) {
  launchQueue.setConsumer(async (p) => {
    if (!p.files || !p.files.length) return; const h = p.files[0];
    for (let i = 0; i < 6; i++) {
      try { const f = await h.getFile(), b = new Uint8Array(await f.arrayBuffer()); if (!b.length) throw new Error('empty'); await openFiles([new File([b], f.name, { type: 'application/pdf' })], h); return; }
      catch (e) { if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) { toast('冇權限讀取呢個檔案,請將檔案拖入本視窗', 8000); return; } await new Promise((r) => setTimeout(r, 300 * (i + 1))); }
    }
    toast('開唔到檔案(可能俾其他程式鎖住或已刪除),請先儲存附件再開', 8000);
  });
}
/* 拖放 */
addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); const d = $('.drop'); if (d) d.classList.add('over'); } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) { const d = $('.drop'); if (d) d.classList.remove('over'); } });
addEventListener('drop', async (e) => {
  if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); const d = $('.drop'); if (d) d.classList.remove('over');
  const fs = [...e.dataTransfer.files];
  if (S.pages.length && !S.homeOpen) { if (await ask('加入檔案', '將拖入嘅 ' + fs.length + ' 個檔案加喺目前頁之後?(揀「開新檔」會關閉目前檔案)', '加入', '開新檔')) addFiles(fs, S.cur); else openFiles(fs); }
  else openFiles(fs);
});

/* 相片轉 PDF:每張相一頁 A4(按相片方向),JPEG 原樣放入 */
async function photosPdf(files) {
  const w = new PDFW.PdfW();
  for (const f of files) {
    let bm; try { bm = await createImageBitmap(f); } catch (e) { toast('「' + f.name + '」讀唔到(格式唔支援)', 4000); continue; }
    const sc = Math.min(1, 2400 / Math.max(bm.width, bm.height)), cv = document.createElement('canvas');
    cv.width = Math.round(bm.width * sc); cv.height = Math.round(bm.height * sc); const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bm, 0, 0, cv.width, cv.height);
    const jpeg = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.88))).arrayBuffer());
    const land = cv.width > cv.height, W = land ? 841.89 : 595.28, H = land ? 595.28 : 841.89, m = 18;
    const k = Math.min((W - 2 * m) / cv.width, (H - 2 * m) / cv.height), iw = cv.width * k, ih = cv.height * k;
    const id = await w.image({ w: cv.width, h: cv.height, jpeg });
    await w.page([0, 0, W, H], `q ${num(iw)} 0 0 ${num(ih)} ${num((W - iw) / 2)} ${num((H - ih) / 2)} cm /Im1 Do Q`, { images: { Im1: id } });
  }
  if (!w.pages.length) throw new Error('冇相片讀到');
  return w.bytes();
}
let blankBytes = null;
async function blankSrc() {
  let i = S.srcs.findIndex((s) => s.blank); if (i >= 0) return i;
  if (!blankBytes) { const w = new PDFW.PdfW(); await w.page([0, 0, 595.28, 841.89], ''); blankBytes = w.bytes(); }
  const s = await loadSrc(blankBytes, '空白頁'); s.blank = true; return S.srcs.push(s) - 1;
}
async function newBlankDoc() {
  if (!blankBytes) { const w = new PDFW.PdfW(); await w.page([0, 0, 595.28, 841.89], ''); blankBytes = w.bytes(); }
  await openDoc(blankBytes, '新文件.pdf', null);
}

/* ================================================================ 頁面顯示 */
const io = new IntersectionObserver((ents) => {
  for (const en of ents) { const d = en.target; d._vis = en.isIntersecting; if (en.isIntersecting) drawPage(d); else if (S.pages.length > 24 && d._rz) { const c = d.querySelector('canvas'); c.width = c.height = 0; d._rz = 0; } }
}, { root: $('#stage'), rootMargin: '800px 0px' });
function renderAll() {
  const box = $('#pages'); io.disconnect(); box.textContent = '';
  S.pages.forEach((e) => {
    const vp = vpOf(e); e.W = vp.width; e.H = vp.height;
    const d = el('div', 'pg'); d.dataset.uid = e.uid; const ly = el('div', 'ly'); ly.style.width = e.W + 'px'; ly.style.height = e.H + 'px';
    ly.addEventListener('pointerdown', onDown); ly.addEventListener('dblclick', onDbl);
    d.append(document.createElement('canvas'), ly); box.append(d); sizePage(d, e); buildLayer(ly, e); io.observe(d);
  });
  S.cur = clamp(S.cur, 0, Math.max(0, S.pages.length - 1));
  renderThumbs(); updCur(); updUI(); showFmt();
}
function sizePage(d, e) { d.style.width = e.W * S.z + 'px'; d.style.height = e.H * S.z + 'px'; d.querySelector('.ly').style.transform = `scale(${S.z})`; }
async function drawPage(d) {
  const e = entry(d.dataset.uid); if (!e) return;
  const want = S.z * (devicePixelRatio || 1); if (d._rz === want || d._busy) return;
  d._busy = true;
  try {
    const vp = vpOf(e, Math.min(want, 5000 / Math.max(e.W, e.H))), cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    await pjOf(e).render({ canvasContext: cv.getContext('2d'), viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS }).promise;
    if (d.isConnected) { d.querySelector('canvas').replaceWith(cv); d._rz = want; }
  } catch (err) { console.warn('render', err); }
  finally { d._busy = false; if (d.isConnected && d._vis && d._rz !== S.z * (devicePixelRatio || 1)) drawPage(d); }
}
const layerOf = (u) => { const d = $(`.pg[data-uid="${u}"]`); return d && d.querySelector('.ly'); };
const domOf = (o) => $(`.o[data-id="${o.id}"]`);
function buildLayer(ly, e) { ly.textContent = ''; buildFields(ly, e); for (const o of S.objs) if (o.page === e.uid) ly.append(objEl(o)); paintSense(ly, e); }
function refreshLayers() { for (const d of $$('.pg')) { const e = entry(d.dataset.uid); if (e) buildLayer(d.querySelector('.ly'), e); } }

/* ---------------- 原有欄位 */
function buildFields(ly, e) {
  const src = S.srcs[e.src], vp = vpOf(e);
  for (const a of src.annots[e.idx] || []) {
    const f = src.fields[a.fieldName]; if (!f) continue;
    const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect), x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
    const key = vk(e.src, f.name), v = getVal(e.src, f); let n;
    const fs = f.fs || clamp(h * 0.68, 6, f.multi ? 11 : 14);
    if (f.t === 'text') {
      n = document.createElement(f.multi ? 'textarea' : 'input'); if (!f.multi) { n.type = 'text'; n.setAttribute('list', 'dl-prof'); n.autocomplete = 'off'; }
      if (f.maxLen) n.maxLength = f.maxLen; n.value = v || ''; n.style.textAlign = ['left', 'center', 'right'][f.align] || 'left'; n.style.fontSize = fs + 'px'; n.style.color = f.color === '#000000' ? '' : f.color;
      if (f.comb) { const cw = w / f.comb, ls = Math.max(0, cw - fs * 0.6); n.classList.add('comb'); n.style.letterSpacing = ls + 'px'; n.style.paddingLeft = ls / 2 + 'px'; n.style.textAlign = 'left'; }
      n.oninput = () => { S.vals[key] = n.value; S.dirty = true; syncField(key, n); updUI(); };
      n.onchange = () => commit();
    } else if (f.t === 'choice') {
      n = document.createElement('select'); n.append(new Option('', ''));
      for (const o of f.opts) n.append(new Option(o.displayValue, o.exportValue));
      n.value = v || ''; n.style.fontSize = fs + 'px';
      n.onchange = () => { S.vals[key] = n.value; syncField(key, n); commit(); };
    } else {
      const w0 = f.w.find((q) => q.id === a.id) || {};
      n = el('div', 'cb' + (f.t === 'radio' ? ' rd' : '')); n.dataset.on = w0.on == null ? '' : w0.on; n.tabIndex = 0; n.setAttribute('role', f.t === 'radio' ? 'radio' : 'checkbox');
      n.style.fontSize = Math.min(w, h) * 0.85 + 'px'; paintCb(n, f, v);
      const tog = () => { if (f.ro) return; const cur = getVal(e.src, f); S.vals[key] = f.t === 'check' ? !cur : (cur === w0.on ? null : w0.on); commit(); for (const c of $$(`.f[data-k="${CSS.escape(key)}"]`)) paintCb(c, f, S.vals[key]); };
      n.onclick = tog; n.onkeydown = (ev) => { if (ev.key === ' ' || ev.key === 'Enter') { ev.preventDefault(); tog(); } };
    }
    n.classList.add('f'); n.dataset.k = key; if (f.ro) { n.classList.add('ro'); n.disabled = true; }
    n.title = f.name; Object.assign(n.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
    ly.append(n);
  }
}
function paintCb(n, f, v) { const on = f.t === 'check' ? !!v : v != null && v === n.dataset.on; n.textContent = on ? (f.t === 'radio' ? '●' : '✓') : ''; n.setAttribute('aria-checked', on); }
function syncField(key, src) { for (const c of $$(`.f[data-k="${CSS.escape(key)}"]`)) if (c !== src && 'value' in c) c.value = src.value; }

/* ---------------- 加入嘅物件 */
const mctx = document.createElement('canvas').getContext('2d');
const fontStr = (o, k = 1) => `${o.bold ? '700 ' : ''}${o.fs * k}px ${FONT}`;
function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    if (!maxW) { out.push(para); continue; }
    let line = '';
    for (const ch of para) {
      const t = line + ch;
      if (line && ctx.measureText(t).width > maxW) {
        const sp = line.lastIndexOf(' ');
        if (ch !== ' ' && sp > 0 && /^[\x21-\x7e]+$/.test(line.slice(sp + 1) + ch)) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; }
        else { out.push(line); line = ch === ' ' ? '' : ch; }
      } else line = t;
    }
    out.push(line);
  }
  return out;
}
function textLines(o) { mctx.font = fontStr(o); return wrapLines(mctx, o.text, o.box ? Math.max(4, o.w - 2) : 0); }
function fitText(o) {
  mctx.font = fontStr(o); const ls = textLines(o), lh = o.fs * 1.25;
  if (!o.box) o.w = Math.max(8, ...ls.map((l) => mctx.measureText(l).width)) + 2;
  o.h = Math.max(lh, ls.length * lh, o.box ? o.bh || 0 : 0);
}
function objEl(o) {
  const d = el('div', 'o' + (o.t === 'white' ? ' white' : '')); d.dataset.id = o.id; place(d, o);
  if (o.t === 'text') { const t = el('div', 'tx'); t.style.font = fontStr(o); t.style.lineHeight = '1.25'; t.style.color = o.color; t.style.paddingLeft = '1px'; t.textContent = textLines(o).join('\n'); d.append(t); }
  else if (o.t === 'img') { const im = new Image(); im.src = (S.imgs[o.img] || {}).url || ''; im.draggable = false; im.alt = ''; d.append(im); }
  else if (o.t !== 'white') d.append(objSvg(o));
  if (S.sel === o.id) { d.classList.add('sel'); if (!['line', 'arrow'].includes(o.t)) d.append(el('div', 'hd')); }
  return d;
}
function place(d, o) { Object.assign(d.style, { left: o.x + 'px', top: o.y + 'px', width: o.w + 'px', height: o.h + 'px' }); }
function svgEl(tag, at) { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); return e; }
function objSvg(o) {
  const s = svgEl('svg', { viewBox: `0 0 ${Math.max(o.w, 0.01)} ${Math.max(o.h, 0.01)}`, preserveAspectRatio: 'none', overflow: 'visible' });
  const st = { fill: 'none', stroke: o.color, 'stroke-width': o.lw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const rel = (p) => [p[0] - o.x, p[1] - o.y];
  if (o.t === 'check') {
    const a = o.w, w = { ...st, 'stroke-width': a * 0.13 };
    if (o.mark === 'v') s.append(svgEl('path', { ...w, d: `M${a * 0.15} ${a * 0.55}L${a * 0.4} ${a * 0.8}L${a * 0.85} ${a * 0.2}` }));
    else if (o.mark === 'x') s.append(svgEl('path', { ...w, d: `M${a * 0.2} ${a * 0.2}L${a * 0.8} ${a * 0.8}M${a * 0.8} ${a * 0.2}L${a * 0.2} ${a * 0.8}` }));
    else s.append(svgEl('circle', { cx: a / 2, cy: a / 2, r: a * 0.3, fill: o.color }));
  } else if (o.t === 'ink') {
    s.append(svgEl('polyline', { ...st, points: o.pts.map((p) => rel(p).join(',')).join(' '), ...(o.hl ? { 'stroke-opacity': 0.4, 'stroke-linecap': 'butt' } : {}) }));
    if (o.hl) s.style.mixBlendMode = 'multiply';
  } else if (o.t === 'rect') s.append(svgEl('rect', { ...st, x: 0, y: 0, width: o.w, height: o.h, 'stroke-linejoin': 'miter' }));
  else if (o.t === 'ellipse') s.append(svgEl('ellipse', { ...st, cx: o.w / 2, cy: o.h / 2, rx: o.w / 2, ry: o.h / 2 }));
  else if (o.t === 'line' || o.t === 'arrow') {
    const [a, b] = o.pts.map(rel); s.append(svgEl('line', { ...st, x1: a[0], y1: a[1], x2: b[0], y2: b[1] }));
    if (o.t === 'arrow') { const hd = arrowHead(o.pts[0], o.pts[1], o.lw).map(rel); s.append(svgEl('polygon', { points: hd.map((p) => p.join(',')).join(' '), fill: o.color })); }
  }
  return s;
}
function arrowHead(a, b, lw) {
  const L = Math.max(8, lw * 4.5), ang = Math.atan2(b[1] - a[1], b[0] - a[0]), sp = 0.45;
  return [b, [b[0] - L * Math.cos(ang - sp), b[1] - L * Math.sin(ang - sp)], [b[0] - L * Math.cos(ang + sp), b[1] - L * Math.sin(ang + sp)]];
}
function bboxPts(o) {
  const pad = o.t === 'ink' ? o.lw / 2 : 0, xs = o.pts.map((p) => p[0]), ys = o.pts.map((p) => p[1]);
  o.x = Math.min(...xs) - pad; o.y = Math.min(...ys) - pad; o.w = Math.max(2, Math.max(...xs) - Math.min(...xs) + 2 * pad); o.h = Math.max(2, Math.max(...ys) - Math.min(...ys) + 2 * pad);
}
function redrawObj(o) { const d = domOf(o); if (d) d.replaceWith(objEl(o)); }
function addObj(o, sel = true) {
  o.id = uid(); S.objs.push(o); const ly = layerOf(o.page); if (ly) ly.append(objEl(o));
  if (sel) select(o.id); commit(); return o;
}
function delObj(id) { S.objs = S.objs.filter((o) => o.id !== id); const d = $(`.o[data-id="${id}"]`); if (d) d.remove(); if (S.sel === id) S.sel = null; showFmt(); commit(); }
const objById = (id) => S.objs.find((o) => o.id === id);
function select(id) {
  if (S.sel === id) return; const prev = S.sel && objById(S.sel); S.sel = id;
  if (prev) redrawObj(prev); const o = id && objById(id); if (o) redrawObj(o); showFmt();
}

/* ================================================================ 工具同滑鼠 / 觸控 */
function setTool(t) {
  finishEdit(); S.tool = t; for (const b of $$('.tool[data-tool]')) b.classList.toggle('on', b.dataset.tool === t || (t === 'pen' && b.dataset.tool === 'pen') || (t === 'shape' && b.dataset.tool === 'shape'));
  const draw = !['select'].includes(t);
  for (const ly of $$('.ly')) ly.classList.toggle('draw', ['pen', 'white', 'shape'].includes(t));
  $('#stage').classList.toggle('nofields', ['pen', 'white', 'shape'].includes(t));
  if (draw) select(null); showFmt(); senseSoon();
  if (t === 'text' && S.def.sense) { const e = S.pages[S.cur]; if (e) cellsOf(e); }
}
const style = document.createElement('style'); style.textContent = '.stage.nofields .f{pointer-events:none}'; document.head.append(style);
function ptOf(ev, ly) { const r = ly.getBoundingClientRect(); return { x: (ev.clientX - r.left) / S.z, y: (ev.clientY - r.top) / S.z }; }
const pageOfLy = (ly) => entry(ly.parentElement.dataset.uid);
function today(fmt = S.def.dfmt) {
  const d = new Date(), Y = d.getFullYear(), M = d.getMonth() + 1, D = d.getDate(), p = (n) => String(n).padStart(2, '0');
  return { 'YYYY-MM-DD': `${Y}-${p(M)}-${p(D)}`, 'DD/MM/YYYY': `${p(D)}/${p(M)}/${Y}`, 'YYYY年M月D日': `${Y}年${M}月${D}日`, 'YYYYMMDD': `${Y}${p(M)}${p(D)}` }[fmt] || `${Y}-${p(M)}-${p(D)}`;
}
function newText(e, x, y, text, box) { const o = { t: 'text', page: e.uid, x, y, w: box ? box.w : 10, h: 10, text, fs: S.def.fs, color: S.def.color, bold: S.def.bold, box: !!box, bh: box ? box.h : 0 }; fitText(o); if (!box) o.y = y - o.h / 2; return o; }

function onDown(ev) {
  if (ev.button > 0) return;
  const ly = ev.currentTarget, e = pageOfLy(ly), p = ptOf(ev, ly), t = S.tool;
  setCur(S.pages.indexOf(e));
  if (S.edit && ev.target.closest('textarea') && ev.target.closest('.o')) return;
  finishEdit();
  const oEl = ev.target.closest('.o'), onField = ev.target.closest('.f');
  if (t === 'select') {
    if (onField) { select(null); return; }
    if (!oEl) { select(null); return; }
    const o = objById(oEl.dataset.id); if (!o) return; select(o.id); ev.preventDefault();
    drag(ev, ly, o, ev.target.closest('.hd') ? 'size' : 'move'); return;
  }
  if (onField && (t === 'text' || t === 'check' || t === 'date')) return;
  if (oEl && (t === 'text' || t === 'check' || t === 'date')) { const o = objById(oEl.dataset.id); setTool('select'); select(o.id); drag(ev, ly, o, 'move'); ev.preventDefault(); return; }
  ev.preventDefault();
  if (t === 'check') { const s = S.def.csize || 14; addObj({ t: 'check', page: e.uid, x: p.x - s / 2, y: p.y - s / 2, w: s, h: s, mark: S.def.mark, color: S.def.ccolor }, false); return; }
  if (t === 'date') { const o = addObj(newText(e, p.x, p.y, today())); setTool('select'); select(o.id); return; }
  if (t === 'text' && S.def.sense) { const c = nearCell(e, p); if (c) {
    if (ev.pointerType === 'mouse') { openCell(e, c); return; }
    /* 觸控:放手先開(拖動 = 捲頁,唔開) */
    const x0 = ev.clientX, y0 = ev.clientY, done = (e2) => { ly.removeEventListener('pointerup', done); ly.removeEventListener('pointercancel', done); if (e2.type === 'pointerup' && Math.hypot(e2.clientX - x0, e2.clientY - y0) < 10) openCell(e, c); };
    ly.addEventListener('pointerup', done); ly.addEventListener('pointercancel', done); return; } }
  if (t === 'pen') { ink(ev, ly, e, p); return; }
  rubber(ev, ly, e, p);
}
function onDbl(ev) { const oEl = ev.target.closest('.o'); if (!oEl || S.tool !== 'select') return; const o = objById(oEl.dataset.id); if (o && o.t === 'text') editText(o); }
function rubber(ev, ly, e, p0) {
  const t = S.tool, shp = S.def.shape, box = el('div', 'o'); box.style.outline = '1.5px dashed ' + (t === 'white' ? '#888' : '#1f5fbf'); if (t === 'white') box.style.background = '#fff';
  ly.append(box); ly.setPointerCapture(ev.pointerId); let p1 = p0;
  const mv = (e2) => { p1 = ptOf(e2, ly); Object.assign(box.style, { left: Math.min(p0.x, p1.x) + 'px', top: Math.min(p0.y, p1.y) + 'px', width: Math.abs(p1.x - p0.x) + 'px', height: Math.abs(p1.y - p0.y) + 'px' }); };
  const up = () => {
    ly.removeEventListener('pointermove', mv); ly.removeEventListener('pointerup', up); ly.removeEventListener('pointercancel', up); box.remove();
    const x = Math.min(p0.x, p1.x), y = Math.min(p0.y, p1.y), w = Math.abs(p1.x - p0.x), h = Math.abs(p1.y - p0.y), small = w < 6 && h < 6;
    if (t === 'text') { const o = addObj(small ? newText(e, p0.x, p0.y, '') : newText(e, x, y, '', { w: Math.max(w, 30), h })); setTool('select'); select(o.id); editText(o); return; }
    if (small) return;
    if (t === 'white') { addObj({ t: 'white', page: e.uid, x, y, w, h }); setTool('select'); return; }
    if (t === 'shape') {
      const base = { page: e.uid, color: S.def.scolor, lw: S.def.slw };
      if (shp === 'line' || shp === 'arrow') { const o = { ...base, t: shp, pts: [[p0.x, p0.y], [p1.x, p1.y]] }; bboxPts(o); addObj(o); }
      else addObj({ ...base, t: shp, x, y, w, h });
      setTool('select');
    }
  };
  ly.addEventListener('pointermove', mv); ly.addEventListener('pointerup', up); ly.addEventListener('pointercancel', up);
}
function ink(ev, ly, e, p0) {
  const hl = S.def.pen === 'hl', color = hl ? S.def.hcolor : S.def.pcolor, lw = hl ? S.def.hlw : S.def.plw, pts = [[p0.x, p0.y]];
  const s = svgEl('svg', { style: `position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;${hl ? 'mix-blend-mode:multiply' : ''}`, viewBox: `0 0 ${pageOfLy(ly).W} ${pageOfLy(ly).H}` });
  const pl = svgEl('polyline', { fill: 'none', stroke: color, 'stroke-width': lw, 'stroke-linecap': hl ? 'butt' : 'round', 'stroke-linejoin': 'round', 'stroke-opacity': hl ? 0.4 : 1 });
  s.append(pl); ly.append(s); ly.setPointerCapture(ev.pointerId);
  const mv = (e2) => { const evs = e2.getCoalescedEvents ? e2.getCoalescedEvents() : [e2]; for (const c of evs) { const q = ptOf(c, ly), l = pts[pts.length - 1]; if (Math.hypot(q.x - l[0], q.y - l[1]) > 0.7) pts.push([q.x, q.y]); } pl.setAttribute('points', pts.map((q) => q.join(',')).join(' ')); };
  const up = () => {
    ly.removeEventListener('pointermove', mv); ly.removeEventListener('pointerup', up); ly.removeEventListener('pointercancel', up); s.remove();
    if (pts.length === 1) pts.push([p0.x + 0.5, p0.y + 0.5]);
    const o = { t: 'ink', page: e.uid, pts: pts.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]), color, lw, hl }; bboxPts(o); addObj(o, false);
  };
  ly.addEventListener('pointermove', mv); ly.addEventListener('pointerup', up); ly.addEventListener('pointercancel', up);
}
function drag(ev, ly, o, mode) {
  const p0 = ptOf(ev, ly), s0 = JSON.parse(JSON.stringify(o)), d = domOf(o); let moved = false;
  ly.setPointerCapture(ev.pointerId);
  const mv = (e2) => {
    const p = ptOf(e2, ly), dx = p.x - p0.x, dy = p.y - p0.y; if (!moved && Math.hypot(dx, dy) < 1.5) return; moved = true;
    if (mode === 'move') { o.x = s0.x + dx; o.y = s0.y + dy; if (o.pts) o.pts = s0.pts.map((q) => [q[0] + dx, q[1] + dy]); }
    else {
      let w = Math.max(4, s0.w + dx), h = Math.max(4, s0.h + dy);
      if (o.t === 'img' || o.t === 'check') { const k = Math.max(w / s0.w, h / s0.h); w = s0.w * k; h = s0.h * k; }
      if (o.t === 'text') { if (o.box) { o.w = Math.max(20, w); o.bh = h; fitText(o); } else { o.fs = clamp(s0.fs * (w / s0.w), 4, 200); fitText(o); } }
      else { if (o.pts) { const sx = w / s0.w, sy = h / s0.h; o.pts = s0.pts.map((q) => [s0.x + (q[0] - s0.x) * sx, s0.y + (q[1] - s0.y) * sy]); } o.w = w; o.h = h; }
    }
    const nd = objEl(o); const cur = domOf(o); if (cur) cur.replaceWith(nd);
  };
  const up = () => { ly.removeEventListener('pointermove', mv); ly.removeEventListener('pointerup', up); ly.removeEventListener('pointercancel', up); if (moved) { if (o.t === 'text') S.def.fs = o.fs; commit(); showFmt(); } };
  void d; ly.addEventListener('pointermove', mv); ly.addEventListener('pointerup', up); ly.addEventListener('pointercancel', up);
}
function editText(o) {
  const d = domOf(o); if (!d) return; finishEdit(); S.edit = o.id;
  const ta = document.createElement('textarea'); if (o.box) ta.classList.add('wrap');
  ta.value = o.text; ta.style.font = fontStr(o); ta.style.lineHeight = '1.25'; ta.style.color = o.color; ta.style.paddingLeft = '1px'; ta.spellcheck = false;
  const tx = d.querySelector('.tx'); if (tx) tx.style.visibility = 'hidden'; d.append(ta);
  ta.oninput = () => {
    o.text = ta.value; mctx.font = fontStr(o); const pw = o.w; fitText(o);
    if (o.fit && !o.box) { while (o.w > o.fit && o.fs > 5) { o.fs -= 0.5; fitText(o); } ta.style.font = fontStr(o); }
    if (!o.box) o.w = Math.max(o.w, 40); place(d, o); void pw;
  };
  ta.onkeydown = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); finishEdit(); }
    else if (o.cell && (e.key === 'Tab' || (e.key === 'Enter' && !o.box && !e.shiftKey && !e.isComposing))) { e.preventDefault(); const from = o; finishEdit(); nextCell(from, e.key === 'Tab' && e.shiftKey ? -1 : 1); }
    e.stopPropagation();
  };
  ta.onblur = () => setTimeout(() => { if (S.edit === o.id && document.activeElement !== ta) finishEdit(); }, 0);
  if (!o.box) o.w = Math.max(o.w, 40), place(d, o);
  const foc = () => { if (S.edit === o.id && document.activeElement !== ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } };
  if (document.activeElement && document.activeElement !== ta && document.activeElement.blur) document.activeElement.blur();
  foc(); setTimeout(foc, 0);
}
function finishEdit() {
  if (!S.edit) return; const o = objById(S.edit); S.edit = null; if (!o) return;
  if (!o.text.trim()) { S.objs = S.objs.filter((x) => x.id !== o.id); const d = domOf(o); if (d) d.remove(); if (S.sel === o.id) S.sel = null; showFmt(); commit(); return; }
  fitText(o); redrawObj(o); commit();
}

/* ================================================================ 感應格仔(文字工具):自動搵底線、空格、剔選框 */
const TOUCH = matchMedia('(pointer: coarse)').matches;
const DSC = 200 / 72;   // 偵測解像度 200 dpi(同主版一樣)
let senseQ = Promise.resolve(), senseT = 0;
const cellKey = (e) => `${e.src}:${e.idx}:${e.rot}`;
/* 回傳已計好嘅格仔(畫面座標);未計就喺背景計,計完自動更新提示 */
function cellsOf(e) {
  const src = S.srcs[e.src]; if (!src || !window.DETECT) return [];
  src.cells = src.cells || {}; const k = cellKey(e), c = src.cells[k];
  if (Array.isArray(c)) return c; if (c) return [];
  src.cells[k] = senseQ = senseQ.then(() => scanCells(e)).then((cs) => { src.cells[k] = cs; senseSoon(); }, (err) => { console.warn('偵測格仔失敗', err); src.cells[k] = []; });
  return [];
}
async function scanCells(e) {
  await tick(); const vp1 = vpOf(e), sc = Math.min(DSC, 2400 / Math.max(vp1.width, vp1.height)), vp = vpOf(e, sc);
  const cv = document.createElement('canvas'), W = cv.width = Math.round(vp.width), H = cv.height = Math.round(vp.height), cx = cv.getContext('2d', { willReadFrequently: true });
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, W, H);
  await pjOf(e).render({ canvasContext: cx, viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE }).promise;
  const id = cx.getImageData(0, 0, W, H).data, g = new Uint8Array(W * H); cv.width = cv.height = 0;
  for (let p = 0, q = 0; p < g.length; p++, q += 4) g[p] = (id[q] * 299 + id[q + 1] * 587 + id[q + 2] * 114) / 1000;
  await tick();
  const raw = DETECT.detect(g, W, H, { cells: true, ul: true, cb: true, minUl: 50 }, sc / DSC), k = vp1.width / W;
  /* 原有 PDF 欄位已經有輸入格:避開 */
  const fr = (S.srcs[e.src].annots[e.idx] || []).map((a) => { const [x1, y1, x2, y2] = vp1.convertToViewportRectangle(a.rect); return { x0: Math.min(x1, x2), y0: Math.min(y1, y2), x1: Math.max(x1, x2), y1: Math.max(y1, y2) }; });
  return raw.map((c, i) => ({ i, kind: c.kind, ul: c.source === 'underline', multi: !!c.multiline, x0: c.x0 * k, y0: c.y0 * k, x1: c.x1 * k, y1: c.y1 * k }))
    .filter((c) => !fr.some((f) => ovl(c, f) > 0.3));
}
const ovl = (a, b) => { const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); return w <= 0 || h <= 0 ? 0 : (w * h) / ((a.x1 - a.x0) * (a.y1 - a.y0)); };
/* 格仔入面已經有文字/剔號 = 已填 */
const cellUsed = (e, c) => S.objs.some((o) => o.page === e.uid && (o.t === 'text' || o.t === 'check') && o.x + o.w / 2 > c.x0 && o.x + o.w / 2 < c.x1 && o.y + o.h / 2 > c.y0 - 2 && o.y + o.h / 2 < c.y1 + 2);
const freeCells = (e) => cellsOf(e).filter((c) => !cellUsed(e, c));
function nearCell(e, p) {
  const M = (TOUCH ? 16 : 10) / S.z; let best = null, bd = 1e9;
  for (const c of freeCells(e)) {
    const dx = Math.max(c.x0 - p.x, 0, p.x - c.x1), dy = Math.max(c.y0 - p.y, 0, p.y - c.y1), d = Math.hypot(dx, dy); if (d > M) continue;
    const sc = d === 0 ? (c.x1 - c.x0) * (c.y1 - c.y0) / 1e6 : d + 1;   // 喺格入面:揀最細嗰格;格外:揀最近
    if (sc < bd) { bd = sc; best = c; }
  }
  return best;
}
const senseOn = () => S.tool === 'text' && S.def.sense && !S.edit;
function paintSense(ly, e) {
  let box = ly.querySelector(':scope > .sx'); if (box) box.remove();
  if (!senseOn()) return;
  const list = TOUCH ? freeCells(e) : (S.hov && S.hov.u === e.uid ? [S.hov.c] : []); if (!list.length) return;
  box = el('div', 'sx' + (TOUCH ? ' all' : ''));
  for (const c of list) { const i = el('i'); Object.assign(i.style, { left: c.x0 + 'px', top: c.y0 + 'px', width: c.x1 - c.x0 + 'px', height: c.y1 - c.y0 + 'px' }); box.append(i); }
  ly.append(box);
}
function senseSoon() { cancelAnimationFrame(senseT); senseT = requestAnimationFrame(() => { for (const d of $$('.pg')) { const e = entry(d.dataset.uid); if (e) paintSense(d.querySelector('.ly'), e); } }); }
/* 電腦:滑鼠行近先顯示 */
$('#pages').addEventListener('pointermove', (ev) => {
  if (ev.pointerType !== 'mouse' || ev.buttons) return; const ly = ev.target.closest && ev.target.closest('.ly');
  let hov = null;
  if (ly && senseOn() && !ev.target.closest('.o') && !ev.target.closest('.f')) { const e = pageOfLy(ly), c = nearCell(e, ptOf(ev, ly)); if (c) hov = { u: e.uid, c }; if (ly) ly.style.cursor = c ? 'text' : ''; }
  const old = S.hov; if ((old && old.c) === (hov && hov.c)) return; S.hov = hov;
  for (const u of new Set([old && old.u, hov && hov.u])) { if (!u) continue; const l2 = layerOf(u), e2 = entry(u); if (l2 && e2) paintSense(l2, e2); }
});
/* 撳中格仔:剔選框 = 剔;其他 = 喺格入面打字 */
function openCell(e, c) {
  S.hov = null; const w = c.x1 - c.x0, h = c.y1 - c.y0;
  if (c.kind === 'check') { const s = Math.min(w, h); addObj({ t: 'check', page: e.uid, x: c.x0 + (w - s) / 2, y: c.y0 + (h - s) / 2, w: s, h: s, mark: S.def.mark, color: S.def.ccolor }, false); senseSoon(); return; }
  const cell = e.uid + '#' + c.i; let o;
  if (c.multi) { o = { t: 'text', page: e.uid, x: c.x0 + 2, y: c.y0 + 2, w: Math.max(20, w - 4), h: 10, text: '', fs: Math.min(S.def.fs, 11), color: S.def.color, bold: S.def.bold, box: true, bh: Math.max(10, h - 4), cell }; fitText(o); }
  else {
    o = { t: 'text', page: e.uid, x: c.x0 + 2, y: 0, w: 10, h: 10, text: '', fs: clamp(h * (c.ul ? 0.9 : 0.7), 6, Math.min(12, S.def.fs)), color: S.def.color, bold: S.def.bold, box: false, bh: 0, cell, fit: Math.max(20, w - 4) }; fitText(o);
    o.y = c.ul ? c.y1 - o.h : c.y0 + (h - o.h) / 2;
  }
  o = addObj(o); select(o.id); editText(o);
}
/* Tab / Enter:跳去下一格(跨頁),Shift+Tab 返上一格 */
async function nextCell(from, dir) {
  const [u, ci] = String(from.cell).split('#'), pi = S.pages.findIndex((e) => e.uid === u); if (pi < 0) return;
  for (let k = pi; k >= 0 && k < S.pages.length; k += dir) {
    const e = S.pages[k]; let cs = cellsOf(e);
    if (!Array.isArray(S.srcs[e.src].cells[cellKey(e)])) { await S.srcs[e.src].cells[cellKey(e)]; cs = cellsOf(e); }
    cs = cs.filter((c) => c.kind !== 'check'); if (dir < 0) cs = cs.slice().reverse();
    let start = 0; if (k === pi) { const j = cs.findIndex((c) => String(c.i) === ci); start = j < 0 ? cs.length : j + 1; }
    const c = cs.slice(start).find((x) => !cellUsed(e, x)); if (!c) continue;
    if (k !== S.cur) goPage(k, true);
    if (S.tool !== 'text') setTool('text');
    openCell(e, c); return;
  }
}

/* ================================================================ 格式列 */
const COLORS = { text: ['#1a1a1a', '#1f3fbf', '#c0392b', '#1f8a4c'], hl: ['#ffe600', '#7cf06a', '#ff9de0', '#7fd6ff'] };
function showFmt() {
  const bar = $('#fmt'); bar.textContent = ''; const o = S.sel && objById(S.sel), t = S.tool;
  const sw = (cols, cur, fn) => { for (const c of cols) { const b = el('button', 'sw' + (c === cur ? ' on' : '')); b.type = 'button'; b.style.background = c; b.title = c; b.onclick = () => fn(c); bar.append(b); } };
  const numIn = (label, v, min, max, step, fn) => { bar.append(el('span', 'lb', label)); const i = el('input'); i.type = 'number'; i.min = min; i.max = max; i.step = step; i.value = Math.round(v * 10) / 10; i.onchange = () => fn(clamp(+i.value || min, min, max)); bar.append(i); };
  const seg = (items, cur, fn) => { const g = el('span', 'seg'); for (const [k, lab, tip] of items) { const b = el('button', k === cur ? 'on' : '', lab); b.type = 'button'; if (tip) b.title = tip; b.onclick = () => fn(k); g.append(b); } bar.append(g); };
  const upd = (fn) => (v) => { fn(v); saveDef(); if (o) { if (o.t === 'text') fitText(o); redrawObj(o); commit(); } showFmt(); };
  const del = () => { const b = btn('刪除', '', () => delObj(o.id)); b.style.marginLeft = 'auto'; b.style.color = 'var(--danger)'; bar.append(b); };
  if (o) {
    if (o.t === 'text') {
      sw(COLORS.text, o.color, upd((c) => { o.color = S.def.color = c; }));
      numIn('大細', o.fs, 4, 200, 1, upd((v) => { o.fs = S.def.fs = v; }));
      seg([['b', 'B', '粗體']], o.bold ? 'b' : '', upd(() => { o.bold = S.def.bold = !o.bold; }));
      const prof = lsGet('nxl-prof', []);
      if (prof.length) { const s = el('select'); s.append(new Option('常用資料…', '')); for (const p of prof) s.append(new Option(p.label + ':' + p.value, p.value)); s.onchange = () => { if (s.value) { o.text = o.text ? o.text + s.value : s.value; fitText(o); redrawObj(o); commit(); } s.value = ''; }; bar.append(s); }
      bar.append(btn('改文字', '', () => editText(o)));
    } else if (o.t === 'check') {
      seg([['v', '✓'], ['x', '✗'], ['dot', '●']], o.mark, upd((m) => { o.mark = S.def.mark = m; }));
      sw(COLORS.text, o.color, upd((c) => { o.color = S.def.ccolor = c; }));
      numIn('大細', o.w, 6, 80, 1, upd((v) => { const c = [o.x + o.w / 2, o.y + o.h / 2]; o.w = o.h = S.def.csize = v; o.x = c[0] - v / 2; o.y = c[1] - v / 2; }));
    } else if (o.t === 'ink') {
      sw(o.hl ? COLORS.hl : COLORS.text, o.color, upd((c) => { o.color = c; if (o.hl) S.def.hcolor = c; else S.def.pcolor = c; }));
      numIn('粗幼', o.lw, 0.5, 40, 0.5, upd((v) => { o.lw = v; bboxPts(o); }));
    } else if (['rect', 'ellipse', 'line', 'arrow'].includes(o.t)) {
      sw(COLORS.text, o.color, upd((c) => { o.color = S.def.scolor = c; }));
      numIn('粗幼', o.lw, 0.25, 20, 0.25, upd((v) => { o.lw = S.def.slw = v; }));
    } else if (o.t === 'white') bar.append(el('span', 'lb', '白色修正:可以喺上面再加文字。注意:下面原有內容只係蓋住,唔係真正刪除。'));
    else if (o.t === 'img') bar.append(el('span', 'lb', '拖角位可以改大細(保持比例)'));
    del(); bar.hidden = false; return;
  }
  if (t === 'check') { bar.append(el('span', 'lb', '剔號款式')); seg([['v', '✓'], ['x', '✗'], ['dot', '●']], S.def.mark, upd((m) => { S.def.mark = m; })); sw(COLORS.text, S.def.ccolor, upd((c) => { S.def.ccolor = c; })); bar.hidden = false; return; }
  if (t === 'pen') {
    seg([['pen', '手寫筆'], ['hl', '螢光筆']], S.def.pen, upd((m) => { S.def.pen = m; }));
    if (S.def.pen === 'hl') { sw(COLORS.hl, S.def.hcolor, upd((c) => { S.def.hcolor = c; })); numIn('粗幼', S.def.hlw, 2, 40, 1, upd((v) => { S.def.hlw = v; })); }
    else { sw(COLORS.text, S.def.pcolor, upd((c) => { S.def.pcolor = c; })); numIn('粗幼', S.def.plw, 0.5, 10, 0.5, upd((v) => { S.def.plw = v; })); }
    bar.append(el('span', 'lb', '· 撳「選擇」(或 Esc)停筆')); bar.hidden = false; return;
  }
  if (t === 'shape') { seg([['rect', '▭', '方框'], ['ellipse', '◯', '圓圈'], ['arrow', '➜', '箭咀'], ['line', '╱', '直線']], S.def.shape, upd((m) => { S.def.shape = m; })); sw(COLORS.text, S.def.scolor, upd((c) => { S.def.scolor = c; })); bar.append(el('span', 'lb', '· 喺頁面拖出圖形')); bar.hidden = false; return; }
  if (t === 'date') {
    bar.append(el('span', 'lb', '日期格式')); const s = el('select'); for (const f of ['YYYY-MM-DD', 'DD/MM/YYYY', 'YYYY年M月D日']) { const op = new Option(today(f), f); s.append(op); } s.value = S.def.dfmt; s.onchange = () => { S.def.dfmt = s.value; saveDef(); }; bar.append(s, el('span', 'lb', '· 撳頁面放置')); bar.hidden = false; return;
  }
  if (t === 'text') { bar.append(el('span', 'lb', S.def.sense ? '藍色虛線格 = 撳一下直接填(Tab 跳下一格);其他位置撳一下打字,拖框 = 多行' : '撳一下打字;拖一個框 = 多行文字方塊;撳到原有欄位就直接填')); bar.hidden = false; return; }
  if (t === 'white') { bar.append(el('span', 'lb', '拖一個範圍蓋住原有內容(只係蓋住,唔係真正刪除)')); bar.hidden = false; return; }
  bar.hidden = true;
}

/* 工具列 */
for (const b of $$('.tool[data-tool]')) {
  b.onclick = () => {
    if (!S.pages.length) return; const t = b.dataset.tool;
    if (t === 'insert') { menu(b, [
      { label: '簽名', sub: '畫一個或者用之前儲存嘅', fn: sigDlg },
      { label: '圖章', sub: '已批核、已收、副本…', fn: stampDlg },
      { label: '圖片', sub: '由檔案揀', fn: () => $('#f-img').click() },
      { label: '相機', sub: '影相放入頁面', fn: () => $('#f-cam').click() }]); return; }
    if (t === 'text' && S.tool === 'text') { menu(b, [{ label: '感應格仔:' + (S.def.sense ? '開' : '閂'), sub: S.def.sense ? '行近底線/空格自動對齊(撳一下閂)' : '撳一下開:行近底線/空格自動對齊',
      fn: () => { S.def.sense = !S.def.sense; saveDef(); senseSoon(); if (S.def.sense) { const e = S.pages[S.cur]; if (e) cellsOf(e); } showFmt(); toast('感應格仔:' + (S.def.sense ? '開' : '閂')); } }]); return; }
    if (t === 'pen' && S.tool !== 'pen') { setTool('pen'); return; }
    if (t === 'pen') { menu(b, [{ label: '手寫筆', fn: () => { S.def.pen = 'pen'; saveDef(); showFmt(); } }, { label: '螢光筆', fn: () => { S.def.pen = 'hl'; saveDef(); showFmt(); } }]); return; }
    if (t === 'shape' && S.tool === 'shape') { menu(b, [['rect', '方框'], ['ellipse', '圓圈'], ['arrow', '箭咀'], ['line', '直線']].map(([k, l]) => ({ label: l, fn: () => { S.def.shape = k; saveDef(); showFmt(); } }))); return; }
    setTool(t);
  };
}

/* ================================================================ 簽名、圖章、圖片 */
function visibleCenter(e) {
  const d = $(`.pg[data-uid="${e.uid}"]`), st = $('#stage').getBoundingClientRect(), r = d.getBoundingClientRect();
  const x0 = Math.max(r.left, st.left), x1 = Math.min(r.right, st.right), y0 = Math.max(r.top, st.top), y1 = Math.min(r.bottom, st.bottom);
  if (x1 <= x0 || y1 <= y0) return { x: e.W / 2, y: e.H / 2 };
  return { x: ((x0 + x1) / 2 - r.left) / S.z, y: ((y0 + y1) / 2 - r.top) / S.z };
}
async function placeImage(url, kind) {
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('圖片讀唔到')); i.src = url; });
  const id = uid(); S.imgs[id] = { url, w: im.naturalWidth, h: im.naturalHeight };
  const e = S.pages[S.cur]; if (!e) return; const c = visibleCenter(e);
  let w = kind === 'sig' ? 150 : kind === 'stamp' ? 130 : Math.min(220, e.W * 0.5); let h = w * im.naturalHeight / im.naturalWidth;
  if (h > e.H * 0.6) { h = e.H * 0.6; w = h * im.naturalWidth / im.naturalHeight; }
  let x = c.x - w / 2, y = c.y - h / 2;
  while (S.objs.some((o) => o.page === e.uid && o.w && Math.abs(o.x + o.w / 2 - x - w / 2) < 12 && Math.abs(o.y + (o.h || 0) / 2 - y - h / 2) < 12)) { x += 24; y += 24; }
  setTool('select'); addObj({ t: 'img', page: e.uid, img: id, x, y, w, h });
  toast('拖去要放嘅位置;拖角位改大細');
}
async function fileToUrl(f, max = 2000) {
  const bm = await createImageBitmap(f), k = Math.min(1, max / Math.max(bm.width, bm.height)), cv = document.createElement('canvas');
  cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k); cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
  return /png|gif|webp/i.test(f.type) ? cv.toDataURL('image/png') : cv.toDataURL('image/jpeg', 0.9);
}
for (const id of ['#f-img', '#f-cam']) $(id).onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { await placeImage(await fileToUrl(f), 'img'); } catch (err) { toast('圖片讀唔到:' + err.message); } };
function sigDlg() {
  const { body, foot } = modal('簽名'); const sigs = lsGet('nxl-sigs', []);
  if (sigs.length) {
    body.append(el('p', 'hint', '撳一個用返之前嘅簽名:')); const box = el('div', 'sigs');
    sigs.forEach((u, i) => { const b = el('button'); b.type = 'button'; const im = new Image(); im.src = u; b.append(im); const x = el('button', 'x', '✕'); x.type = 'button'; x.title = '刪除'; x.onclick = (ev) => { ev.stopPropagation(); sigs.splice(i, 1); lsSet('nxl-sigs', sigs); sigDlg(); }; b.append(x); b.onclick = () => { closeModal(); placeImage(u, 'sig'); }; box.append(b); });
    body.append(box);
  }
  body.append(el('p', 'hint', '喺下面簽名(用滑鼠、手指或者觸控筆):'));
  const cv = el('canvas', 'sigpad'); body.append(cv); let col = '#10204a';
  const cs = el('div'); cs.style.cssText = 'display:flex;gap:8px;margin-top:8px;align-items:center';
  for (const c of ['#10204a', '#000000', '#1f3fbf']) { const b = el('button', 'sw' + (c === col ? ' on' : '')); b.type = 'button'; b.style.background = c; b.onclick = () => { col = c; for (const q of cs.querySelectorAll('.sw')) q.classList.toggle('on', q === b); }; cs.append(b); }
  body.append(cs);
  const keep = el('label'); keep.style.cssText = 'display:flex;gap:6px;align-items:center;margin-top:8px;font-size:13px'; const kc = el('input'); kc.type = 'checkbox'; kc.checked = true; keep.append(kc, document.createTextNode('儲存呢個簽名(只存喺呢部機)')); body.append(keep);
  requestAnimationFrame(() => { const r = cv.getBoundingClientRect(); cv.width = r.width * 2; cv.height = r.height * 2; });
  const ctx = cv.getContext('2d'); let drawing = false, has = false, lp = null;
  const P = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2]; };
  cv.onpointerdown = (e) => { drawing = true; cv.setPointerCapture(e.pointerId); lp = P(e); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(lp[0], lp[1], 2.5, 0, 7); ctx.fillStyle = col; ctx.fill(); has = true; };
  cv.onpointermove = (e) => { if (!drawing) return; for (const c of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) { const p = P(c); ctx.beginPath(); ctx.moveTo(lp[0], lp[1]); ctx.lineTo(p[0], p[1]); ctx.stroke(); lp = p; } };
  cv.onpointerup = cv.onpointercancel = () => { drawing = false; };
  foot.append(btn('清除', '', () => { ctx.clearRect(0, 0, cv.width, cv.height); has = false; }), btn('取消', '', closeModal), btn('使用', 'p', () => {
    if (!has) { toast('請先簽名'); return; }
    const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const pad = 6, o = document.createElement('canvas'); o.width = x1 - x0 + pad * 2; o.height = y1 - y0 + pad * 2; o.getContext('2d').drawImage(cv, x0 - pad, y0 - pad, o.width, o.height, 0, 0, o.width, o.height);
    const u = o.toDataURL('image/png'); if (kc.checked) { sigs.unshift(u); lsSet('nxl-sigs', sigs.slice(0, 8)); }
    closeModal(); placeImage(u, 'sig');
  }));
}
function stampUrl(text, sub) {
  const k = 4, fs = 22 * k, cv = document.createElement('canvas'), cx = cv.getContext('2d');
  cx.font = `700 ${fs}px ${FONT}`; const tw = cx.measureText(text).width; cx.font = `600 ${fs * 0.5}px ${FONT}`; const sw = sub ? cx.measureText(sub).width : 0;
  cv.width = Math.ceil(Math.max(tw, sw) + 36 * k); cv.height = Math.ceil(fs * (sub ? 1.95 : 1.3) + 16 * k);
  cx.strokeStyle = cx.fillStyle = '#c62828'; cx.lineWidth = 3 * k; const r = 8 * k, b = 2.5 * k, W = cv.width - 2 * b, H = cv.height - 2 * b;
  cx.beginPath(); cx.roundRect ? cx.roundRect(b, b, W, H, r) : cx.rect(b, b, W, H); cx.stroke();
  cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = `700 ${fs}px ${FONT}`; cx.fillText(text, cv.width / 2, sub ? cv.height * 0.4 : cv.height / 2);
  if (sub) { cx.font = `600 ${fs * 0.5}px ${FONT}`; cx.fillText(sub, cv.width / 2, cv.height * 0.76); }
  return cv.toDataURL('image/png');
}
function stampDlg() {
  const { body, foot } = modal('圖章'), presets = ['已批核', '已收', '已付款', '已核對', '副本', '機密', '急件', '作廢'];
  const dt = el('label'); dt.style.cssText = 'display:flex;gap:6px;align-items:center;margin-bottom:10px;font-size:13px'; const dc = el('input'); dc.type = 'checkbox'; dc.checked = lsGet('nxl-stampdate', true); dt.append(dc, document.createTextNode('加今日日期')); body.append(dt);
  const g = el('div', 'stamps'); const use = (t) => { lsSet('nxl-stampdate', dc.checked); closeModal(); placeImage(stampUrl(t, dc.checked ? today() : ''), 'stamp'); };
  for (const t of presets) { const b = el('button'); b.type = 'button'; b.textContent = t; b.style.cssText = 'color:#c62828;font-weight:700;border-color:#e8a0a0'; b.onclick = () => use(t); g.append(b); }
  body.append(g); const fg = el('label', 'fg'); fg.style.marginTop = '12px'; fg.append(el('span', '', '自訂文字')); const i = el('input'); i.placeholder = '例如:已處理'; fg.append(i); body.append(fg);
  foot.append(btn('取消', '', closeModal), btn('用自訂文字', 'p', () => { if (i.value.trim()) use(i.value.trim()); else toast('請輸入文字'); }));
}

/* ================================================================ 頁面欄 */
const thumbCache = new Map();
const tio = new IntersectionObserver((ents) => { for (const en of ents) if (en.isIntersecting) drawThumb(en.target); }, { root: $('#thumbs'), rootMargin: '300px 0px' });
function renderThumbs() {
  const box = $('#thumbs'); tio.disconnect(); box.textContent = '';
  S.pages.forEach((e, i) => {
    const th = el('div', 'th' + (S.rsel.has(e.uid) ? ' sel' : '') + (i === S.cur ? ' cur' : '')); th.dataset.uid = e.uid; th.draggable = true;
    const tw = 104, k = tw / e.W, cv = el('canvas', 'cv'); cv.style.width = tw + 'px'; cv.style.height = e.H * k + 'px'; th.append(cv, el('div', 'n', String(i + 1)));
    const mb = el('button', 'more'); mb.type = 'button'; mb.innerHTML = '<svg class="i" viewBox="0 0 24 24" style="width:14px;height:14px"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>';
    mb.onclick = (ev) => { ev.stopPropagation(); if (!S.rsel.has(e.uid)) { S.rsel.clear(); S.rsel.add(e.uid); markThumbs(); } pageMenu(mb, e); }; th.append(mb);
    th.onclick = (ev) => {
      if (ev.ctrlKey || ev.metaKey) { if (S.rsel.has(e.uid)) S.rsel.delete(e.uid); else S.rsel.add(e.uid); }
      else if (ev.shiftKey && S.rsel.size) { const a = S.pages.findIndex((p) => S.rsel.has(p.uid)); const [s0, s1] = [Math.min(a, i), Math.max(a, i)]; S.rsel.clear(); for (let j = s0; j <= s1; j++) S.rsel.add(S.pages[j].uid); }
      else { S.rsel.clear(); S.rsel.add(e.uid); goPage(i); if (innerWidth < 760) $('#rail').hidden = true; }
      markThumbs();
    };
    th.oncontextmenu = (ev) => { ev.preventDefault(); if (!S.rsel.has(e.uid)) { S.rsel.clear(); S.rsel.add(e.uid); markThumbs(); } pageMenu({ x: ev.clientX, y: ev.clientY }, e); };
    th.ondragstart = (ev) => { if (!S.rsel.has(e.uid)) { S.rsel.clear(); S.rsel.add(e.uid); markThumbs(); } ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/x-nxpage', e.uid); };
    th.ondragover = (ev) => { if (![...ev.dataTransfer.types].includes('text/x-nxpage')) return; ev.preventDefault(); ev.stopPropagation(); const r = th.getBoundingClientRect(), b = ev.clientY < r.top + r.height / 2; for (const t of $$('.th.drop-a,.th.drop-b')) t.classList.remove('drop-a', 'drop-b'); th.classList.add(b ? 'drop-b' : 'drop-a'); };
    th.ondragleave = () => th.classList.remove('drop-a', 'drop-b');
    th.ondrop = (ev) => { if (![...ev.dataTransfer.types].includes('text/x-nxpage')) return; ev.preventDefault(); ev.stopPropagation(); const after = th.classList.contains('drop-a'); th.classList.remove('drop-a', 'drop-b'); movePages([...S.rsel], e.uid, after); };
    box.append(th); tio.observe(th);
  });
}
function markThumbs() { for (const th of $$('.th')) { th.classList.toggle('sel', S.rsel.has(th.dataset.uid)); } $$('.th').forEach((th, i) => th.classList.toggle('cur', i === S.cur)); }
async function drawThumb(th) {
  const e = entry(th.dataset.uid); if (!e || th._done) return; th._done = true;
  const key = e.src + '/' + e.idx + '/' + e.rot, out = th.querySelector('canvas');
  let c = thumbCache.get(key);
  if (!c) { const vp = vpOf(e, 208 / e.W); c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height); try { await pjOf(e).render({ canvasContext: c.getContext('2d'), viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE }).promise; thumbCache.set(key, c); } catch (err) { return; } }
  out.width = c.width; out.height = c.height; out.getContext('2d').drawImage(c, 0, 0);
}
function pageMenu(at, e) {
  const n = S.rsel.size, i = S.pages.indexOf(e), sel = () => S.pages.filter((p) => S.rsel.has(p.uid));
  menu(at, [
    { label: '向右轉 90°', fn: () => rotPages(sel(), 90) }, { label: '向左轉 90°', fn: () => rotPages(sel(), 270) }, '-',
    { label: '上移', disabled: i === 0, fn: () => movePages([e.uid], S.pages[i - 1].uid, false) },
    { label: '下移', disabled: i === S.pages.length - 1, fn: () => movePages([e.uid], S.pages[i + 1].uid, true) },
    { label: n > 1 ? `複製已選 ${n} 頁` : '複製呢頁', fn: () => dupPages(sel()) },
    { label: '之後插入空白頁', fn: () => insertBlank(i) },
    { label: n > 1 ? `匯出已選 ${n} 頁…` : '匯出呢頁…', sub: '另存做新 PDF(即係分割)', fn: () => exportPages(sel()) }, '-',
    { label: n > 1 ? `刪除已選 ${n} 頁` : '刪除呢頁', fn: () => delPages(sel()) },
  ]);
}
function keepScroll(fn) { const u = S.pages[S.cur] && S.pages[S.cur].uid; fn(); renderAll(); const i = S.pages.findIndex((p) => p.uid === u); if (i >= 0) goPage(i, true); }
function rotPages(list, deg) {
  keepScroll(() => {
    for (const e of list) {
      const W = e.W, H = e.H; e.rot = (e.rot + deg) % 360;
      const map = deg === 90 ? (x, y) => [H - y, x] : (x, y) => [y, W - x];
      for (const o of S.objs.filter((q) => q.page === e.uid)) {
        if (o.pts) { o.pts = o.pts.map((q) => map(q[0], q[1])); bboxPts(o); }
        else { const c = map(o.x + o.w / 2, o.y + o.h / 2); o.x = c[0] - o.w / 2; o.y = c[1] - o.h / 2; }
      }
    }
  });
  commit();
}
function movePages(uids, target, after) {
  if (uids.includes(target)) return;
  keepScroll(() => { const mv = S.pages.filter((p) => uids.includes(p.uid)), rest = S.pages.filter((p) => !uids.includes(p.uid)); let k = rest.findIndex((p) => p.uid === target); if (after) k++; rest.splice(k, 0, ...mv); S.pages = rest; });
  commit();
}
function dupPages(list) {
  keepScroll(() => {
    const last = S.pages.indexOf(list[list.length - 1]), add = [];
    for (const e of list) { const n = { uid: uid(), src: e.src, idx: e.idx, rot: e.rot }; add.push(n); for (const o of S.objs.filter((q) => q.page === e.uid)) S.objs.push({ ...JSON.parse(JSON.stringify(o)), id: uid(), page: n.uid }); }
    S.pages.splice(last + 1, 0, ...add);
  });
  commit(); toast('已複製 ' + list.length + ' 頁(原有欄位會同原頁一齊更新)');
}
async function insertBlank(i) { const si = await blankSrc(); keepScroll(() => { S.pages.splice(i + 1, 0, { uid: uid(), src: si, idx: 0, rot: 0 }); }); commit(); goPage(i + 1); }
async function delPages(list) {
  if (list.length >= S.pages.length) { toast('最少要留一頁'); return; }
  if (!(await ask('刪除頁面', `確定刪除 ${list.length} 頁?(可以用「復原」還原)`, '刪除'))) return;
  const ids = new Set(list.map((e) => e.uid)); keepScroll(() => { S.pages = S.pages.filter((p) => !ids.has(p.uid)); S.objs = S.objs.filter((o) => !ids.has(o.page)); S.rsel.clear(); });
  commit();
}
async function exportPages(list) {
  const b = await withBusy('匯出頁面…', () => buildPdf({ only: list })); if (!b) return;
  await saveAs(b, baseName() + '_第' + list.map((e) => S.pages.indexOf(e) + 1).join(',').slice(0, 40) + '頁.pdf');
}
$('#r-add').onclick = () => $('#f-add').click();
$('#r-blank').onclick = () => S.pages.length && insertBlank(S.cur);
$('#b-rail').onclick = () => { $('#rail').hidden = !$('#rail').hidden; };
if (innerWidth < 760) $('#rail').hidden = true;

/* ================================================================ 縮放、捲動 */
function setZoom(z, keep = true) {
  z = clamp(z, 0.25, 5); const st = $('#stage'), d0 = $$('.pg')[S.cur]; let f = 0;
  if (keep && d0) f = (st.scrollTop - d0.offsetTop) / d0.offsetHeight;
  S.z = z; for (const d of $$('.pg')) { const e = entry(d.dataset.uid); if (e) { sizePage(d, e); if (d._vis) drawPage(d); } }
  if (keep && d0) st.scrollTop = d0.offsetTop + f * d0.offsetHeight;
  $('#z-val').textContent = Math.round(z * 100) + '%';
}
function fitWidth() { const st = $('#stage'), mw = Math.max(...S.pages.map((e) => e.W || vpOf(e).width), 100); setZoom(Math.min(2, (st.clientWidth - (innerWidth < 760 ? 14 : 34)) / mw), false); }
function fitPage() { const st = $('#stage'), e = S.pages[S.cur]; if (!e) return; setZoom(Math.min((st.clientWidth - 34) / e.W, (st.clientHeight - 30) / e.H)); }
$('#z-in').onclick = () => setZoom(S.z * 1.2); $('#z-out').onclick = () => setZoom(S.z / 1.2);
$('#z-val').onclick = (ev) => menu(ev.currentTarget, [{ label: '符合闊度', fn: fitWidth }, { label: '符合頁面', fn: fitPage }, { label: '100%', fn: () => setZoom(1) }]);
$('#stage').addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(S.z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); } }, { passive: false });
{ // 兩指縮放:只縮放 PDF,唔好成個介面放大。捏住時用 CSS 預覽,放手先重畫
  const st = $('#stage'), pg = $('#pages'); let p0 = null, k = 1;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
  const mid = (t) => { const r = st.getBoundingClientRect(); return [(t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top]; };
  st.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2 || !S.pages.length) return;
    if (S.edit) finishEdit();
    const [mx, my] = mid(e.touches); p0 = { d: dist(e.touches), z: S.z, mx, my, ax: st.scrollLeft + mx - pg.offsetLeft, ay: st.scrollTop + my - pg.offsetTop }; k = 1;
    pg.style.transformOrigin = `${p0.ax}px ${p0.ay}px`;
  }, { passive: true });
  st.addEventListener('touchmove', (e) => {
    if (!p0) return; if (e.touches.length !== 2) return; e.preventDefault();
    k = clamp(p0.z * dist(e.touches) / p0.d, 0.25, 5) / p0.z; pg.style.transform = `scale(${k})`;
  }, { passive: false });
  const end = (e) => {
    if (!p0 || e.touches.length >= 2) return; const q = p0; p0 = null; pg.style.transform = ''; pg.style.transformOrigin = '';
    if (Math.abs(k - 1) < 0.01) return; setZoom(q.z * k, false);
    st.scrollLeft = q.ax * k + pg.offsetLeft - q.mx; st.scrollTop = q.ay * k + pg.offsetTop - q.my;
  };
  st.addEventListener('touchend', end, { passive: true }); st.addEventListener('touchcancel', end, { passive: true });
}
// iPhone Safari:擋住成頁縮放手勢(PDF 用上面自己嘅縮放)
for (const n of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(n, (e) => e.preventDefault());
function goPage(i, instant) { const d = $$('.pg')[i]; if (!d) return; $('#stage').scrollTo({ top: d.offsetTop - 8, behavior: instant ? 'auto' : 'smooth' }); setCur(i); }
function setCur(i) { if (i < 0 || i === S.cur) return; S.cur = i; updCur(); }
function updCur() { $('#pgno').textContent = S.pages.length ? `${S.cur + 1} / ${S.pages.length}` : '—'; $$('.th').forEach((th, k) => th.classList.toggle('cur', k === S.cur)); const th = $$('.th')[S.cur]; if (th && !$('#rail').hidden) { const b = $('#thumbs'), r = th.getBoundingClientRect(), br = b.getBoundingClientRect(); if (r.top < br.top || r.bottom > br.bottom) th.scrollIntoView({ block: 'nearest' }); } }
let scrT = 0;
$('#stage').addEventListener('scroll', () => { if (scrT) return; scrT = requestAnimationFrame(() => { scrT = 0; const st = $('#stage'), y = st.scrollTop + st.clientHeight * 0.35; const ds = $$('.pg'); let k = 0; for (let i = 0; i < ds.length; i++) { if (ds[i].offsetTop <= y) k = i; else break; } setCur(k); }); });

/* ================================================================ 砌輸出 PDF */
async function textImage(lines, o, w, h, k) {
  const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w * k)); cv.height = Math.max(1, Math.ceil(h * k));
  const cx = cv.getContext('2d'); cx.font = fontStr(o, k); cx.fillStyle = o.color; cx.textBaseline = 'middle';
  const lh = o.fs * 1.25; lines.forEach((l, i) => cx.fillText(l, (o.pad || 1) * k, (o.top != null ? o.top : 0) * k + (i + 0.5) * lh * k));
  return canvasRGBA(cv);
}
function canvasRGBA(cv) {
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, n = cv.width * cv.height, rgb = new Uint8Array(n * 3), a = new Uint8Array(n); let op = true;
  for (let i = 0, j = 0; i < n; i++, j += 4) { rgb[i * 3] = d[j]; rgb[i * 3 + 1] = d[j + 1]; rgb[i * 3 + 2] = d[j + 2]; a[i] = d[j + 3]; if (d[j + 3] !== 255) op = false; }
  return { w: cv.width, h: cv.height, rgb, alpha: op ? null : a };
}
const rgbOf = (hex) => { const h = (hex || '#000000').replace('#', ''); return [0, 2, 4].map((i) => num(parseInt(h.slice(i, i + 2), 16) / 255)).join(' '); };
async function urlImage(url) {
  const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
  const cv = document.createElement('canvas'); cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0);
  const r = canvasRGBA(cv); if (!r.alpha) { const jpeg = new Uint8Array(await (await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.9))).arrayBuffer()); return { w: cv.width, h: cv.height, jpeg }; }
  return r;
}
/* 註解:打字、畫線、方框、圓形、箭咀存做 PDF 標準註解(唔壓平),其他 PDF app 可以揀、搬、改、刪。
   遮蓋、圖片/簽名、剔號照舊畫死落頁面(疊加層)。 */
const ANNOT_T = new Set(['text', 'ink', 'rect', 'ellipse', 'line', 'arrow']);
const isAnnot = (o) => ANNOT_T.has(o.t);
function pdfDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0'), tz = -d.getTimezoneOffset(), a = Math.abs(tz);
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${tz >= 0 ? '+' : '-'}${p(Math.floor(a / 60))}'${p(a % 60)}'`;
}
/* 註解框 = 物件框 + 線寬/箭咀位(畫面座標) */
function annBox(o) {
  const pad = o.t === 'arrow' ? Math.max(8, o.lw * 4.5) : o.t === 'text' ? 0 : (o.lw || 1) / 2 + (o.t === 'ink' || o.t === 'line' ? 1 : 0);
  return { x: o.x - pad, y: o.y - pad, w: o.w + 2 * pad, h: o.h + 2 * pad, pad };
}
function annRect(b, vp) {
  const cs = [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].map(([x, y]) => vp.convertToPdfPoint(x, y));
  return [Math.min(...cs.map((c) => c[0])), Math.min(...cs.map((c) => c[1])), Math.max(...cs.map((c) => c[0])), Math.max(...cs.map((c) => c[1]))];
}
const pdfStr = (v) => {
  if (typeof v !== 'string') return null; if (v.startsWith('u:')) return v.slice(2);
  if (v.startsWith('b:')) { const h = v.slice(2), u = new Uint8Array(h.length / 2).map((_, i) => parseInt(h.substr(i * 2, 2), 16));
    return u[0] === 0xfe && u[1] === 0xff ? new TextDecoder('utf-16be').decode(u.subarray(2)) : String.fromCharCode(...u); }
  return v;
};
function pageKeysOf(objs, cur) {
  const keys = [], walk = (k, g) => { const d = cur(k); if (!d || g > 60) return; if (Array.isArray(d['/Kids'])) d['/Kids'].forEach((r) => walk('obj:' + r, g + 1)); else keys.push(k); };
  walk('obj:' + cur('obj:' + objs.trailer.value['/Root'])['/Pages'], 0); return keys;
}
/* 開檔:搵出 Lite 自己存嘅註解(有 /NXObj),由 PDF 拎走(唔會畫兩次、再存唔會重複),交返做可改物件 */
async function takeNx(bytes) {
  const raw = new TextDecoder('latin1').decode(bytes); if (!raw.includes('/NXObj') && !raw.includes('/ObjStm')) return null;
  let j; try { j = await qjson(bytes); } catch (e) { console.warn('takeNx', e); return null; }
  const objs = j.qpdf[1], upd = {}, items = [], cur = (k) => (upd[k] ? upd[k].value : objs[k] && objs[k].value);
  let keys; try { keys = pageKeysOf(objs, cur); } catch (e) { return null; }
  keys.forEach((pk, pi) => {
    const pd = cur(pk), old = pd && pd['/Annots'], arr = typeof old === 'string' ? cur('obj:' + old) : old; if (!Array.isArray(arr)) return;
    const keep = [];
    for (const a of arr) {
      const d = typeof a === 'string' ? cur('obj:' + a) : a; let o = null;
      try { o = d && JSON.parse(pdfStr(d['/NXObj'])); } catch (e) { o = null; }
      if (o && isAnnot(o) && Array.isArray(d['/Rect'])) items.push({ pi, o, rect: d['/Rect'], contents: pdfStr(d['/Contents']) }); else keep.push(a);
    }
    if (keep.length !== arr.length) upd[pk] = { value: Object.assign({}, pd, { '/Annots': keep }) };
  });
  if (!items.length) return null;
  const json = JSON.stringify({ qpdf: [{ jsonversion: 2, pushedinheritedpageresources: false, calledgetallpages: false, maxobjectid: j.qpdf[0].maxobjectid }, upd] });
  const r = await qpdf(['/i.pdf', '--update-from-json=/u.json', '/o.pdf'], { '/i.pdf': bytes, '/u.json': new TextEncoder().encode(json) }, ['/o.pdf']);
  if (r.rc === 2 || !r.out['/o.pdf']) { console.warn('takeNx', r.log); return null; }
  return { bytes: r.out['/o.pdf'], items };
}
/* 將 takeNx 搵到嘅註解變返物件;如果喺其他 app 搬過/改過大細/改過字,跟返 PDF 入面嘅版本 */
function adoptNx(si, ents) {
  const src = S.srcs[si]; let n = 0; if (!src.nx || !src.nx.length) return 0;
  for (const it of src.nx) {
    const e = ents.find((x) => x.src === si && x.idx === it.pi); if (!e) continue;
    const vp = vpOf(e), o = Object.assign({}, it.o, { id: uid(), page: e.uid }), b = annBox(o), exp = annRect(b, vp);
    if (it.rect.some((v, i) => Math.abs(v - exp[i]) > 0.5)) {
      const [x1, y1, x2, y2] = vp.convertToViewportRectangle(it.rect), nb = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
      const dx = nb.x - b.x, dy = nb.y - b.y; o.x += dx; o.y += dy; if (o.pts) o.pts = o.pts.map((p) => [p[0] + dx, p[1] + dy]);
      if (o.t === 'rect' || o.t === 'ellipse' || (o.t === 'text' && o.box)) { o.w = Math.max(2, o.w + nb.w - b.w); o.h = Math.max(2, o.h + nb.h - b.h); if (o.t === 'text') o.bh = o.h; }
    }
    if (o.t === 'text' && it.contents != null) { const t = it.contents.replace(/\r\n?/g, '\n'); if (t !== o.text) { o.text = t; fitText(o); } }
    S.objs.push(o); n++;
  }
  src.nx = []; return n;
}
async function addAnnots(bytes, ents) {
  const jobs = ents.map((e, k) => ({ e, k, list: S.objs.filter((o) => o.page === e.uid && isAnnot(o)) })).filter((j) => j.list.length);
  if (!jobs.length) return bytes;
  const j = await qjson(bytes), objs = j.qpdf[1], upd = {}; let next = j.qpdf[0].maxobjectid + 1;
  const cur = (k) => (upd[k] ? upd[k].value : objs[k] && objs[k].value);
  const N = (v) => Number(num(v)), ref = (k) => k.slice(4), nk = () => `obj:${next++} 0 R`, now = 'u:' + pdfDate();
  const pageKeys = pageKeysOf(objs, cur);
  if (pageKeys.length !== ents.length) throw new Error(`加註解失敗:頁數唔啱(${pageKeys.length} ≠ ${ents.length})`);
  const stream = (dict, data) => ({ stream: { dict, data } });
  for (const { e, k, list } of jobs) {
    const pk = pageKeys[k], vp = vpOf(e), P = (x, y) => vp.convertToPdfPoint(x, y), refs = [];
    for (const o of list) {
      const b = annBox(o), pad = b.pad;
      /* 外觀用本地座標:原點 = 框左下角(按畫面方向),y 向上;/Matrix 轉返做頁面方向(處理 /Rotate) */
      const o0 = P(b.x, b.y + b.h), ex = P(b.x + 1, b.y + b.h), ey = P(b.x, b.y + b.h - 1);
      const mtx = [ex[0] - o0[0], ex[1] - o0[1], ey[0] - o0[0], ey[1] - o0[1], 0, 0].map(N);
      const rect = annRect(b, vp).map(N);
      const L = (p) => `${num(p[0] - b.x)} ${num(b.y + b.h - p[1])}`, U = (p) => P(p[0], p[1]).map(N);
      const col = (o.color || '#000000').replace('#', ''), C = [0, 2, 4].map((i) => N(parseInt(col.slice(i, i + 2), 16) / 255));
      const d = { '/Type': '/Annot', '/Rect': rect, '/F': 4, '/P': ref(pk), '/NM': 'u:nx-' + o.id, '/M': now, '/CreationDate': now, '/C': C, '/NXObj': 'u:' + JSON.stringify(o) };
      const res = {}; let c = '';
      if (o.t === 'text') {
        const im = await textImage(textLines(o), o, o.w, o.h, 4), ik = nk(), dict = { '/Type': '/XObject', '/Subtype': '/Image', '/Width': im.w, '/Height': im.h, '/ColorSpace': '/DeviceRGB', '/BitsPerComponent': 8, '/Filter': '/FlateDecode' };
        if (im.alpha) { const sk = nk(); dict['/SMask'] = ref(sk); upd[sk] = stream({ '/Type': '/XObject', '/Subtype': '/Image', '/Width': im.w, '/Height': im.h, '/ColorSpace': '/DeviceGray', '/BitsPerComponent': 8, '/Filter': '/FlateDecode' }, b64(await PDFW.deflate(im.alpha))); }
        upd[ik] = stream(dict, b64(await PDFW.deflate(im.rgb)));
        res['/XObject'] = { '/Im0': ref(ik) }; c = `q ${num(b.w)} 0 0 ${num(b.h)} 0 0 cm /Im0 Do Q`;
        Object.assign(d, { '/Subtype': '/FreeText', '/Contents': 'u:' + o.text, '/DA': `u:/Helv ${num(o.fs)} Tf ${rgbOf(o.color)} rg`, '/Q': 0, '/BS': { '/W': 0 },
          '/DS': `u:font: ${o.bold ? 'bold ' : ''}${num(o.fs)}pt sans-serif; color:${o.color}` });
        delete d['/C']; if (!o.box) d['/IT'] = '/FreeTextTypewriter';
      } else if (o.t === 'ink') {
        let g = ''; if (o.hl) { res['/ExtGState'] = { '/GH': { '/Type': '/ExtGState', '/ca': 0.4, '/CA': 0.4, '/BM': '/Multiply' } }; g = '/GH gs '; }
        c = `q ${g}${rgbOf(o.color)} RG ${num(o.lw)} w ${o.hl ? 0 : 1} J 1 j ` + o.pts.map((p, i) => `${L(p)} ${i ? 'l' : 'm'}`).join(' ') + ' S Q';
        Object.assign(d, { '/Subtype': '/Ink', '/InkList': [o.pts.flatMap(U)], '/BS': { '/W': N(o.lw) } });
      } else if (o.t === 'rect' || o.t === 'ellipse') {
        const x = pad, y = pad, w = o.w, h = o.h;
        if (o.t === 'rect') c = `q ${rgbOf(o.color)} RG ${num(o.lw)} w ${num(x)} ${num(y)} ${num(w)} ${num(h)} re S Q`;
        else c = `q ${rgbOf(o.color)} RG ${num(o.lw)} w ${ellipse(x + w / 2, y + h / 2, w / 2, h / 2)} S Q`;
        Object.assign(d, { '/Subtype': o.t === 'rect' ? '/Square' : '/Circle', '/BS': { '/W': N(o.lw) } });
      } else {
        const [a, z] = o.pts; c = `q ${rgbOf(o.color)} RG ${num(o.lw)} w 1 J ${L(a)} m ${L(z)} l S Q`;
        if (o.t === 'arrow') c += ` q ${rgbOf(o.color)} rg ${arrowHead(a, z, o.lw).map((p, i) => `${L(p)} ${i ? 'l' : 'm'}`).join(' ')} h f Q`;
        Object.assign(d, { '/Subtype': '/Line', '/L': [...U(a), ...U(z)], '/BS': { '/W': N(o.lw) }, '/LE': ['/None', o.t === 'arrow' ? '/ClosedArrow' : '/None'] });
        if (o.t === 'arrow') d['/IC'] = C;
      }
      const apk = nk(); upd[apk] = stream({ '/Type': '/XObject', '/Subtype': '/Form', '/BBox': [0, 0, N(b.w), N(b.h)], '/Matrix': mtx, '/Resources': res }, btoa(c));
      d['/AP'] = { '/N': ref(apk) };
      const ak = nk(); upd[ak] = { value: d }; refs.push(ref(ak));
    }
    const pd = cur(pk), old = pd['/Annots'], arr = typeof old === 'string' ? (cur('obj:' + old) || []) : (old || []);
    upd[pk] = { value: Object.assign({}, pd, { '/Annots': [...arr, ...refs] }) };
  }
  const json = JSON.stringify({ qpdf: [{ jsonversion: 2, pushedinheritedpageresources: false, calledgetallpages: false, maxobjectid: next - 1 }, upd] });
  const r = await qpdf(['/i.pdf', '--update-from-json=/u.json', '/o.pdf'], { '/i.pdf': bytes, '/u.json': new TextEncoder().encode(json) }, ['/o.pdf']);
  if (r.rc === 2 || !r.out['/o.pdf']) throw new Error('加入註解失敗:' + lastLine(r.log));
  return r.out['/o.pdf'];
}
/* 疊加層:每頁一頁,尺寸 = 畫面顯示尺寸(qpdf 會按顯示方向對齊),座標 y 向下 */
async function buildOverlay(ents, extra = {}) {
  if (!ents.some((e) => S.objs.some((o) => o.page === e.uid && !isAnnot(o)) || (extra[e.uid] || []).length)) return null;
  const w = new PDFW.PdfW(), imgIds = {};
  for (const e of ents) {
    const vp = vpOf(e), W = vp.width, H = vp.height, res = { images: {}, gs: {} }; let c = `1 0 0 -1 0 ${num(H)} cm\n`, n = 0;
    const objs = [...S.objs.filter((o) => o.page === e.uid && !isAnnot(o)), ...(extra[e.uid] || [])];
    const order = [...objs.filter((o) => o.t === 'white'), ...objs.filter((o) => o.t !== 'white')];
    for (const o of order) {
      const x = num(o.x), y = num(o.y), ww = num(o.w), hh = num(o.h);
      if (o.t === 'text') {
        const ls = textLines(o); const im = await textImage(ls, o, o.w, o.h, 4); const id = await w.image(im); const k = 'T' + (++n); res.images[k] = id;
        c += `q ${ww} 0 0 ${num(-o.h)} ${x} ${num(o.y + o.h)} cm /${k} Do Q\n`;
      } else if (o.t === 'img') {
        if (!imgIds[o.img]) imgIds[o.img] = await w.image(await urlImage(S.imgs[o.img].url)); const k = 'I' + (++n); res.images[k] = imgIds[o.img];
        c += `q ${ww} 0 0 ${num(-o.h)} ${x} ${num(o.y + o.h)} cm /${k} Do Q\n`;
      } else if (o.t === 'white') c += `q 1 1 1 rg ${x} ${y} ${ww} ${hh} re f Q\n`;
      else if (o.t === 'check') {
        const a = o.w, P = (u, v) => `${num(o.x + a * u)} ${num(o.y + a * v)}`, col = rgbOf(o.color);
        if (o.mark === 'v') c += `q ${col} RG ${num(a * 0.13)} w 1 J 1 j ${P(0.15, 0.55)} m ${P(0.4, 0.8)} l ${P(0.85, 0.2)} l S Q\n`;
        else if (o.mark === 'x') c += `q ${col} RG ${num(a * 0.13)} w 1 J ${P(0.2, 0.2)} m ${P(0.8, 0.8)} l ${P(0.8, 0.2)} m ${P(0.2, 0.8)} l S Q\n`;
        else c += `q ${col} rg ${ellipse(o.x + a / 2, o.y + a / 2, a * 0.3, a * 0.3)} f Q\n`;
      } else if (o.t === 'ink') {
        let g = ''; if (o.hl) { res.gs.GH = { ca: 0.4, CA: 0.4, bm: 'Multiply' }; g = '/GH gs '; }
        c += `q ${g}${rgbOf(o.color)} RG ${num(o.lw)} w ${o.hl ? 0 : 1} J 1 j ` + o.pts.map((p, i) => `${num(p[0])} ${num(p[1])} ${i ? 'l' : 'm'}`).join(' ') + ' S Q\n';
      } else if (o.t === 'rect') c += `q ${rgbOf(o.color)} RG ${num(o.lw)} w ${x} ${y} ${ww} ${hh} re S Q\n`;
      else if (o.t === 'ellipse') c += `q ${rgbOf(o.color)} RG ${num(o.lw)} w ${ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2)} S Q\n`;
      else if (o.t === 'line' || o.t === 'arrow') {
        const [a, b] = o.pts; c += `q ${rgbOf(o.color)} RG ${num(o.lw)} w 1 J ${num(a[0])} ${num(a[1])} m ${num(b[0])} ${num(b[1])} l S Q\n`;
        if (o.t === 'arrow') { const hd = arrowHead(a, b, o.lw); c += `q ${rgbOf(o.color)} rg ${hd.map((p, i) => `${num(p[0])} ${num(p[1])} ${i ? 'l' : 'm'}`).join(' ')} h f Q\n`; }
      }
    }
    await w.page([0, 0, W, H], c, res);
  }
  return w.bytes();
}
function ellipse(cx, cy, rx, ry) {
  const k = 0.5523, f = (a, b) => `${num(a)} ${num(b)}`;
  return `${f(cx + rx, cy)} m ${f(cx + rx, cy + k * ry)} ${f(cx + k * rx, cy + ry)} ${f(cx, cy + ry)} c ${f(cx - k * rx, cy + ry)} ${f(cx - rx, cy + k * ry)} ${f(cx - rx, cy)} c ${f(cx - rx, cy - k * ry)} ${f(cx - k * rx, cy - ry)} ${f(cx, cy - ry)} c ${f(cx + k * rx, cy - ry)} ${f(cx + rx, cy - k * ry)} ${f(cx + rx, cy)} c h`;
}
/* 欄位外觀:將文字畫成圖(中文一定顯示到),值寫入 /V,欄位保持可再改 */
async function fieldImage(f, text, rw, rh) {
  const o = { fs: f.fs || 0, color: f.color || '#000000', bold: false };
  if (!text) return null;
  if (f.comb) {
    o.fs = o.fs || clamp(rh * 0.65, 5, 14); const cv = document.createElement('canvas'), k = 4; cv.width = Math.ceil(rw * k); cv.height = Math.ceil(rh * k);
    const cx = cv.getContext('2d'); cx.font = fontStr(o, k); cx.fillStyle = o.color; cx.textAlign = 'center'; cx.textBaseline = 'middle'; const cw = rw / f.comb;
    [...text].slice(0, f.comb).forEach((ch, i) => cx.fillText(ch, (i + 0.5) * cw * k, rh / 2 * k)); return canvasRGBA(cv);
  }
  if (f.multi) { o.fs = o.fs || 10; mctx.font = fontStr(o); const ls = wrapLines(mctx, text, rw - 4); return textImage(ls, { ...o, pad: 2, top: 1 }, rw, rh, 4); }
  o.fs = o.fs || clamp(rh * 0.65, 5, 12); mctx.font = fontStr(o); let tw = mctx.measureText(text).width;
  while (tw > rw - 4 && o.fs > 4) { o.fs -= 0.5; mctx.font = fontStr(o); tw = mctx.measureText(text).width; }
  const pad = f.align === 1 ? (rw - tw) / 2 : f.align === 2 ? rw - tw - 2 : 2;
  return textImage([text], { ...o, pad, top: (rh - o.fs * 1.25) / 2 }, rw, rh, 4);
}
async function fillSrc(si, vals) {
  const src = S.srcs[si], changes = [];
  for (const f of Object.values(src.fields)) { if (f.ro) continue; const v = getVal(si, f, vals); if (!sameVal(v, f.v0)) changes.push([f, v]); }
  if (!changes.length) return src.bytes;
  let base = src.bytes, j = await qjson(base);
  const afOf = (objs) => { const root = objs.trailer.value['/Root'], cat = objs['obj:' + root].value, a = cat['/AcroForm']; return typeof a === 'string' ? { key: 'obj:' + a, af: (objs['obj:' + a] || {}).value, root } : { key: null, af: a, root }; };
  let { af } = afOf(j.qpdf[1]);
  if (af && af['/NeedAppearances'] === true) { const r = await qpdf(['--generate-appearances', '/i.pdf', '/o.pdf'], { '/i.pdf': base }, ['/o.pdf']); if (r.rc !== 2 && r.out['/o.pdf']) { base = r.out['/o.pdf']; j = await qjson(base); } }
  const objs = j.qpdf[1], upd = {}; let next = j.qpdf[0].maxobjectid + 1;
  const cur = (k) => (upd[k] ? upd[k].value : objs[k] && objs[k].value);
  const setv = (k, patch) => { const b = cur(k); if (b) upd[k] = { value: Object.assign({}, b, patch) }; };
  const fieldKey = (wk) => { let k = wk, d = cur(k), g = 0; while (d && !d['/T'] && d['/Parent'] && g++ < 30) { k = 'obj:' + d['/Parent']; d = cur(k); } return k; };
  const ref = (k) => k.slice(4);
  const addImg = (im) => { const ik = `obj:${next++} 0 R`; let sm = null; if (im.alpha) sm = { k: `obj:${next++} 0 R`, a: im.alpha }; return { ik, sm, im }; };
  const pending = [];
  for (const [f, v] of changes) {
    const wks = f.w.map((q) => [q, okey(q.id)]).filter(([, k]) => k && objs[k]); if (!wks.length) continue;
    const fk = fieldKey(wks[0][1]);
    if (f.t === 'text' || f.t === 'choice') {
      const s = v == null ? '' : String(v); setv(fk, { '/V': 'u:' + s });
      const disp = f.t === 'choice' ? ((f.opts.find((o) => o.exportValue === s) || {}).displayValue || s) : s;
      for (const [, wk] of wks) {
        const r = cur(wk)['/Rect'] || [0, 0, 0, 0], rw = Math.abs(r[2] - r[0]), rh = Math.abs(r[3] - r[1]);
        const im = await fieldImage(f, disp, rw, rh), apk = `obj:${next++} 0 R`; let content = '', resx = {};
        if (im) { const I = addImg(im); pending.push(I); content = `q ${num(rw)} 0 0 ${num(rh)} 0 0 cm /Im0 Do Q`; resx = { '/XObject': { '/Im0': ref(I.ik) } }; }
        upd[apk] = { stream: { dict: { '/Type': '/XObject', '/Subtype': '/Form', '/BBox': [0, 0, rw, rh], '/Resources': resx }, data: btoa(content) } };
        setv(wk, { '/AP': { '/N': ref(apk) } });
      }
    } else {
      const onKey = (wk) => Object.keys((cur(wk)['/AP'] || {})['/N'] || {}).find((n) => n !== '/Off') || '/Yes';
      let fv = '/Off';
      for (const [q, wk] of wks) { const on = f.t === 'check' ? !!v : v != null && v === q.on; const kk = onKey(wk); setv(wk, { '/AS': on ? kk : '/Off' }); if (on && fv === '/Off') fv = kk; }
      setv(fk, { '/V': fv });
    }
  }
  for (const I of pending) {
    const { im } = I; const dict = { '/Type': '/XObject', '/Subtype': '/Image', '/Width': im.w, '/Height': im.h, '/ColorSpace': '/DeviceRGB', '/BitsPerComponent': 8, '/Filter': '/FlateDecode' };
    if (I.sm) { dict['/SMask'] = ref(I.sm.k); upd[I.sm.k] = { stream: { dict: { '/Type': '/XObject', '/Subtype': '/Image', '/Width': im.w, '/Height': im.h, '/ColorSpace': '/DeviceGray', '/BitsPerComponent': 8, '/Filter': '/FlateDecode' }, data: b64(await PDFW.deflate(I.sm.a)) } }; }
    upd[I.ik] = { stream: { dict, data: b64(await PDFW.deflate(im.rgb)) } };
  }
  const a2 = afOf(objs);
  if (a2.af && a2.af['/NeedAppearances'] != null) { if (a2.key) setv(a2.key, { '/NeedAppearances': false }); else { const ck = 'obj:' + a2.root; setv(ck, { '/AcroForm': Object.assign({}, a2.af, { '/NeedAppearances': false }) }); } }
  const json = JSON.stringify({ qpdf: [{ jsonversion: 2, pushedinheritedpageresources: false, calledgetallpages: false, maxobjectid: next - 1 }, upd] });
  const r = await qpdf(['/i.pdf', '--update-from-json=/u.json', '/o.pdf'], { '/i.pdf': base, '/u.json': new TextEncoder().encode(json) }, ['/o.pdf']);
  if (r.rc === 2 || !r.out['/o.pdf']) throw new Error('填寫欄位失敗:' + lastLine(r.log));
  return r.out['/o.pdf'];
}
/* 欄位寫入失敗時嘅後備:將欄位內容變做疊加文字 */
function fieldsAsOverlay(si, vals, ents) {
  const src = S.srcs[si], out = {};
  for (const e of ents) {
    if (e.src !== si) continue; const vp = vpOf(e), list = [];
    for (const a of src.annots[e.idx] || []) {
      const f = src.fields[a.fieldName], v = getVal(si, f, vals); if (!f || sameVal(v, f.v0)) continue;
      const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect), x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), h = Math.abs(y2 - y1);
      list.push({ t: 'white', x, y, w, h });
      if (f.t === 'text' || f.t === 'choice') { if (v) { const o = { t: 'text', x, y, w, h, text: String(v), fs: f.fs || clamp(h * 0.65, 5, 12), color: '#000000', box: !!f.multi, bh: h }; fitText(o); o.y = f.multi ? y : y + (h - o.h) / 2; list.push(o); } }
      else { const w0 = f.w.find((q) => q.id === a.id) || {}; const on = f.t === 'check' ? !!v : v === w0.on; if (on) { const s = Math.min(w, h); list.push({ t: 'check', x: x + (w - s) / 2, y: y + (h - s) / 2, w: s, h: s, mark: f.t === 'radio' ? 'dot' : 'v', color: '#000000' }); } }
    }
    out[e.uid] = list;
  }
  return out;
}
async function buildPdf({ only, flatten, vals } = {}) {
  const ents = only || S.pages; if (!ents.length) throw new Error('冇頁面');
  const used = [...new Set(ents.map((e) => e.src))], files = {}; let extra = {};
  for (const si of used) {
    try { files['/s' + si + '.pdf'] = await fillSrc(si, vals); }
    catch (e) { console.warn('fillSrc', e); files['/s' + si + '.pdf'] = S.srcs[si].bytes; Object.assign(extra, fieldsAsOverlay(si, vals, ents)); toast('部分欄位改用疊加文字輸出(原欄位寫入失敗)', 5000); }
  }
  let cur;
  const s0 = used[0], simple = used.length === 1 && ents.length === S.srcs[s0].pages.length && ents.every((e, i) => e.idx === i && !e.rot);
  if (simple) cur = files['/s' + s0 + '.pdf'];
  else {
    const prim = '/s' + ents[0].src + '.pdf', args = [prim, '--pages']; let i = 0;
    while (i < ents.length) { const s = ents[i].src, ids = []; while (i < ents.length && ents[i].src === s) { ids.push(ents[i].idx + 1); i++; } args.push('/s' + s + '.pdf' === prim ? '.' : '/s' + s + '.pdf', ids.join(',')); }
    args.push('--'); const rots = {}; ents.forEach((e, k) => { if (e.rot) (rots[e.rot] = rots[e.rot] || []).push(k + 1); });
    for (const [r, ks] of Object.entries(rots)) args.push('--rotate=+' + r + ':' + ks.join(','));
    args.push('/o.pdf');
    const r = await qpdf(args, files, ['/o.pdf']); if (r.rc === 2 || !r.out['/o.pdf']) throw new Error('整理頁面失敗:' + lastLine(r.log)); cur = r.out['/o.pdf'];
  }
  const ov = await buildOverlay(ents, extra);
  if (ov) { const r = await qpdf(['/a.pdf', '--overlay', '/ov.pdf', '--to=1-z', '--from=1-z', '--', '/o.pdf'], { '/a.pdf': cur, '/ov.pdf': ov }, ['/o.pdf']); if (r.rc === 2 || !r.out['/o.pdf']) throw new Error('加入內容失敗:' + lastLine(r.log)); cur = r.out['/o.pdf']; }
  cur = await addAnnots(cur, ents);
  if (flatten) { const r = await qpdf(['--generate-appearances', '--flatten-annotations=all', '/a.pdf', '/o.pdf'], { '/a.pdf': cur }, ['/o.pdf']); if (r.rc === 2 || !r.out['/o.pdf']) throw new Error('壓平失敗:' + lastLine(r.log)); cur = r.out['/o.pdf']; }
  await verify(cur, ents.length);
  return cur;
}
async function verify(bytes, n) {
  const r = await qpdf(['--check', '/a.pdf'], { '/a.pdf': bytes }); if (r.rc === 2) throw new Error('輸出檔檢查唔通過:' + lastLine(r.log));
  const d = await pdfjsLib.getDocument({ data: bytes.slice() }).promise, np = d.numPages; await d.destroy();
  if (np !== n) throw new Error(`輸出檔頁數唔啱(${np} ≠ ${n})`);
}
/* 圖像版 PDF:每頁畫成圖(最兼容,但文字唔可以再改) */
async function imagePdf(bytes, dpi = 150, q = 0.85, prog) {
  const d = await pdfjsLib.getDocument({ data: bytes.slice() }).promise, w = new PDFW.PdfW();
  for (let i = 1; i <= d.numPages; i++) {
    if (prog) await prog(`轉換第 ${i} / ${d.numPages} 頁…`);
    const p = await d.getPage(i), v1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: dpi / 72 }), cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); await p.render({ canvasContext: cx, viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE }).promise;
    const jpeg = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/jpeg', q))).arrayBuffer());
    const id = await w.image({ w: cv.width, h: cv.height, jpeg }); await w.page([0, 0, v1.width, v1.height], `q ${num(v1.width)} 0 0 ${num(v1.height)} 0 0 cm /Im1 Do Q`, { images: { Im1: id } });
    cv.width = cv.height = 0;
  }
  await d.destroy(); return w.bytes();
}

/* ================================================================ 儲存、分享、列印 */
function download(bytes, name, type = 'application/pdf') { const u = URL.createObjectURL(new Blob([bytes], { type })), a = el('a'); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000); }
async function writeHandle(h, bytes) { const w = await h.createWritable(); await w.write(bytes); await w.close(); }
async function saveAs(bytes, name) {
  if (window.showSaveFilePicker) {
    try { const h = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); await writeHandle(h, bytes); toast('已儲存:' + h.name); return { handle: h, name: h.name }; }
    catch (e) { if (e.name === 'AbortError') return null; console.warn(e); }
  }
  download(bytes, name); toast('已下載:' + name); return { name };
}
function markSaved() { S.dirty = false; clearDraft(); updUI(); }
async function build(opts) {
  let err = null;
  const b = await withBusy('準備檔案…', async (p) => { try { return await buildPdf(opts); } catch (e) { err = e; return null; } });
  if (b) return b;
  console.error(err);
  if (await ask('未能砌出 PDF', (err && err.message || err) + '\n\n要唔要改為輸出「圖像版 PDF」?(一定開到,但文字唔可以再改)', '輸出圖像版')) return withBusy('砌圖像版…', (p) => rasterFallback(p));
  return null;
}
/* 最後後備:直接將畫面(原頁 + 欄位 + 物件)逐頁畫成圖 */
async function rasterFallback(prog) {
  const w = new PDFW.PdfW();
  for (let i = 0; i < S.pages.length; i++) {
    await prog(`轉換第 ${i + 1} / ${S.pages.length} 頁…`); const e = S.pages[i], k = 2, vp = vpOf(e, k), cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); await pjOf(e).render({ canvasContext: cx, viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS }).promise;
    const extra = fieldsAsOverlay(e.src, null, [e])[e.uid] || [];
    for (const o of [...extra, ...S.objs.filter((q) => q.page === e.uid)]) await paintObj(cx, o, k);
    const jpeg = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9))).arrayBuffer());
    const id = await w.image({ w: cv.width, h: cv.height, jpeg }); await w.page([0, 0, e.W, e.H], `q ${num(e.W)} 0 0 ${num(e.H)} 0 0 cm /Im1 Do Q`, { images: { Im1: id } });
  }
  return w.bytes();
}
async function paintObj(cx, o, k) {
  cx.save(); cx.scale(k, k);
  if (o.t === 'white') { cx.fillStyle = '#fff'; cx.fillRect(o.x, o.y, o.w, o.h); }
  else if (o.t === 'text') { cx.font = fontStr(o); cx.fillStyle = o.color; cx.textBaseline = 'middle'; textLines(o).forEach((l, i) => cx.fillText(l, o.x + 1, o.y + (i + 0.5) * o.fs * 1.25)); }
  else if (o.t === 'img') { const im = new Image(); im.src = S.imgs[o.img].url; await im.decode().catch(() => {}); cx.drawImage(im, o.x, o.y, o.w, o.h); }
  else { const s = objSvg(o), xml = new XMLSerializer().serializeToString(s).replace('<svg ', `<svg width="${o.w}" height="${o.h}" `), im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); await im.decode().catch(() => {}); if (o.hl) cx.globalCompositeOperation = 'multiply'; cx.drawImage(im, o.x, o.y, o.w, o.h); }
  cx.restore();
}
async function doSave(mode) {
  if (!S.pages.length || S.busy) return; finishEdit();
  if (document.activeElement && document.activeElement.classList.contains('f')) document.activeElement.blur();
  let bytes;
  if (mode === 'img') { const b = await build({}); if (!b) return; bytes = await withBusy('砌圖像版…', (p) => imagePdf(b, 150, 0.85, p)); }
  else bytes = await build({ flatten: mode === 'send' });
  if (!bytes) return;
  const nm = mode === 'send' ? baseName() + '_傳送版.pdf' : mode === 'img' ? baseName() + '_圖像版.pdf' : (S.name || '文件.pdf');
  if (mode === 'save' && S.fh && S.fh.createWritable) {
    try { if (S.fh.requestPermission && (await S.fh.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('perm'); await writeHandle(S.fh, bytes); markSaved(); toast('已儲存'); return; }
    catch (e) { console.warn(e); toast('原檔寫唔到(可能係唯讀或者電郵附件),請揀位置另存', 5000); }
  }
  const r = await saveAs(bytes, mode === 'save' && !/\.pdf$/i.test(nm) ? nm + '.pdf' : nm); if (!r) return;
  if (mode === 'save' || mode === 'as') { if (r.handle) S.fh = r.handle; if (r.name) S.name = r.name; markSaved(); }
}
async function doShare() {
  const b = await build({}); if (!b) return; const f = new File([b], S.name || '文件.pdf', { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: f.name }); } catch (e) { if (e.name !== 'AbortError') toast('分享失敗:' + e.message); } }
  else { download(b, f.name); toast('呢部機唔支援直接分享,已經下載咗,可以喺下載資料夾傳出去', 5000); }
}
async function doPrint() {
  if (!S.pages.length || S.busy) return; finishEdit(); const b = await build({}); if (!b) return;
  await withBusy('準備列印…', async (p) => {
    const d = await pdfjsLib.getDocument({ data: b.slice() }).promise, root = el('div'); root.id = 'printroot';
    for (let i = 1; i <= d.numPages; i++) { await p(`準備列印 ${i} / ${d.numPages}…`); const pg = await d.getPage(i), vp = pg.getViewport({ scale: 2.4 }), cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height); await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp, annotationMode: pdfjsLib.AnnotationMode.ENABLE }).promise; root.append(cv); }
    const v1 = (await d.getPage(1)).getViewport({ scale: 1 }), st = el('style'); st.id = 'printcss'; st.textContent = `@page{size:${Math.round(v1.width)}pt ${Math.round(v1.height)}pt;margin:0}`;
    document.head.append(st); document.body.append(root); await d.destroy();
    const done = () => { root.remove(); st.remove(); removeEventListener('afterprint', done); }; addEventListener('afterprint', done);
    busy(false); await tick(); window.print(); setTimeout(() => { if (root.isConnected && !matchMedia('print').matches) done(); }, 60000);
  });
}
async function printImage() { const b = await build({}); if (!b) return; const im = await withBusy('砌圖像版…', (p) => imagePdf(b, 150, 0.85, p)); if (!im) return; const u = URL.createObjectURL(new Blob([im], { type: 'application/pdf' })); const w = open(u, '_blank'); if (!w) download(im, baseName() + '_列印.pdf'); }
$('#b-save').onclick = () => doSave('save');
$('#b-save-dd').onclick = (e) => menu(e.currentTarget, [
  { label: '儲存', sub: S.fh ? '覆蓋原檔 · 欄位可再改' : '揀位置儲存 · 欄位可再改', fn: () => doSave('save') },
  { label: '另存新檔', sub: '欄位可再改', fn: () => doSave('as') },
  { label: '傳俾人版本', sub: '壓平,任何閱讀器都一樣(唔可以再改)', fn: () => doSave('send') },
  { label: '圖像版 PDF', sub: '後備:每頁變圖,一定開到', fn: () => doSave('img') }]);
$('#b-share').onclick = doShare;
$('#b-print').onclick = doPrint;
$('#b-print-dd').onclick = (e) => menu(e.currentTarget, [{ label: '列印', fn: doPrint }, { label: '圖像版 PDF 列印', sub: '後備:開新分頁,用瀏覽器 PDF 檢視器印', fn: printImage }]);
$('#b-undo').onclick = undo; $('#b-redo').onclick = redo;
$('#b-home').onclick = () => { if (!S.pages.length) return; S.homeOpen = !S.homeOpen; updUI(); if (S.homeOpen) renderHome(); };

/* ================================================================ 更多:搜尋、常用資料、清除、壓縮、批量、頁碼 */
$('#b-more').onclick = (e) => menu(e.currentTarget, [
  S.pages.length ? { label: '關閉檔案', cls: 'close', icon: '<b class="mx">✕</b>', fn: closeDoc } : null, S.pages.length ? '-' : null,
  { label: '搜尋文字', sub: 'Ctrl+F', disabled: !S.pages.length, fn: searchDlg },
  { label: '常用資料', sub: '姓名、員工編號… 填表時揀', fn: profDlg },
  { label: '加入頁碼', disabled: !S.pages.length, fn: addPageNums },
  { label: '清除全部填寫', disabled: !S.pages.length, fn: clearAll }, '-',
  { label: '壓縮檔案', disabled: !S.pages.length, fn: compressDlg },
  { label: '批量填寫', sub: '用 CSV / Excel 一次過出多份', disabled: !S.pages.length, fn: batchDlg }, '-',
  { label: '關於 NXPDF-Lite ' + VER, fn: () => { const { body, foot } = modal('NXPDF-Lite ' + VER); body.append(el('p', '', '簡化版 PDF 編輯器。全部喺本機處理,檔案唔會上載。'), el('p', 'hint', '引擎:pdf.js(顯示)+ qpdf(填表、頁面、合併、解密修復)。唔使用 pdf-lib。')); foot.append(btn('關閉', 'p', closeModal)); } }]);
async function closeDoc() { if (!(await confirmDiscard())) return; await clearDraft(); resetDoc(); $('#pages').textContent = ''; $('#thumbs').textContent = ''; showFmt(); updUI(); renderHome(); }
async function clearAll() {
  if (!(await ask('清除全部填寫', '會清除所有欄位內容,同埋你加過嘅文字、剔號、簽名、圖形。(可以用「復原」還原)', '清除'))) return;
  S.vals = {}; S.srcs.forEach((src, si) => { for (const f of Object.values(src.fields)) if (!f.ro) S.vals[vk(si, f.name)] = f.t === 'text' || f.t === 'choice' ? '' : f.t === 'check' ? false : null; });
  S.objs = []; S.sel = null; refreshLayers(); showFmt(); commit();
}
function addPageNums() {
  const n = S.pages.length;
  for (let i = 0; i < n; i++) { const e = S.pages[i], o = { t: 'text', page: e.uid, x: 0, y: 0, w: 10, h: 10, text: `${i + 1} / ${n}`, fs: 10, color: '#333333', bold: false, box: false }; fitText(o); o.x = (e.W - o.w) / 2; o.y = e.H - 22; o.id = uid(); S.objs.push(o); }
  refreshLayers(); commit(); toast('已加頁碼(每個都係普通文字,可以移動或刪除)');
}
function profDlg() {
  const { body, foot } = modal('常用資料'); let rows = lsGet('nxl-prof', []); if (!rows.length) rows = [{ label: '姓名', value: '' }, { label: '員工編號', value: '' }, { label: '電話', value: '' }];
  body.append(el('p', 'hint', '儲存喺呢部機。填表時喺欄位入面會彈出建議;加文字時可以喺格式列揀。'));
  const t = el('table', 'pf'); body.append(t);
  const draw = () => { t.textContent = ''; rows.forEach((r, i) => { const tr = el('tr'), a = el('input'), b = el('input'), x = btn('✕', 'ib flat', () => { rows.splice(i, 1); draw(); }); a.value = r.label; a.placeholder = '項目'; b.value = r.value; b.placeholder = '內容'; a.oninput = () => { r.label = a.value; }; b.oninput = () => { r.value = b.value; }; const c1 = el('td'), c2 = el('td'), c3 = el('td'); c1.style.width = '35%'; c1.append(a); c2.append(b); c3.append(x); tr.append(c1, c2, c3); t.append(tr); }); };
  draw(); body.append(btn('＋ 加一項', '', () => { rows.push({ label: '', value: '' }); draw(); }));
  foot.append(btn('取消', '', closeModal), btn('儲存', 'p', () => { lsSet('nxl-prof', rows.filter((r) => r.value.trim())); updProf(); closeModal(); toast('已儲存常用資料'); showFmt(); }));
}
function updProf() { const dl = $('#dl-prof'); dl.textContent = ''; for (const p of lsGet('nxl-prof', [])) dl.append(new Option(p.label, p.value)); }
updProf();
async function searchDlg() {
  const { body } = modal('搜尋文字', { wide: true }); const g = el('label', 'fg'), i = el('input'); i.placeholder = '輸入要搵嘅字,撳 Enter'; i.type = 'search'; g.append(i); body.append(g); const res = el('div', 'sres'); body.append(res);
  const go = async () => {
    const q = i.value.trim().toLowerCase(); res.textContent = ''; if (!q) return; let n = 0;
    for (let k = 0; k < S.pages.length && n < 300; k++) {
      const e = S.pages[k], src = S.srcs[e.src]; if (!src.tc[e.idx]) { try { src.tc[e.idx] = await pjOf(e).getTextContent(); } catch (err) { src.tc[e.idx] = { items: [] }; } }
      for (const it of src.tc[e.idx].items) { const s = it.str || '', p = s.toLowerCase().indexOf(q); if (p < 0) continue; n++;
        const b = el('button'); b.type = 'button'; b.append(el('span', '', `第 ${k + 1} 頁:`), document.createTextNode(s.slice(Math.max(0, p - 20), p)), el('b', '', s.substr(p, q.length)), document.createTextNode(s.slice(p + q.length, p + q.length + 30)));
        b.onclick = () => { closeModal(); flashItem(k, it); }; res.append(b); }
    }
    if (!n) res.append(el('p', 'hint', '搵唔到(掃描件冇文字層就搜尋唔到)'));
  };
  i.onkeydown = (e) => { if (e.key === 'Enter') go(); }; setTimeout(() => i.focus(), 50);
}
function flashItem(k, it) {
  const e = S.pages[k], vp = vpOf(e), tx = pdfjsLib.Util.transform(vp.transform, it.transform), fh = Math.hypot(tx[2], tx[3]), d = el('div', 'flash');
  const ang = Math.atan2(tx[1], tx[0]); const w = it.width; Object.assign(d.style, { left: tx[4] + 'px', top: tx[5] - fh + 'px', width: w + 'px', height: fh * 1.15 + 'px', transformOrigin: '0 100%', transform: `rotate(${ang}rad)` });
  goPage(k); const ly = layerOf(e.uid); ly.append(d); setTimeout(() => d.remove(), 2600);
  setTimeout(() => { const r = d.getBoundingClientRect(), st = $('#stage'); st.scrollBy({ top: r.top - st.getBoundingClientRect().top - st.clientHeight / 3, behavior: 'smooth' }); }, 350);
}
async function compressDlg() {
  const { body, foot } = modal('壓縮檔案');
  body.append(el('p', '', '揀壓縮方式:'), el('p', 'hint', '標準:唔影響內容同欄位,大細通常減少少少。'), el('p', 'hint', '強力:每頁變做圖片(150dpi),掃描件可以細好多;但文字唔可以再搜尋或修改。'));
  const run = async (strong) => {
    closeModal(); const b = await build({}); if (!b) return;
    const out = await withBusy('壓縮中…', async (p) => { if (strong) return imagePdf(b, 120, 0.7, p); const r = await qpdf(['--object-streams=generate', '--compression-level=9', '--recompress-flate', '/a.pdf', '/o.pdf'], { '/a.pdf': b }, ['/o.pdf']); if (r.rc === 2 || !r.out['/o.pdf']) throw new Error(lastLine(r.log)); return r.out['/o.pdf']; });
    if (!out) return; const ok = await ask('壓縮完成', `原本 ${fmtSize(b.length)} → 壓縮後 ${fmtSize(out.length)}(${Math.round((1 - out.length / b.length) * 100)}%)`, '儲存');
    if (ok) await saveAs(out, baseName() + '_壓縮.pdf');
  };
  foot.append(btn('取消', '', closeModal), btn('標準', '', () => run(false)), btn('強力(轉圖像)', 'p', () => run(true)));
}
async function loadLib(src, name) { if (window[name]) return window[name]; await new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('載入失敗:' + src)); document.head.append(s); }); return window[name]; }
function allFields() { const out = []; S.srcs.forEach((src, si) => { for (const f of Object.values(src.fields)) if (!f.ro && S.pages.some((e) => e.src === si)) out.push([si, f]); }); return out; }
function batchDlg() {
  const fl = allFields(); const { body, foot } = modal('批量填寫', { wide: true });
  if (!fl.length) { body.append(el('p', '', '呢份 PDF 冇可填欄位。批量填寫只支援 PDF 原有欄位。')); foot.append(btn('關閉', 'p', closeModal)); return; }
  const names = [...new Set(fl.map(([, f]) => f.name))];
  body.append(el('p', '', `呢份 PDF 有 ${names.length} 個欄位。`), el('p', 'hint', '1) 下載 CSV 範本 → 2) 每行填一份(第一欄「檔名」可留空)→ 3) 揀檔案 → 4) 生成 ZIP。剔選框填 1 / 是 / Y 代表剔。'));
  body.append(btn('下載 CSV 範本', '', () => { const csv = '﻿' + ['檔名', ...names].map((s) => '"' + s.replace(/"/g, '""') + '"').join(',') + '\n'; download(new TextEncoder().encode(csv), baseName() + '_批量範本.csv', 'text/csv'); }));
  const info = el('p', 'hint'); info.style.marginTop = '10px'; body.append(info); let rows = null, head = null;
  const pick = btn('揀資料檔(CSV / Excel)', '', () => $('#f-batch').click()); body.append(pick);
  const gen = btn('生成 ZIP', 'p', async () => {
    if (!rows || !rows.length) { toast('請先揀資料檔'); return; } closeModal();
    const JSZip = await loadLib('../lib/jszip.min.js', 'JSZip'), zip = new JSZip(); let ok = 0;
    await withBusy('批量填寫中…', async (p) => {
      for (let r = 0; r < rows.length; r++) {
        await p(`生成第 ${r + 1} / ${rows.length} 份…`); const row = rows[r], vals = { ...S.vals };
        head.forEach((h, c) => { const v = row[c] == null ? '' : String(row[c]); for (const [si, f] of fl) if (f.name === h) vals[vk(si, f.name)] = f.t === 'check' ? /^(1|y|yes|true|是|✓|✔|v|x)$/i.test(v.trim()) : f.t === 'radio' ? (v.trim() || null) : v; });
        const b = await buildPdf({ vals }); const nmc = head.indexOf('檔名'); let nm = safe(nmc >= 0 && row[nmc] ? String(row[nmc]) : baseName() + '_' + (r + 1)); if (!/\.pdf$/i.test(nm)) nm += '.pdf';
        let n2 = nm, k = 2; while (zip.file(n2)) n2 = nm.replace(/\.pdf$/i, '_' + k++ + '.pdf'); zip.file(n2, b); ok++;
      }
      download(await zip.generateAsync({ type: 'uint8array' }), baseName() + '_批量.zip', 'application/zip');
    });
    if (ok) toast(`已生成 ${ok} 份`);
  });
  foot.append(btn('取消', '', closeModal), gen);
  $('#f-batch').onchange = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const XLSX = await loadLib('../lib/xlsx.full.min.js', 'XLSX'), wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), { type: 'array' }), all = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
      head = (all[0] || []).map((h) => String(h).trim()); rows = all.slice(1).filter((r) => r.some((c) => String(c).trim()));
      const hit = head.filter((h) => names.includes(h)).length; info.textContent = `「${f.name}」:${rows.length} 行資料,${hit} 個標題對應到欄位` + (hit ? '' : '(標題要同欄位名一樣)'); }
    catch (err) { toast('讀唔到資料檔:' + err.message); }
  };
}

/* ================================================================ 首頁:開檔、最近、範本庫 */
async function addRecent(f, h) {
  try { const id = f.name + '|' + f.size; await tx('recent', 'readwrite', (s) => s.put({ id, name: f.name, blob: f, handle: h || null, t: Date.now() }));
    const all = await tx('recent', 'readonly', (s) => s.getAll()); all.sort((a, b) => b.t - a.t); for (const r of all.slice(10)) await tx('recent', 'readwrite', (s) => s.delete(r.id)); } catch (e) { console.warn('recent', e); }
}
async function openRecent(r) {
  let f = r.blob, h = null;
  if (r.handle) { try { if ((await r.handle.queryPermission({ mode: 'read' })) === 'granted' || (await r.handle.requestPermission({ mode: 'read' })) === 'granted') { f = await r.handle.getFile(); h = r.handle; } } catch (e) { /* 用存低嘅副本 */ } }
  if (!f) { toast('呢個檔案已經開唔到'); return; } await openFiles([new File([f], r.name, { type: 'application/pdf' })], h);
}
let homeView = lsGet('nxl-homeview', 'recent');
async function renderHome() {
  const hm = $('#home'); if (hm.hidden) return; hm.textContent = ''; const wrap = el('div', 'hw'); hm.append(wrap);
  const left = el('div', 'card'), drop = el('div', 'drop');
  drop.append(el('div', 'hint', '將 PDF 或相片拖到呢度'), btn('開啟 PDF', 'p big', pickOpen));
  const hb = el('div', 'hbtns');
  hb.append(btn('相片轉 PDF', '', () => $('#f-photos').click()), btn('影相轉 PDF', '', () => { const i = $('#f-cam'); i.onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; i.onchange = camPlace; if (f) openFiles([f]); }; i.click(); }), btn('新增空白頁', '', newBlankDoc), btn('常用資料', '', profDlg));
  left.append(drop, hb); if (S.pages.length) left.append(btn('← 返回目前檔案', '', () => { S.homeOpen = false; updUI(); }));
  const right = el('div', 'card');
  const d = await kvGet('draft');
  if (d && !S.pages.length) { const bn = el('div', 'banner'); bn.append(el('b', '', `有未儲存嘅編輯:「${d.name}」(${new Date(d.t).toLocaleString('zh-HK')})`), btn('還原', 'p', restoreDraft), btn('捨棄', '', async () => { await clearDraft(); renderHome(); })); right.append(bn); }
  const seg = el('div', 'hseg'); for (const [k, l] of [['recent', '最近開啟'], ['lib', '範本庫']]) { const b = el('button', homeView === k ? 'on' : '', l); b.type = 'button'; b.onclick = () => { homeView = k; lsSet('nxl-homeview', k); if (k === 'lib' && LIB.st !== 'ok') libLoad(); renderHome(); }; seg.append(b); }
  right.append(seg); const box = el('div'); right.append(box); wrap.append(left, right);
  if (homeView === 'lib') libRender(box);
  else {
    let all = []; try { all = await tx('recent', 'readonly', (s) => s.getAll()); } catch (e) { /* ignore */ } all.sort((a, b) => b.t - a.t);
    if (!all.length) box.append(el('p', 'empty', '未有最近開啟嘅檔案'));
    const l = el('div', 'rl'); for (const r of all) { const b = el('button', 'rr'); b.type = 'button'; b.innerHTML = '<svg class="i" viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>'; b.append(el('span', 'nm', r.name), el('small', '', new Date(r.t).toLocaleDateString('zh-HK'))); b.onclick = () => openRecent(r); l.append(b); } box.append(l);
  }
}
$('#f-photos').onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) openFiles(fs); };
const camPlace = $('#f-cam').onchange;
/* 範本庫(formlib):要 Google 登入,經 Apps Script 讀 Sam 私人 Google Drive;⟳ 手動重讀;本機舊版唔俾開,一定要更新
   登入資料存 localStorage 'flgd',同 formlib／PDF編輯器共用(同一網域 sam0610.github.io):喺其中一個登入過,呢度就唔使再登入 */
const LIB = { list: [], st: 'idle', t: 0, cat: '全部', busy: false, user: null, msg: '', pend: null };
const GD = { url: 'https://script.google.com/macros/s/AKfycby8UEu5xXZetJFwSAmvuWr7Cov5h565rwcWn_3b_J0ll19CQwifdO80Skbdi3HkVMa66Q/exec', cid: '408716658057-d7r43a05lb5d6gc8fnmhs62hs4hckt7k.apps.googleusercontent.com' };
const gdSess = () => { try { return localStorage.getItem('flgd') || ''; } catch (e) { return ''; } };
async function gdCall(action, args) {
  let r; try { r = await fetch(GD.url, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...(args || {}), action, session: gdSess() }) }); }
  catch (e) { const er = new Error('連唔到範本庫,請檢查網絡'); er.net = true; throw er; }
  if (!r.ok) { const er = new Error('範本庫伺服器錯誤 ' + r.status); er.net = true; throw er; }
  let j; try { j = await r.json(); } catch (e) { throw new Error('範本庫伺服器回應唔正常'); }
  if (!j.ok) { const er = new Error(j.error || '未知錯誤'); er.code = j.code; er.user = j.user; throw er; }
  return j;
}
function libForget(wipe) {   // wipe = 連本機範本清單同離線副本一齊清(登出／被移除名單)
  try { localStorage.removeItem('flgd'); } catch (e) { /* ignore */ }
  LIB.list = []; LIB.user = null; LIB.t = 0;
  if (wipe) { try { localStorage.removeItem('nxl-lib'); localStorage.removeItem('nxl-libver'); } catch (e) { /* ignore */ } tx('lib', 'readwrite', (s) => s.clear()).catch(() => { }); }
}
let gisP = null;
const gisLoad = () => gisP || (gisP = new Promise((ok, no) => { if (window.google && google.accounts && google.accounts.id) return ok(); const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true; sc.onload = () => ok(); sc.onerror = () => { gisP = null; no(new Error('載入 Google 登入失敗,請檢查網絡')); }; document.head.append(sc); }));
async function gisBtn(host) {
  try { await gisLoad(); } catch (e) { host.textContent = e.message; return; }
  google.accounts.id.initialize({ client_id: GD.cid, auto_select: false, ux_mode: 'popup', callback: async (r) => {
    host.style.opacity = 0.5;
    try {
      const j = await gdCall('login', { credential: r.credential });
      if (j.status === 'pending') { LIB.pend = j.user; LIB.msg = ''; renderHome(); return; }
      try { localStorage.setItem('flgd', j.session); } catch (e) { /* ignore */ }
      LIB.pend = null; LIB.msg = ''; LIB.user = j.user; LIB.st = 'idle'; libLoad();
    } catch (e) { LIB.msg = e.message; renderHome(); }
  } });
  host.textContent = ''; google.accounts.id.renderButton(host, { theme: 'outline', size: 'large', text: 'signin_with', locale: 'zh-TW', width: 260 });
}
function libLogout() { libForget(true); try { window.google && google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ } LIB.st = 'login'; renderHome(); toast('已登出,本機範本已清除'); }
function libLoginBox(box) {
  const lb = el('div', 'lgn'), p = LIB.pend;
  lb.append(el('b', '', p ? '未獲授權' : '範本庫需要登入'));
  if (p) {
    lb.append(el('p', 'hint', (p.name ? p.name + ' · ' : '') + p.email), el('p', 'hint err', '呢個 Gmail 未登記,請搵主管喺範本庫「名單」批准,批准後再登入一次。'));
    lb.append(btn('轉另一個 Google 帳戶／再試', '', () => { LIB.pend = null; try { google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ } renderHome(); }));
  } else {
    lb.append(el('p', 'hint', '請用已登記嘅 Gmail 登入。喺範本庫網站或者 PDF編輯器登入過嘅話,呢度會自動登入。'));
    const gb = el('div', 'gbtn'); gb.textContent = '載入中…'; lb.append(gb); gisBtn(gb);
    if (LIB.msg) lb.append(el('p', 'hint err', LIB.msg));
  }
  box.append(lb);
}
const libKey = (t) => String(t.tid || t.id);
const libVers = () => lsGet('nxl-libver', {});
async function libLoad(manual) {
  if (LIB.st === 'load') return; manual = manual === true;
  if (!gdSess()) { LIB.st = 'login'; LIB.list = []; renderHome(); return; }
  const prev = {}; for (const t of LIB.list) prev[libKey(t)] = t.version; LIB.st = 'load';
  if (!LIB.list.length) { const c = lsGet('nxl-lib', null); if (c && c.list) { LIB.list = c.list; LIB.t = c.t; } }   // 先即刻顯示上次清單,背景更新
  renderHome();
  try {
    const j = await gdCall('list'), arr = j.items; if (j.user) LIB.user = j.user;
    LIB.list = (Array.isArray(arr) ? arr : []).filter((x) => x.active === true && x.draft === false); LIB.t = Date.now(); LIB.st = 'ok';
    try { localStorage.setItem('nxl-lib', JSON.stringify({ t: LIB.t, list: LIB.list })); } catch (e) { lsSet('nxl-lib', { t: LIB.t, list: LIB.list.map(({ thumb, ...x }) => x) }); }   // 縮圖太大放唔落就唔存縮圖
    if (manual) { const n = LIB.list.filter((t) => prev[libKey(t)] != null && t.version > prev[libKey(t)]).length; toast(n ? n + ' 份範本有新版' : '範本清單已經係最新'); }
  } catch (e) {
    if (e.code === 'auth' || e.code === 'pending') { libForget(e.code === 'auth'); LIB.st = 'login'; LIB.msg = e.code === 'auth' ? e.message : ''; LIB.pend = e.code === 'pending' ? e.user : null; renderHome(); return; }
    if (manual) toast(e.net ? '連唔到範本庫,請檢查網絡' : e.message);
    LIB.st = LIB.list.length ? 'off' : 'err';
  }
  const pend = new URLSearchParams(location.search).get('tpl'); if (pend && !S.pages.length) { const t = LIB.list.find((x) => libKey(x) === pend); history.replaceState(null, '', location.pathname); if (t) { libOpen(t); return; } }
  renderHome();
}
function libRender(box) {
  if (LIB.st === 'login' || (LIB.st === 'idle' && !gdSess())) { LIB.st = 'login'; libLoginBox(box); return; }
  const ls = el('div', 'ls'), rf = el('button', 'rf' + (LIB.st === 'load' ? ' spin' : '')); rf.type = 'button'; rf.title = '重新讀取範本清單'; rf.innerHTML = '<svg class="i" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>'; rf.onclick = () => libLoad(true);
  const tm = LIB.t ? new Date(LIB.t).toLocaleString('zh-HK', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  if (LIB.st === 'load') ls.append(el('span', 'pill', '更新中…'));
  else if (LIB.st === 'ok') ls.append(el('span', 'pill ok', '已連線'), el('span', '', `共 ${LIB.list.length} 份 · ${tm} 更新`));
  else if (LIB.st === 'off') ls.append(el('span', 'pill warn', '離線'), el('span', '', `顯示 ${tm} 嘅清單`));
  else if (LIB.st === 'err') ls.append(el('span', 'pill warn', '讀取唔到範本庫'));
  ls.append(rf);
  const lo = el('button', 'lo', '登出'); lo.type = 'button'; lo.title = (LIB.user && LIB.user.email ? LIB.user.email + ' · ' : '') + '登出並清除本機範本'; lo.onclick = libLogout; ls.append(lo);
  box.append(ls);
  if (!LIB.list.length) { if (LIB.st === 'idle') libLoad(); else if (LIB.st === 'ok') box.append(el('p', 'empty', '範本庫未有範本')); return; }
  const cats = ['全部', ...new Set(LIB.list.map((t) => t.category || '未分類'))]; if (!cats.includes(LIB.cat)) LIB.cat = '全部';
  const cb = el('div', 'cats'); for (const c of cats) { const b = el('button', c === LIB.cat ? 'on' : '', c); b.type = 'button'; b.onclick = () => { LIB.cat = c; renderHome(); }; cb.append(b); } box.append(cb);
  const g = el('div', 'grid'), vers = libVers();
  for (const t of LIB.list.filter((x) => LIB.cat === '全部' || (x.category || '未分類') === LIB.cat)) {
    const lv = vers[libKey(t)], old = lv != null && lv < t.version, c = el('button', 'tc' + (old ? ' old' : '')); c.type = 'button'; c.title = t.name;
    const tt = el('div', 'tt'); if (t.thumb) { const im = new Image(); im.loading = 'lazy'; im.alt = ''; im.src = t.thumb; im.onerror = () => im.remove(); tt.append(im); } else tt.textContent = 'PDF';
    if (old) tt.append(el('span', 'bd', '要更新')); else if (lv != null) tt.append(el('span', 'bd loc', '已存本機'));
    c.append(tt, el('div', 'tn', t.name), el('div', 'tm', old ? `本機 v${lv} → 新版 v${t.version}` : 'v' + t.version + (t.field_count ? ' · ' + t.field_count + ' 個欄位' : '')));
    c.onclick = () => libOpen(t); g.append(c);
  }
  box.append(g);
}
async function libFetch(t) {   // 經 Apps Script 一次過返嚟(base64),冇進度
  const { b64 } = await gdCall('file', { id: t.file_path }); const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: 'application/pdf' });
}
async function libOpen(t, upd) {
  const k = libKey(t); let c = null; try { c = await tx('lib', 'readonly', (s) => s.get(k)); } catch (e) { /* ignore */ }
  const openIt = (blob) => openDoc(new Uint8Array(blob), t.name + '.pdf', null);
  if (c && c.blob && c.ver >= t.version) { await openIt(await c.blob.arrayBuffer()); return; }
  if (c && c.blob && !upd) {
    const { body, foot } = modal('「' + t.name + '」有新版'); const p = el('p'); p.append(el('s', '', '本機 v' + c.ver), document.createTextNode(' → '), el('b', '', 'v' + t.version)); body.append(p, el('p', 'hint', '舊版已停用,要更新先可以開。'));
    foot.append(btn('取消', '', closeModal), btn('更新並開啟', 'p', () => { closeModal(); libOpen(t, true); })); return;
  }
  if (LIB.busy) return; LIB.busy = true; let err = null;
  try {
    const blob = await withBusy('下載「' + t.name + '」…', async () => { try { return await libFetch(t); } catch (e) { err = e; return null; } });
    if (!blob) throw err || new Error('下載失敗');
    await tx('lib', 'readwrite', (s) => s.put({ id: k, ver: t.version, blob, t: Date.now() })); const v = libVers(); v[k] = t.version; lsSet('nxl-libver', v);
    await openIt(await blob.arrayBuffer());
  } catch (e) {
    if (e.code === 'auth' || e.code === 'pending') { toast(e.message, 4000); LIB.st = 'idle'; libLoad(); return; }
    if (c && c.blob) { const { body, foot } = modal('未能更新「' + t.name + '」'); body.append(el('p', 'hint', '連唔到網絡。舊版 v' + c.ver + ' 已停用,請連線後再試。')); foot.append(btn('關閉', '', closeModal), btn('重試', 'p', () => { closeModal(); libOpen(t, true); })); }
    else toast('下載唔到範本(請檢查網絡)', 4000);
  } finally { LIB.busy = false; }
}

/* ================================================================ 介面狀態 */
function showDoc() { S.homeOpen = false; S.sel = null; renderAll(); setTool('select'); updUI(); }
function updUI() {
  const has = S.pages.length > 0, home = !has || S.homeOpen;
  const hm = $('#home'), wasHidden = hm.hidden; hm.hidden = !home; if (home && wasHidden) renderHome();
  for (const id of ['#b-save', '#b-save-dd', '#b-share', '#b-print', '#b-print-dd']) $(id).disabled = !has;
  for (const b of $$('.tool')) b.disabled = !has || home;
  $('#b-undo').disabled = !S.und.length || home; $('#b-redo').disabled = !S.red.length || home;
  const dn = $('#docname'); dn.textContent = ''; if (has) { dn.append(el('b', '', S.name || '未命名.pdf')); dn.append(document.createTextNode(S.dirty ? ' · 未儲存' : '')); }
  $('#bot').style.visibility = has && !home ? '' : 'hidden'; $('#fmt').style.display = home ? 'none' : '';
  document.title = has ? (S.dirty ? '● ' : '') + (S.name || '') + ' — NXPDF-Lite' : 'NXPDF-Lite';
}
addEventListener('keydown', (e) => {
  const inField = e.target.closest && e.target.closest('input,textarea,select'), mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); doSave(e.shiftKey ? 'as' : 'save'); return; }
  if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); doPrint(); return; }
  if (mod && e.key.toLowerCase() === 'f' && S.pages.length) { e.preventDefault(); searchDlg(); return; }
  if (mod && e.key.toLowerCase() === 'o') { e.preventDefault(); pickOpen(); return; }
  if (inField) return;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (e.key === 'Escape') { if (!$('#mback').hidden) { closeModal(); return; } closeMenu(); if (S.sel) select(null); else setTool('select'); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && S.sel) { e.preventDefault(); delObj(S.sel); return; }
  if (S.sel && e.key.startsWith('Arrow')) { const o = objById(S.sel), st = e.shiftKey ? 10 : 1, dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy = e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0; o.x += dx; o.y += dy; if (o.pts) o.pts = o.pts.map((q) => [q[0] + dx, q[1] + dy]); redrawObj(o); commit(); e.preventDefault(); }
});
addEventListener('beforeunload', (e) => { if (S.dirty && S.pages.length) { saveDraft(); e.preventDefault(); e.returnValue = ''; } });
addEventListener('resize', () => { if (S.pages.length && innerWidth < 760 && S.z * Math.max(...S.pages.map((p) => p.W || 0)) > innerWidth) fitWidth(); });
updUI(); renderHome();
if (new URLSearchParams(location.search).get('tpl')) { homeView = 'lib'; libLoad(); }
else if (homeView === 'lib') libLoad();
Object.assign(S, { api: { openDoc, buildPdf, fillSrc, imagePdf, qpdf, setTool, addObj, libLoad, doSave } });
})();
