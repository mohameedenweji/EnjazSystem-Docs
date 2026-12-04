// إنجاز رَصْد: مشاركة فاتورة المبيعات أو المرتجع من التطبيق.
// الفاتورة تُرسم بنفس فاتورة برنامج المبيعات بحجم A5 (المصدر الموحد SalesInvoiceDocument +
// CodeReportDocumentFactory في EnjazSystem، النموذج القياسي) وتُصدَّر PNG أو PDF للمشاركة عبر واتساب.
// ملاحظة WPF: الصفحة RightToLeft معكوسة بالكامل، فـ TextAlignment.Left يظهر يميناً و Right يظهر يساراً.
window.RasdInvoiceShare = function (ctx) {
  'use strict';
  const { api, esc, N, openSheet, toast, TZ } = ctx;
  const sheet = document.getElementById('sheet');
  const svg = (p, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'
  };
  const num = v => Number(v || 0);
  // Money في برنامج المبيعات: "#,0.###"
  const money = v => num(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
  const dtFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const stamp = d => { const p = Object.fromEntries(dtFmt.formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`; };
  const ltr = s => '⁦' + s + '⁩';
  let cur = null;      // { key, files, back }
  let branches = null; // rasd_branches.print حسب الفرع

  /* ---------- أدوات الرسم بوحدات WPF (1/96 بوصة) ---------- */
  const PW = 559.37, PH = 793.70, SCALE = 2.8;              // A5 عمودي
  const M = { l: 12, t: 10, r: 12, b: 8 };                  // GetMargin(A5)
  const CW = PW - M.l - M.r, CH = PH - M.t - M.b;
  const FONT = 'Rubik, Tahoma, "Segoe UI", sans-serif';      // ReportFontFamily
  const LHF = 1.185;                                        // تباعد أسطر خط Rubik كما في WPF
  const LH = s => Math.max(s, 7) * LHF;
  const BOLD = 700, XBOLD = 800, INK = '#000000';

  async function fontsReady() {
    try { await Promise.all([BOLD, XBOLD].map(w => document.fonts.load(`${w} 12px Rubik`, 'فاتورة مبيعات 0123'))); } catch (e) { /* خط احتياطي */ }
  }
  function font(g, size, weight) { g.font = `${weight} ${Math.max(size, 7)}px ${FONT}`; }
  function fit(g, s, w) {
    s = String(s ?? '');
    if (g.measureText(s).width <= w) return s;
    while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1);
    return s + '…';
  }
  function wrap(g, s, w, size, weight) {
    font(g, size, weight);
    const words = String(s ?? '').split(/\s+/).filter(Boolean), lines = [];
    let line = '';
    for (const word of words) {
      const t = line ? line + ' ' + word : word;
      if (!line || g.measureText(t).width <= w) line = t; else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }
  // align بصري: right | center | left
  function line(g, s, x, y, w, size, weight, align, nowrapFit = true) {
    font(g, size, weight);
    g.fillStyle = INK; g.direction = 'rtl'; g.textBaseline = 'middle'; g.textAlign = align;
    const ax = align === 'right' ? x + w : align === 'left' ? x : x + w / 2;
    g.fillText(nowrapFit ? fit(g, s, w) : s, ax, y + LH(size) / 2);
  }
  function lines(g, arr, x, y, w, size, weight, align) { arr.forEach((s, i) => line(g, s, x, y + i * LH(size), w, size, weight, align)); return arr.length * LH(size); }
  function hline(g, x, y, w, t, color) { g.fillStyle = color || INK; g.fillRect(x, y, w, t); }
  function rectStroke(g, x, y, w, h, t, color) { g.strokeStyle = color || INK; g.lineWidth = t; g.strokeRect(x + t / 2, y + t / 2, w - t, h - t); }

  /* ---------- تعريف الفاتورة: نفس SalesInvoiceDocument.CreateReport ---------- */
  function definition(inv, items, br) {
    const p = inv.print || {}, isReturn = inv.kind === 'return';
    const d = {
      title: isReturn ? 'مرتجع مبيعات' : 'فاتورة مبيعات',
      subtitle: isReturn ? 'Sales Refund' : 'Sales Invoice',
      branchName: (br && br.name) || 'Enjaz System',
      branchAddress: (br && br.address) || '',
      branchPhone: (br && br.phone) || '',
      footer: (br && br.footer) || 'شكراً لزيارتكم',
      number: String(inv.invoice_number || inv.invoice_id || ''),
      date: inv.invoice_date ? stamp(new Date(inv.invoice_date)) : '',
      info: [], rows: [], totals: []
    };
    d.info.push(['رقم الفاتورة', d.number]);
    if (num(p.show_order_number) === 1 && num(p.order_number) > 0) d.info.push(['رقم الطلب', String(p.order_number)]);
    d.info.push(['التاريخ', ltr(d.date)]);
    d.info.push(['الزبون', inv.party_name || 'الزبون النقدي']);
    if (num(p.customer_id) > 0 && Math.round(num(p.customer_balance) * 1000) / 1000 > 0) d.info.push(['الرصيد الحالي', money(p.customer_balance)]);
    d.info.push(['طريقة الدفع', p.payment != null ? p.payment : (inv.payment_caption || '')]);
    d.info.push(['الموظف', inv.created_by || '']);
    items.forEach((l, i) => d.rows.push([String(i + 1), l.name || '', l.uom || '', money(l.qty), money(l.price), money(Math.abs(num(l.discount))), money(num(l.total) - Math.abs(num(l.discount)))]));
    const sub = p.sub_total != null ? p.sub_total : inv.sub_total, disc = p.discount_total != null ? p.discount_total : inv.discount_total, net = p.net_total != null ? p.net_total : inv.net_total;
    d.totals.push(['الإجمالي قبل الخصم', money(sub)], ['إجمالي الخصم', money(disc)], ['الصافي', money(net)]);
    d.totals.push(['المدفوع', money(p.paid != null ? p.paid : net)], ['الباقي', money(p.change)]);
    return d;
  }

  /* ---------- أجزاء الصفحة (كل دالة ترجع ارتفاعها، وترسم إن أُعطيت g) ---------- */
  // BuildHeader: أعمدة 1.25 | 1.40 | 1.25، خط سفلي 1.2، حشوة سفلية 6، هامش سفلي 6. الشعار بجانب الاسم (CompanyLogo)
  function header(g, d, y, logo) {
    const tw = CW / 3.9, c0 = tw * 1.25, c1 = tw * 1.40;
    const x0 = M.l + CW - c0, x1 = x0 - c1, x2 = M.l;
    const nameH = LH(15) + (d.branchAddress ? LH(8.5) : 0);
    const titleH = LH(16) + LH(8.5);
    const metaH = LH(9.5) + LH(8.5);
    let leftBlock = nameH, logoSize = 0;
    if (logo) { logoSize = Math.min(100, Math.max(72, nameH * 1.6)); leftBlock = Math.max(logoSize, nameH); }
    const inner = Math.max(leftBlock, titleH, metaH);
    const h = inner + 6 + 1.2 + 6;
    if (!g) return h;
    if (logo) {
      g.drawImage(logo.img, x0 + c0 - logoSize + (logoSize - logo.w * logoSize) / 2, y + (inner - logoSize) / 2 + (logoSize - logo.h * logoSize) / 2, logo.w * logoSize, logo.h * logoSize);
      const gap = 10 * logoSize / 52;
      font(g, 15, BOLD); let pw = g.measureText(d.branchName).width;
      if (d.branchAddress) { font(g, 8.5, BOLD); pw = Math.max(pw, g.measureText(d.branchAddress).width); }
      // StackPanel أفقي: الاسم لا يُقص ولا يلتف (يمتد كما في WPF)
      const px = x0 + c0 - logoSize - gap - pw, py = y + (inner - nameH) / 2;
      line(g, d.branchName, px, py, pw, 15, BOLD, 'left', false);
      if (d.branchAddress) line(g, d.branchAddress, px, py + LH(15), pw, 8.5, BOLD, 'left', false);
    } else {
      line(g, d.branchName, x0, y, c0, 15, BOLD, 'left');
      if (d.branchAddress) line(g, d.branchAddress, x0, y + LH(15), c0, 8.5, BOLD, 'left');
    }
    line(g, d.title, x1, y, c1, 16, BOLD, 'center');
    line(g, d.subtitle, x1, y + LH(16), c1, 8.5, BOLD, 'center');
    line(g, 'رقم: ' + (d.number || '-'), x2, y, c0, 9.5, BOLD, 'right');
    line(g, ltr(d.date), x2, y + LH(9.5), c0, 8.5, BOLD, 'right');
    hline(g, M.l, y + inner + 6, CW, 1.2, '#111827');
    return h;
  }
  // BuildInfoPanel: UniformGrid بثلاثة أعمدة، صناديق متساوية الارتفاع، نص 9.5 عريض في الوسط يلتف
  function info(g, d, y) {
    const cols = 3, cw = CW / cols, tw = cw - 2 - 1.4 - 10;
    const texts = d.info.map(([k, v]) => k + ' : ' + v);
    const ls = texts.map(t => wrap(g || ctx2(), t, tw, 9.5, BOLD));
    const cellH = 1 + .7 + 3 + Math.max(...ls.map(a => a.length)) * LH(9.5) + 3 + .7 + 1;
    const rows = Math.ceil(texts.length / cols), h = rows * cellH + 5;
    if (!g) return h;
    ls.forEach((a, i) => {
      const r = Math.floor(i / cols), c = i % cols, x = M.l + CW - (c + 1) * cw, yy = y + r * cellH;
      rectStroke(g, x + 1, yy + 1, cw - 2, cellH - 2, .7, '#CBD5E1');
      const th = a.length * LH(9.5), boxIn = cellH - 2 - 1.4 - 6;
      lines(g, a, x + 1 + .7 + 5, yy + 1 + .7 + 3, tw, 9.5, BOLD, 'center');
      void th; void boxIn;
    });
    return h;
  }
  // BuildFinancialTable: أعمدة ر.م | الصنف | الكمية | السعر | الإجمالي (0.36 | 2.95 | 0.58 | 0.74 | 0.82)
  const FC = [0.36, 2.95, 0.58, 0.74, 0.82], FS = FC.reduce((a, b) => a + b, 0);
  const colX = i => { let x = M.l + CW; for (let k = 0; k <= i; k++) x -= CW * FC[k] / FS; return [x, CW * FC[i] / FS]; };
  function tableHeader(g, y) {
    const h = 2 + 2 + LH(9.6) + 3 + 1.2 + 1;
    if (!g) return h;
    ['ر.م', 'الصنف', 'الكمية', 'السعر', 'الإجمالي'].forEach((t, i) => {
      const [x, w] = colX(i), pl = 1, pr = i === 1 ? 1 : 1, plv = i === 1 ? 0 : 1;
      line(g, t, x + plv, y + 2 + 2, w - pl - pr + (i === 1 ? 1 : 0), 9.6, XBOLD, i === 1 ? 'right' : 'center');
      hline(g, x, y + 2 + 2 + LH(9.6) + 3, w, 1.2);
    });
    return h;
  }
  function itemRow(g, r, y) {
    const [nx, nw] = colX(1);
    const nameLines = wrap(g || ctx2(), r[1], nw - 1, 11.7, BOLD);
    const h = Math.max(25, 3 + Math.max(nameLines.length * LH(11.7), LH(10.6), LH(10.2)) + 4) + 0;
    if (!g) return h;
    const cells = [[r[0], 10.2], [null, 11.7], [r[3], 10.6], [r[4], 10.6], [r[6], 10.6]];
    cells.forEach(([t, s], i) => {
      const [x, w] = colX(i);
      if (i === 1) lines(g, nameLines, nx, y + 3, nw - 1, 11.7, BOLD, 'right');
      else { g.save(); g.direction = 'ltr'; line(g, t, x + (i === 0 ? 0 : 1), y + 3, w - (i === 0 ? 1 : 2), s, BOLD, 'center'); g.restore(); }
      hline(g, x, y + h - .7, w, .7);
    });
    return h;
  }
  // BuildTotals: إطار 1.2، 4 أعمدة متساوية (عنوان | قيمة | عنوان | قيمة)، خلية 28 بحد 1
  function totals(g, d, y) {
    const rows = Math.ceil(d.totals.length / 2), cellH = Math.max(28, 5 + LH(11) + 5 + 2);
    const h = 3 + 1.2 + rows * cellH + 1.2 + 5;
    if (!g) return h;
    const top = y + 3, iw = CW - 2.4, cw = iw / 4;
    rectStroke(g, M.l, top, CW, rows * cellH + 2.4, 1.2, '#111827');
    d.totals.forEach(([k, v], i) => {
      const r = Math.floor(i / 2), pair = i % 2, yy = top + 1.2 + r * cellH;
      const lc = pair === 0 ? 0 : 2, vc = lc + 1;
      const lx = M.l + 1.2 + iw - (lc + 1) * cw, vx = M.l + 1.2 + iw - (vc + 1) * cw;
      rectStroke(g, lx, yy, cw, cellH, 1); rectStroke(g, vx, yy, cw, cellH, 1);
      line(g, k, lx + 6, yy + 6, cw - 12, 11, BOLD, 'left');
      line(g, v, vx + 6, yy + 6, cw - 12, 11, BOLD, 'center');
    });
    return h;
  }
  // BuildFooter: خط 1، سطر الشكر، الهاتف، رقم الصفحة، تاريخ الطباعة
  function footer(g, d, y, pageNo, pageCount, printed) {
    let h = 3 + 2 + 1 + 4;
    const parts = [];
    if (d.footer) parts.push([d.footer, 10, XBOLD, 2]);
    if (d.branchPhone) parts.push(['هاتف: ' + ltr(d.branchPhone), 9.5, XBOLD, 2]);
    if (pageCount > 1) parts.push([`صفحة ${pageNo} من ${pageCount}`, 8.5, BOLD, 0]);
    parts.push(['تاريخ الطباعة: ' + ltr(printed), 8.5, BOLD, 0]);
    parts.forEach(p => { h += LH(p[1]) + p[3]; });
    if (!g) return h;
    hline(g, M.l, y + 3 + 2, CW, 1);
    let yy = y + 3 + 2 + 1 + 4;
    parts.forEach(([t, s, w, mb]) => { line(g, t, M.l, yy, CW, s, w, 'center'); yy += LH(s) + mb; });
    return h;
  }
  function continuation(g, d, y, pageNo, pageCount) {
    const h = LH(9.5) + 4 + 1.2 + 6;
    if (!g) return h;
    line(g, `تتمة ${d.title} رقم ${d.number || '-'}  -  ${ltr(d.date)}  -  صفحة ${pageNo} من ${pageCount}`, M.l, y, CW, 9.5, BOLD, 'center');
    hline(g, M.l, y + LH(9.5) + 4, CW, 1.2, '#111827');
    return h;
  }
  let _m = null;
  function ctx2() { if (!_m) _m = document.createElement('canvas').getContext('2d'); return _m; }

  // PaginateRows + CodeReportPageSplitter
  function paginate(d, logo, printed) {
    const tableBase = tableHeader(null, 0) + 5, safety = 6;
    const first = header(null, d, 0, logo) + info(null, d, 0);
    const cont = continuation(null, d, 0, 2, 2);
    const foot = footer(null, d, 0, 1, 2, printed);
    const tot = totals(null, d, 0);
    const heights = d.rows.map(r => itemRow(null, r, 0));
    const avail = i => CH - (i === 0 ? first : cont) - foot - tableBase - safety;
    const pages = []; let start = 0, count = 0, used = 0;
    heights.forEach((rh, i) => {
      if (count > 0 && used + rh > avail(pages.length)) { pages.push([start, count]); start = i; count = 0; used = 0; }
      count++; used += rh;
    });
    if (count > 0 && used + tot > avail(pages.length)) {
      if (count > 1) { pages.push([start, count - 1]); start += count - 1; count = 1; }
      else { pages.push([start, count]); start += count; count = 0; }
    }
    pages.push([start, count]);
    return pages.map(([s, c]) => d.rows.slice(s, s + c));
  }

  function drawPage(g, d, rows, pageIndex, pageCount, logo, printed) {
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, PW, PH);
    let y = M.t;
    if (pageIndex === 0) { y += header(g, d, y, logo); y += info(g, d, y); }
    else y += continuation(g, d, y, pageIndex + 1, pageCount);
    if (rows.length) { y += tableHeader(g, y); rows.forEach(r => { y += itemRow(g, r, y); }); }
    // أسفل الصفحة: الإجماليات (آخر صفحة) ثم التذييل
    const last = pageIndex === pageCount - 1;
    const foot = footer(null, d, 0, pageIndex + 1, pageCount, printed), tot = last ? totals(null, d, 0) : 0;
    const by = M.t + CH - foot - tot;
    if (last) totals(g, d, by);
    footer(g, d, by + tot, pageIndex + 1, pageCount, printed);
  }

  async function loadLogo(b64) {
    if (!b64) return null;
    try {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const m = Math.max(img.naturalWidth, img.naturalHeight) || 1;
      return { img, w: img.naturalWidth / m, h: img.naturalHeight / m };
    } catch (e) { return null; }
  }

  async function buildPages(inv, items) {
    await fontsReady();
    const all = branches || [];
    const br = (all.find(b => b.branch_id === inv.branch_id) || {}).print || null;
    // CompanyLogo: شعار الفرع الحالي (أو أول فرع) لكل المطبوعات
    const lb = all.find(b => b.print && b.print.is_current) || [...all].sort((a, b) => a.branch_id - b.branch_id)[0];
    const logo = await loadLogo(lb && lb.print && lb.print.logo);
    const d = definition(inv, items, br);
    const printed = stamp(new Date());
    const pagesRows = paginate(d, logo, printed);
    return pagesRows.map((rows, i) => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(PW * SCALE); cv.height = Math.round(PH * SCALE);
      const g = cv.getContext('2d');
      g.scale(SCALE, SCALE);
      drawPage(g, d, rows, i, pagesRows.length, logo, printed);
      return cv;
    });
  }

  const blobOf = (cv, type, q) => new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('تعذر إنشاء الصورة')), type, q));

  // PDF بسيط بدون مكتبات: كل صفحة صورة JPEG بمقاس A5 عمودي (419.5 × 595.3 نقطة)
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

    // print وnotes تحتاج ملف 007، وبدونه نكمل بالأصناف وحدها
  async function loadDetails(inv) {
    const q = '&kind=eq.' + inv.kind + '&invoice_id=eq.' + inv.invoice_id;
    const tryApi = async (path, fallback) => {
      try { return await api(path); }
      catch (e) { if (e.message === 'auth' || !/\(400\)/.test(e.message || '')) throw e; return fallback ? api(fallback) : []; }
    };
    if (!branches) branches = await tryApi('rasd_branches?select=branch_id,print&order=branch_id', 'rasd_branches?select=branch_id&order=branch_id');
    const r = await tryApi('rasd_invoices?select=items,notes,print' + q, 'rasd_invoices?select=items' + q);
    return r[0] || {};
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
      const full = Object.assign({}, inv, { notes: det.notes || '', print: det.print || null }), items = det.items || [];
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
      openSheet(`<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px"><div style="min-width:0"><div class="sub">${N(pages.length)} ${pages.length > 1 ? 'صفحات' : 'صفحة'} · A5 · نفس فاتورة برنامج المبيعات</div><h4>${title} ${N('#' + esc(full.invoice_number || full.invoice_id))}</h4></div>${back ? '<button class="chip" data-invs-act="back">رجوع</button>' : ''}</div>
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
