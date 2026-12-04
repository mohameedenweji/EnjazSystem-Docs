// إنجاز رَصْد: مشاركة فاتورة المبيعات أو المرتجع من التطبيق.
// الفاتورة تُرسم بنفس تصميم SalesInvoiceA5PrintService في منظومة إنجاز (A5 أفقي، 12 صنفاً في الصفحة)
// وتُصدَّر PDF أو صورة PNG للمشاركة عبر واتساب من قائمة المشاركة في الآيفون.
window.RasdInvoiceShare = function (ctx) {
  'use strict';
  const { api, esc, N, openSheet, toast, dayKey } = ctx;
  const sheet = document.getElementById('sheet');
  const svg = (p, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'
  };
  const n2 = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const n3 = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const abs = v => Math.abs(Number(v || 0));
  let cur = null; // { key, files, back }

  /* ---------- أدوات الرسم (بوحدات WPF 1/96 بوصة) ---------- */
  const PW = 793.70, PH = 559.37, ROWS = 12, SCALE = 2.6;
  const FONT = '"IBM Plex Sans Arabic"', BOLD = 700, SEMI = 600;
  const LH = s => s * 1.33;

  async function fontsReady() {
    try { await Promise.all([BOLD, SEMI].map(w => document.fonts.load(`${w} 12px ${FONT}`, 'فاتورة مبيعات 0123'))); } catch (e) { /* الخط الاحتياطي */ }
  }
  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  // حدود WPF ترسم داخل المستطيل، فنزيح الخط بنصف سمكه
  function box(g, x, y, w, h, r, fill, stroke, lw) {
    rr(g, x + lw / 2, y + lw / 2, w - lw, h - lw, Math.max(0, r - lw / 2));
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function fit(g, s, w) {
    s = String(s ?? '');
    if (g.measureText(s).width <= w) return s;
    while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1);
    return s + '…';
  }
  function font(g, size, weight) { g.font = `${weight} ${size}px ${FONT}`; }
  function txt(g, s, x, y, w, size, weight, color, align) {
    font(g, size, weight);
    g.fillStyle = color; g.direction = 'rtl'; g.textBaseline = 'middle'; g.textAlign = align;
    const ax = align === 'right' ? x + w : align === 'left' ? x : x + w / 2;
    g.fillText(fit(g, s, w), ax, y + LH(size) / 2);
  }
  // التفاف النص مثل TextWrapping.Wrap (بحد أقصى سطرين حتى لا تطغى الملاحظات الطويلة على الفاتورة)
  function wrap(g, s, w, size, weight, max) {
    font(g, size, weight);
    const words = String(s ?? '').split(/\s+/).filter(Boolean), lines = [];
    let line = '';
    for (const word of words) {
      const t = line ? line + ' ' + word : word;
      if (!line || g.measureText(t).width <= w) line = t;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    if (lines.length > max) { lines.length = max; lines[max - 1] += ' …'; }
    return lines.length ? lines : [''];
  }

  /* ---------- الصفحة: نفس BuildDocument في SalesInvoiceA5PrintService ---------- */
  function drawPage(g, inv, rows, pageNo, pageCount) {
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, PW, PH);
    // Border: هامش 17×15، سمك 1.1، زوايا 8، حشوة 10
    const ox = 17, oy = 15, ow = PW - 34, oh = PH - 30;
    box(g, ox, oy, ow, oh, 8, '#FFFFFF', '#111827', 1.1);
    const L = ox + 1.1 + 10, T = oy + 1.1 + 10, W = ow - 2.2 - 20, B = oy + oh - 1.1 - 10;
    const isReturn = inv.kind === 'return';
    const accent = isReturn ? '#B91C1C' : '#15803D', light = isReturn ? '#FEF2F2' : '#ECFDF5';

    // الرأس: أعمدة 1.2 : 1.4 : 1.2 والعمود الأول على اليمين
    const cw = W / 3.8, c1 = cw * 1.2, c2 = cw * 1.4;
    const xR = L + W - c1, xM = L + c1, xL = L;
    let y = T;
    txt(g, 'منظومة إنجاز', xR, y, c1, 18, BOLD, '#111827', 'right');
    txt(g, 'المبيعات والزبائن', xR, y + LH(18), c1, 10, BOLD, '#4B5563', 'right');
    const titleH = 1 + 5 + LH(24) + LH(11) + 5 + 1;
    box(g, xM + 6, y, c2 - 12, titleH, 10, light, accent, 1);
    txt(g, isReturn ? 'مسترجع مبيعات' : 'فاتورة مبيعات', xM + 6 + 1 + 8, y + 1 + 5, c2 - 12 - 18, 24, BOLD, accent, 'center');
    txt(g, isReturn ? 'Sales Return' : 'Sales Invoice', xM + 6 + 1 + 8, y + 1 + 5 + LH(24), c2 - 12 - 18, 11, BOLD, '#111827', 'center');
    txt(g, 'رقم المستند: ' + (inv.invoice_number || inv.invoice_id), xL, y, c1, 11, BOLD, '#111827', 'left');
    txt(g, 'التاريخ: ' + (inv.invoice_date ? '\u2066' + dayKey(new Date(inv.invoice_date)) + '\u2069' : ''), xL, y + LH(11), c1, 10.5, BOLD, '#374151', 'left');
    y += Math.max(LH(18) + LH(10), titleH, LH(11) + LH(10.5)) + 8;

    // معلومات: الزبون | طريقة الدفع | ملاحظات
    y += infoRow(g, L, y, W, [['الزبون', inv.party_name || 'الزبون النقدي'], ['طريقة الدفع', inv.payment_caption || ''], ['ملاحظات', (inv.notes || '').trim() || '-']]) + 7;

    // جدول الأصناف
    const cols = [0.7, 2.5, 0.8, 0.7, 0.8, 0.8, 0.8], sumC = cols.reduce((a, b) => a + b, 0);
    const colX = []; let acc = L + W;
    cols.forEach(f => { const w = W * f / sumC; acc -= w; colX.push([acc, w]); });
    const rowH = 23;
    const cell = (s, i, size, weight, align, bg) => {
      const [x, w] = colX[i];
      g.fillStyle = bg; g.fillRect(x, y, w, rowH);
      g.strokeStyle = '#CBD5E1'; g.lineWidth = .45; g.strokeRect(x + .225, y + .225, w - .45, rowH - .45);
      txt(g, s, x + .45 + 3, y + .45 + 2, w - .9 - 6, size, weight, '#111827', align);
    };
    ['الكود', 'الصنف', 'الوحدة', 'الكمية', 'السعر', 'الإجمالي', 'الصافي'].forEach((h, i) => cell(h, i, 8.5, BOLD, 'center', '#E5E7EB'));
    y += rowH;
    rows.forEach(l => {
      const sub = abs(l.total), net = sub - abs(l.discount);
      cell(l.code || '', 0, 8.2, SEMI, 'center', '#FFFFFF');
      cell(l.name || '', 1, 8.2, SEMI, 'right', '#FFFFFF');
      cell(l.uom || '', 2, 8.2, SEMI, 'center', '#FFFFFF');
      cell(n2(abs(l.qty)), 3, 8.2, SEMI, 'center', '#FFFFFF');
      cell(n3(abs(l.price)), 4, 8.2, SEMI, 'center', '#FFFFFF');
      cell(n2(sub), 5, 8.2, SEMI, 'center', '#FFFFFF');
      cell(n2(net), 6, 8.2, SEMI, 'center', '#FFFFFF');
      y += rowH;
    });

    // التذييل ثم الإجماليات فوقه (صفوف Auto في أسفل الشبكة)
    const multi = pageCount > 1;
    const footY = B - LH(8.5);
    txt(g, 'هذا المستند مستخرج آليًا من منظومة إنجاز.' + (multi ? ` صفحة ${pageNo} من ${pageCount}` : ''), L, footY, W, 8.5, BOLD, '#4B5563', 'center');
    if (pageNo === pageCount) {
      const cells = [['الإجمالي', n2(inv.sub_total)], ['الخصم', n2(inv.discount_total)], ['الصافي', n2(inv.net_total) + ' د.ل']];
      const h = infoRow(g, L, 0, W, cells, true);
      infoRow(g, L, footY - 6 - h, W, cells);
    }
  }

  // صف خلايا AddInfoCell: هامش 2، حد 0.7، زوايا 6، حشوة 5×3، نص 9 عريض في الوسط. يُرجع الارتفاع
  function infoRow(g, L, y, W, cells, measureOnly) {
    const w = W / cells.length, tw = w - 4 - 1.4 - 10;
    const lines = cells.map(([l, v]) => wrap(g, l + ' : ' + v, tw, 9, BOLD, 2));
    const inner = Math.max(...lines.map(x => x.length)) * LH(9);
    const h = 2 + .7 + 3 + inner + 3 + .7 + 2;
    if (measureOnly) return h;
    cells.forEach((_, i) => {
      const x = L + W - (i + 1) * w;
      box(g, x + 2, y + 2, w - 4, h - 4, 6, '#F8FAFC', '#CBD5E1', .7);
      lines[i].forEach((s, k) => txt(g, s, x + 2 + .7 + 5, y + 2 + .7 + 3 + k * LH(9), tw, 9, BOLD, '#111827', 'center'));
    });
    return h;
  }

  async function buildPages(inv, items) {
    await fontsReady();
    const count = Math.max(1, Math.ceil(items.length / ROWS)), pages = [];
    for (let i = 0; i < count; i++) {
      const cv = document.createElement('canvas');
      cv.width = Math.round(PW * SCALE); cv.height = Math.round(PH * SCALE);
      const g = cv.getContext('2d');
      g.scale(SCALE, SCALE);
      drawPage(g, inv, items.slice(i * ROWS, (i + 1) * ROWS), i + 1, count);
      pages.push(cv);
    }
    return pages;
  }

  const blobOf = (cv, type, q) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('تعذر إنشاء الصورة')), type, q));

  // PDF بسيط بدون مكتبات: كل صفحة صورة JPEG بمقاس A5 أفقي (595.3 × 419.5 نقطة)
  async function makePdf(pages) {
    const enc = new TextEncoder(), parts = [], offs = [];
    let len = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
    const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
    const w = (PW * 0.75).toFixed(2), h = (PH * 0.75).toFixed(2);
    const n = pages.length, kids = [];
    for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
    put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => put(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`));
    for (let i = 0; i < n; i++) {
      const jpg = new Uint8Array(await (await blobOf(pages[i], 'image/jpeg', 0.92)).arrayBuffer());
      const pg = 3 + i * 3, ct = pg + 1, im = pg + 2;
      const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
      obj(pg, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
      obj(ct, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
      obj(im, () => { put(`<< /Type /XObject /Subtype /Image /Width ${pages[i].width} /Height ${pages[i].height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); put(jpg); put('\nendstream'); });
    }
    const total = 3 + n * 3, xref = len;
    let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
    for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    put(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  // الأصناف والملاحظات تُطلب عند الحاجة فقط. notes تحتاج ملف 007، وبدونه نكمل بالأصناف وحدها
  async function loadDetails(inv) {
    const q = '&kind=eq.' + inv.kind + '&invoice_id=eq.' + inv.invoice_id;
    try { const r = await api('rasd_invoices?select=items,notes' + q); return r[0] || {}; }
    catch (e) { if (e.message === 'auth' || !/400|42703|notes/.test(e.message || '')) throw e; }
    const r = await api('rasd_invoices?select=items' + q); return r[0] || {};
  }

  /* ---------- المعاينة والمشاركة ---------- */
  async function open(inv, back) {
    if (!inv || (inv.kind !== 'sale' && inv.kind !== 'return')) return;
    const key = inv.kind + ':' + inv.invoice_id;
    cur = { key, files: null, back };
    const title = inv.kind === 'return' ? 'مسترجع مبيعات' : 'فاتورة مبيعات';
    openSheet(`<h4>${title} ${N('#' + esc(inv.invoice_number || inv.invoice_id))}</h4><div class="empty">جارٍ تجهيز الفاتورة…</div>`);
    try {
      const det = await loadDetails(inv);
      const full = Object.assign({}, inv, { notes: det.notes || '' }), items = det.items || [];
      const pages = await buildPages(full, items);
      if (!cur || cur.key !== key) return;
      const safe = String(full.party_name || '').replace(/[\\/:*?"<>|]+/g, ' ').trim();
      const base = `${title} ${full.invoice_number || full.invoice_id}${safe ? ' - ' + safe : ''}`;
      const pdf = await makePdf(pages);
      const imgs = [];
      for (let i = 0; i < pages.length; i++) imgs.push(new File([await blobOf(pages[i], 'image/png')], base + (pages.length > 1 ? ` (${i + 1})` : '') + '.png', { type: 'image/png' }));
      cur.files = { pdf: new File([pdf], base + '.pdf', { type: 'application/pdf' }), imgs };
      if (!sheet.classList.contains('on') || !cur || cur.key !== key) return;
      const urls = imgs.map(f => URL.createObjectURL(f));
      openSheet(`<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px"><div style="min-width:0"><div class="sub">${N(pages.length)} ${pages.length > 1 ? 'صفحات' : 'صفحة'} · A5 أفقي · نفس فاتورة منظومة إنجاز</div><h4>${title} ${N('#' + esc(full.invoice_number || full.invoice_id))}</h4></div>${back ? '<button class="chip" data-invs-act="back">رجوع</button>' : ''}</div>
        <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px">${urls.map(u => `<img src="${u}" alt="صورة الفاتورة" style="width:100%;border-radius:8px;display:block;background:#fff;box-shadow:0 6px 24px -8px rgba(0,0,0,.6)">`).join('')}</div>
        ${items.length ? '' : '<p class="sub" style="text-align:center;margin-bottom:10px">لم تصل أصناف هذه الفاتورة بعد من المزامنة</p>'}
        <div style="display:flex;flex-direction:column;gap:10px">
          <button class="btn-gold" data-invs-act="img" style="display:flex;align-items:center;justify-content:center;gap:8px">${svg(IC.share, 20)} مشاركة الفاتورة كصورة</button>
          <button class="btn-ghost" data-invs-act="pdf" style="display:flex;align-items:center;justify-content:center;gap:8px">${svg(IC.image, 18)} مشاركة PDF</button>
        </div>
        <p class="sub" style="text-align:center;margin-top:10px">بعد الضغط اختر واتساب من قائمة المشاركة ثم اختر جهة الاتصال</p>`);
    } catch (e) {
      if (e.message !== 'auth') toast(e.message && !/^\d/.test(e.message) ? e.message : 'تعذر تجهيز الفاتورة');
    }
  }

  async function share(kind) {
    const f = cur && cur.files; if (!f) return;
    const files = kind === 'pdf' ? [f.pdf] : f.imgs;
    try {
      if (navigator.canShare && navigator.canShare({ files })) { await navigator.share({ files, title: files[0].name }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    // متصفح لا يدعم مشاركة الملفات: نفتح الملف ليُحفظ أو يُشارك يدوياً
    const a = document.createElement('a');
    a.href = URL.createObjectURL(files[0]); a.download = files[0].name; a.target = '_blank';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function click(d) {
    if (d.invsAct === 'img') { share('img'); return true; }
    if (d.invsAct === 'pdf') { share('pdf'); return true; }
    if (d.invsAct === 'back') { const b = cur && cur.back; cur = null; if (b) b(); return true; }
    return false;
  }

  return { open, click, icon: (s = 17) => svg(IC.share, s) };
};
