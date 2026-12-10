/* NXPDF-Lite:極簡 PDF writer(唔用 pdf-lib)。
   只識砌:頁面、內容流、圖片 XObject(JPEG / RGB+透明度)、透明度 ExtGState。
   輸出一定有正確 xref,俾 qpdf 再處理(疊加、填表、合併)。 */
(function (root) {
  const enc = new TextEncoder();
  const latin1 = (s) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; };
  const num = (n) => { if (!isFinite(n)) n = 0; const r = Math.round(n * 1000) / 1000; return String(Object.is(r, -0) ? 0 : r); };

  async function deflate(bytes) {
    if (typeof CompressionStream !== 'undefined') {
      const cs = new CompressionStream('deflate'), w = cs.writable.getWriter(); w.write(bytes); w.close();
      return new Uint8Array(await new Response(cs.readable).arrayBuffer());
    }
    return new Uint8Array(require('zlib').deflateSync(bytes));   // Node 測試用
  }

  class PdfW {
    constructor() { this.objs = []; this.pages = []; }
    alloc() { this.objs.push(null); return this.objs.length; }
    set(id, dict, stream) { this.objs[id - 1] = { dict, stream }; return id; }
    add(dict, stream) { return this.set(this.alloc(), dict, stream); }
    /* 圖片:jpeg = Uint8Array(DCTDecode);或者 rgb / alpha(未壓縮,會 deflate) */
    async image({ w, h, jpeg, rgb, alpha }) {
      let smask = '';
      if (alpha) { const a = await deflate(alpha); smask = ' /SMask ' + this.add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${a.length} >>`, a) + ' 0 R'; }
      if (jpeg) return this.add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode${smask} /Length ${jpeg.length} >>`, jpeg);
      const d = await deflate(rgb);
      return this.add(`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode${smask} /Length ${d.length} >>`, d);
    }
    /* 一頁:box = [x1 y1 x2 y2];res = { images: {Im1: id}, gs: {G1: {ca, CA, bm}} };content = 字串 */
    async page(box, content, res = {}, rotate = 0) {
      const xo = Object.entries(res.images || {}).map(([k, v]) => `/${k} ${v} 0 R`).join(' ');
      const gs = Object.entries(res.gs || {}).map(([k, g]) => `/${k} << /Type /ExtGState /ca ${num(g.ca ?? 1)} /CA ${num(g.CA ?? 1)}${g.bm ? ' /BM /' + g.bm : ''} >>`).join(' ');
      const c = await deflate(latin1(content || ''));
      const cid = this.add(`<< /Length ${c.length} /Filter /FlateDecode >>`, c);
      const pid = this.alloc();
      this.pages.push(pid);
      this.set(pid, `<< /Type /Page /Parent PAGES /MediaBox [${box.map(num).join(' ')}]${rotate ? ' /Rotate ' + rotate : ''} /Resources << ${xo ? '/XObject << ' + xo + ' >> ' : ''}${gs ? '/ExtGState << ' + gs + ' >> ' : ''}>> /Contents ${cid} 0 R >>`);
      return pid;
    }
    bytes() {
      const pagesId = this.alloc(), catId = this.alloc();
      this.set(pagesId, `<< /Type /Pages /Kids [${this.pages.map((p) => p + ' 0 R').join(' ')}] /Count ${this.pages.length} >>`);
      this.set(catId, `<< /Type /Catalog /Pages ${pagesId} 0 R >>`);
      const parts = [latin1('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n')], off = []; let len = parts[0].length;
      this.objs.forEach((o, i) => {
        off.push(len);
        const head = latin1(`${i + 1} 0 obj\n` + o.dict.replace('/Parent PAGES', `/Parent ${pagesId} 0 R`) + (o.stream ? '\nstream\n' : '\nendobj\n'));
        parts.push(head); len += head.length;
        if (o.stream) { const tail = latin1('\nendstream\nendobj\n'); parts.push(o.stream, tail); len += o.stream.length + tail.length; }
      });
      const n = this.objs.length + 1;
      const xref = `xref\n0 ${n}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${n} /Root ${catId} 0 R >>\nstartxref\n${len}\n%%EOF\n`;
      parts.push(latin1(xref));
      const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    }
  }
  const api = { PdfW, num, deflate, latin1, enc };
  if (typeof module !== 'undefined') module.exports = api; else root.PDFW = api;
})(typeof window !== 'undefined' ? window : globalThis);
