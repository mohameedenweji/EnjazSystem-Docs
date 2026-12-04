// إنجاز رَصْد: حسابات الزبائن والموردين وكشف الحساب.
// البيانات من rasd_parties وrasd_account_entries (زبائن وموردون مفعّلون فقط في منظومة إنجاز، قراءة فقط).
// كشف الحساب يُرسم بنفس تصميم AccountStatementPrintService في المنظومة (A5 أفقي، 12 حركة في الصفحة)
// ويُصدَّر PDF أو صورة للمشاركة عبر واتساب من قائمة المشاركة في الآيفون.
window.RasdAccounts = function (ctx) {
  'use strict';
  const { api, esc, fmt, N, openSheet, toast, store, S, render, dayKey, TZ } = ctx;
  const sheet = document.getElementById('sheet');

  const A = { type: store.get('rasd.accType') || 'customer', q: '', filter: 'all', parties: null, loading: false, loadedAt: 0, err: '', st: null };
  const svg = (p, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    back: '<path d="m9 6 6 6-6 6"/>',
    share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14-5l-2 2M4 13a8 8 0 0 0 14 5l2-2"/><path d="M4 4v4h4M20 20v-4h-4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/>'
  };
  // نفس طبيعة الرصيد في قوائم المنظومة: الزبون مدين (له علينا = سالب)، المورد دائن
  const shown = p => p.party_type === 'supplier' ? -Number(p.balance || 0) : Number(p.balance || 0);
  const n2 = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /* ---------- تحميل ---------- */
  async function load(silent) {
    if (A.loading) return;
    A.loading = true; if (!silent) render(true);
    try {
      const rows = [];
      for (let off = 0; ; off += 1000) {
        const r = await api('rasd_parties?select=party_type,party_id,account_id,account_number,account_name,name,phone,address,total_debit,total_credit,balance,movements_count,last_movement_at&order=name&limit=1000&offset=' + off);
        rows.push(...r);
        if (r.length < 1000) break;
      }
      A.parties = rows; A.err = ''; A.loadedAt = Date.now();
    } catch (e) {
      if (e.message !== 'auth') A.err = /404/.test(e.message) ? 'الحسابات غير مفعّلة بعد في السحابة. نفّذ ملف 005_rasd_accounts.sql وحدّث برنامج المزامنة.' : (e.message || 'تعذر الاتصال');
    } finally { A.loading = false; }
    if (S.tab === 'accounts') render(true);
  }

  async function loadEntries(accountId) {
    const rows = [];
    for (let off = 0; ; off += 1000) {
      const r = await api('rasd_account_entries?select=entry_id,seq,entry_number,entry_date,doc_type,description,debit,credit&account_id=eq.' + accountId + '&order=seq&limit=1000&offset=' + off);
      rows.push(...r);
      if (r.length < 1000) break;
    }
    return rows;
  }

  /* ---------- القائمة ---------- */
  function view() {
    if (!A.parties) {
      if (!A.loading && !A.err) load(true);
      return `${top()}<div class="list"><div class="empty">${A.err ? esc(A.err) : 'جارٍ تحميل الحسابات…'}</div></div>`;
    }
    if (Date.now() - A.loadedAt > 60000 && !A.loading) load(true);
    const all = A.parties.filter(p => p.party_type === A.type);
    const q = A.q.trim().toLowerCase();
    let list = all;
    if (A.filter === 'open') list = list.filter(p => Math.abs(shown(p)) >= 0.001);
    if (q) list = list.filter(p => (p.name || '').toLowerCase().includes(q) || String(p.account_number || '').includes(q) || (p.phone || '').includes(q));
    if (A.filter === 'top') list = [...list].sort((a, b) => shown(b) - shown(a));
    const total = all.reduce((s, p) => s + shown(p), 0);
    const pos = all.filter(p => shown(p) > 0.0005), neg = all.filter(p => shown(p) < -0.0005);
    const isC = A.type === 'customer';
    const lim = list.slice(0, 300);
    return `${top()}
    <div class="seg"><button class="${isC ? 'on' : ''}" data-acc-type="customer">الزبائن</button><button class="${isC ? '' : 'on'}" data-acc-type="supplier">الموردون</button></div>
    <div class="hero" style="padding-bottom:14px">
      <div class="label">${isC ? 'إجمالي أرصدة الزبائن' : 'إجمالي أرصدة الموردين'} · ${N(all.length)} ${isC ? 'زبون مفعّل' : 'مورد مفعّل'}</div>
      <div class="big">${N(fmt(total))}<small>د.ل</small></div>
      <div class="grid2" style="margin-top:12px">
        <div class="tile" style="background:rgba(9,14,12,.45)"><span class="t">${isC ? 'مدينون (لنا عليهم)' : 'دائنون (لهم علينا)'}</span><span class="v" style="font-size:17px">${N(fmt(pos.reduce((s, p) => s + shown(p), 0)))}</span><span class="s">${N(pos.length)} حساب</span></div>
        <div class="tile" style="background:rgba(9,14,12,.45)"><span class="t">${isC ? 'دائنون (لهم علينا)' : 'مدينون (لنا عليهم)'}</span><span class="v" style="font-size:17px">${N(fmt(-neg.reduce((s, p) => s + shown(p), 0)))}</span><span class="s">${N(neg.length)} حساب</span></div>
      </div>
    </div>
    <div class="search" style="margin-top:12px">${svg(IC.search, 18)}<input id="aq" type="search" placeholder="${isC ? 'ابحث باسم الزبون أو رقم الحساب أو الهاتف' : 'ابحث باسم المورد أو رقم الحساب أو الهاتف'}" value="${esc(A.q)}" autocomplete="off"></div>
    <div class="chips">${[['all', 'الكل'], ['open', 'لديهم رصيد'], ['top', 'الأعلى رصيدًا']].map(([k, l]) => `<button class="chip ${A.filter === k ? 'on' : ''}" data-acc-filter="${k}">${l}</button>`).join('')}</div>
    <div class="list">${lim.length ? lim.map(row).join('') : `<div class="empty">${all.length ? 'لا توجد نتائج' : (isC ? 'لا يوجد زبائن مفعّلون' : 'لا يوجد موردون مفعّلون')}</div>`}</div>
    ${list.length > lim.length ? `<p class="sub" style="text-align:center">يظهر أول ${N(lim.length)} من ${N(list.length)}، استخدم البحث للوصول للباقي</p>` : ''}`;
  }
  function top() {
    return `<div class="topbar"><div style="min-width:0"><div class="sub">${A.loadedAt ? 'من منظومة إنجاز · الزبائن والموردون المفعّلون فقط' : 'من منظومة إنجاز'}</div><h2>الحسابات</h2></div><div style="display:flex;gap:8px">
      <button class="icon-btn${A.loading ? ' spin' : ''}" data-acc-act="refresh" aria-label="تحديث">${svg(IC.sync, 19)}</button>
      <button class="icon-btn" data-tab="more" aria-label="رجوع">${svg(IC.back, 20)}</button></div></div>`;
  }
  function row(p) {
    const v = shown(p);
    const pill = Math.abs(v) < 0.0005 ? '<span class="pill mute">مسدد</span>' : (p.party_type === 'customer') === (v > 0) ? '<span class="pill gold">لنا</span>' : '<span class="pill good">له</span>';
    return `<button class="row" data-acc-open="${p.party_type}:${p.party_id}"><div class="avatar">${esc((p.name || '؟').trim()[0] || '؟')}</div><div class="main"><div class="title">${esc(p.name)}</div><div class="meta">${N(esc(p.account_number || ''))}${p.phone ? ' · ' + N(esc(p.phone)) : ''}${p.movements_count ? ' · ' + N(p.movements_count) + ' حركة' : ''}</div></div><div class="end"><div class="amt">${N(fmt(Math.abs(v)))}</div>${pill}</div></button>`;
  }

  /* ---------- كشف الحساب (نفس حسابات AccountStatementService) ---------- */
  const todayKey = () => dayKey(new Date());
  function rangeOf(k) {
    const t = todayKey(), [y, m] = t.split('-');
    if (k === 'month') return { from: `${y}-${m}-01`, to: t };
    if (k === 'year') return { from: `${y}-01-01`, to: t };
    if (k === '3m') { const d = new Date(Date.UTC(+y, +m - 3, 1)); return { from: d.toISOString().slice(0, 10), to: t }; }
    if (k === 'custom') return { from: A.st.from || null, to: A.st.to || null };
    return { from: null, to: null };
  }
  function compute() {
    const st = A.st, { from, to } = rangeOf(st.range);
    const key = e => (e.entry_date || '').slice(0, 10);
    const opening = from ? st.entries.filter(e => e.entry_date && key(e) < from).reduce((s, e) => s + Number(e.debit) - Number(e.credit), 0) : 0;
    let bal = opening, td = 0, tc = 0;
    const rows = st.entries.filter(e => (!from || (e.entry_date && key(e) >= from)) && (!to || (e.entry_date && key(e) <= to))).map(e => {
      const d = Number(e.debit || 0), c = Number(e.credit || 0);
      bal += d - c; td += d; tc += c;
      return { no: e.entry_number || '', date: key(e), type: e.doc_type || '', desc: e.description || '', debit: d, credit: c, bal };
    });
    const current = st.entries.reduce((s, e) => s + Number(e.debit) - Number(e.credit), 0);
    return { from, to, rows, sum: { opening, debit: td, credit: tc, closing: opening + td - tc, current } };
  }

  async function openStatement(key) {
    const [type, idS] = key.split(':');
    const p = A.parties && A.parties.find(x => x.party_type === type && x.party_id === +idS);
    if (!p) return;
    A.st = { p, entries: null, range: store.get('rasd.accRange') || 'all', from: null, to: null, pages: null };
    stSheet();
    try { A.st.entries = await loadEntries(p.account_id); }
    catch (e) { if (e.message !== 'auth') toast('تعذر تحميل الحركات'); return; }
    if (A.st && A.st.p === p && sheet.classList.contains('on')) stSheet();
  }

  function stSheet() {
    const st = A.st, p = st.p, v = shown(p);
    const head = `<div class="sub">${p.party_type === 'customer' ? 'زبون' : 'مورد'} · حساب ${N(esc(p.account_number || ''))}${p.phone ? ' · ' + N(esc(p.phone)) : ''}</div><h4>${esc(p.name)}</h4>
      <div style="margin:12px 0 4px"><span style="font-size:30px;font-weight:600">${N(fmt(Math.abs(v)))}</span> <span style="color:var(--gold)">د.ل</span> ${Math.abs(v) < 0.0005 ? '<span class="pill mute">مسدد</span>' : (p.party_type === 'customer') === (v > 0) ? '<span class="pill gold">لنا عليه</span>' : '<span class="pill good">له علينا</span>'}</div>`;
    if (!st.entries) { openSheet(head + '<div class="empty">جارٍ تحميل الحركات…</div>'); return; }
    const c = compute();
    const ranges = [['all', 'كل الحركات'], ['month', 'هذا الشهر'], ['3m', 'آخر 3 أشهر'], ['year', 'هذه السنة'], ['custom', 'فترة محددة']];
    const last = c.rows.slice(-150).reverse();
    const html = head + `
      <div class="chips" style="margin-top:10px">${ranges.map(([k, l]) => `<button class="chip ${st.range === k ? 'on' : ''}" data-acc-range="${k}">${l}</button>`).join('')}</div>
      ${st.range === 'custom' ? `<div style="display:flex;gap:8px;margin-bottom:12px"><label class="field" style="flex:1"><span style="font-size:12px;color:var(--muted)">من</span><input type="date" id="accFrom" value="${esc(st.from || '')}" style="height:44px;text-align:center"></label><label class="field" style="flex:1"><span style="font-size:12px;color:var(--muted)">إلى</span><input type="date" id="accTo" value="${esc(st.to || '')}" style="height:44px;text-align:center"></label></div>` : ''}
      <div class="stat"><span>رصيد بداية الفترة</span>${N(n2(c.sum.opening))}</div>
      <div class="stat"><span>إجمالي المدين</span>${N(n2(c.sum.debit))}</div>
      <div class="stat"><span>إجمالي الدائن</span>${N(n2(c.sum.credit))}</div>
      <div class="stat"><span>رصيد نهاية الفترة</span>${N(n2(c.sum.closing))}</div>
      <div class="stat"><span>الرصيد الحالي</span><b>${N(n2(c.sum.current))}</b></div>
      <div style="display:flex;flex-direction:column;gap:10px;margin-top:16px">
        <button class="btn-gold" data-acc-act="preview" style="display:flex;align-items:center;justify-content:center;gap:8px">${svg(IC.doc, 20)} كشف الحساب ومشاركته عبر واتساب</button>
      </div>
      <div class="section-h"><h3>الحركات</h3><span class="sub">${N(c.rows.length)} حركة${c.rows.length > last.length ? ' · آخر ' + N(last.length) : ''} · الأحدث أولاً</span></div>
      <div class="list">${last.length ? last.map(r => `<div class="row"><div class="main"><div class="title">${esc(r.type || r.desc || '—')}</div><div class="meta">${N(esc(r.date))}${r.no ? ' · ' + N('#' + esc(r.no)) : ''}${r.desc && r.type ? ' · ' + esc(r.desc) : ''}</div></div><div class="end"><div class="amt" style="color:${r.debit ? 'var(--ivory)' : 'var(--good)'}">${r.debit ? N(n2(r.debit)) + ' <small style="color:var(--muted);font-weight:400">مدين</small>' : N(n2(r.credit)) + ' <small style="color:var(--muted);font-weight:400">دائن</small>'}</div><span class="sub">الرصيد ${N(n2(r.bal))}</span></div></div>`).join('') : '<div class="empty">لا توجد حركات ضمن الفلتر الحالي.</div>'}</div>`;
    const keep = sheet.classList.contains('on') ? sheet.scrollTop : 0;
    openSheet(html);
    sheet.scrollTop = keep;
    const f = document.getElementById('accFrom'), t = document.getElementById('accTo');
    if (f) f.addEventListener('change', e => { st.from = e.target.value || null; stSheet(); });
    if (t) t.addEventListener('change', e => { st.to = e.target.value || null; stSheet(); });
  }

  /* ---------- رسم كشف الحساب بنفس تصميم منظومة إنجاز ---------- */
  // المقاسات بوحدات WPF (1/96 بوصة) من AccountStatementPrintService: A5 أفقي 793.70 × 559.37
  const PW = 793.70, PH = 559.37, ROWS = 12, SCALE = 2.6;
  const FONT = '"IBM Plex Sans Arabic"';
  const BOLD = 700, SEMI = 600;

  async function fontsReady() {
    try {
      await Promise.all([BOLD, SEMI].map(w => document.fonts.load(`${w} 12px ${FONT}`, 'كشف حساب 0123')));
    } catch (e) { /* نكمل بالخط الاحتياطي */ }
  }

  function rr(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function box(g, x, y, w, h, r, fill, stroke, lw) {
    rr(g, x, y, w, h, r);
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }
  function fit(g, s, w) {
    s = String(s ?? '');
    if (g.measureText(s).width <= w) return s;
    while (s.length > 1 && g.measureText(s + '…').width > w) s = s.slice(0, -1);
    return s + '…';
  }
  // نص في مستطيل: align = right | center | left (بصرياً)، يبدأ من الأعلى مثل TextBlock
  function txt(g, s, x, y, w, size, weight, color, align, lineH) {
    g.font = `${weight} ${size}px ${FONT}`;
    g.fillStyle = color;
    g.direction = 'rtl';
    g.textBaseline = 'middle';
    g.textAlign = align;
    const ax = align === 'right' ? x + w : align === 'left' ? x : x + w / 2;
    g.fillText(fit(g, s, w), ax, y + (lineH || size * 1.33) / 2);
    return lineH || size * 1.33;
  }

  function stamp() {
    const d = new Date();
    const t = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    return dayKey(d) + ' ' + t;
  }

  function drawPage(g, p, c, pageRows, pageNo, pageCount, printed) {
    const LH = s => s * 1.33;
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, PW, PH);
    // الإطار الخارجي
    const ox = 15, oy = 14, ow = PW - 30, oh = PH - 28;
    box(g, ox + .5, oy + .5, ow - 1, oh - 1, 8, '#FFFFFF', '#111827', 1);
    const L = ox + 1 + 10, T = oy + 1 + 10, W = ow - 2 - 20, B = oy + oh - 1 - 10;
    const display = `${p.account_number ?? ''} - ${p.account_name || p.name}`;

    // الرأس: ثلاثة أعمدة 1.2 : 1.4 : 1.2 (الأول على اليمين)
    const cw = W / 3.8, c1 = cw * 1.2, c2 = cw * 1.4;
    const xR = L + W - c1, xM = L + c1, xL = L;
    let hy = T;
    const rightH = LH(18) + LH(10.5);
    txt(g, 'منظومة إنجاز', xR, hy, c1, 18, BOLD, '#111827', 'right');
    txt(g, 'كشف حساب تفصيلي', xR, hy + LH(18), c1, 10.5, BOLD, '#4B5563', 'right');
    const titleH = 5 + LH(24) + LH(11) + 5;
    box(g, xM + 5, hy, c2 - 10, titleH, 10, '#EEF4FF', '#2563EB', 1);
    txt(g, 'كشف حساب', xM + 5 + 8, hy + 5, c2 - 10 - 16, 24, BOLD, '#1E40AF', 'center');
    txt(g, display, xM + 5 + 8, hy + 5 + LH(24), c2 - 10 - 16, 11, BOLD, '#111827', 'center');
    txt(g, 'تاريخ الطباعة: ' + printed, xL, hy, c1, 10.5, BOLD, '#111827', 'left');
    txt(g, `صفحة ${pageNo} من ${pageCount}`, xL, hy + LH(10.5), c1, 10.5, BOLD, '#374151', 'left');
    hy += Math.max(rightH, titleH) + 8;

    // معلومات: الحساب | الفترة | بحث
    const period = !c.from && !c.to ? 'كل الحركات' : (c.from || 'البداية') + ' إلى ' + (c.to || 'النهاية');
    const infoH = 4 + LH(9.8) + 4;
    [['الحساب', display], ['الفترة', period], ['بحث', '-']].forEach(([l, v], i) => {
      const w = W / 3, x = L + W - (i + 1) * w;
      box(g, x + 2 + .4, hy + 2 + .4, w - 4 - .8, infoH - .8, 6, '#F8FAFC', '#CBD5E1', .8);
      txt(g, l + ' : ' + (v || '-'), x + 2 + 6, hy + 2 + 4, w - 4 - 12, 9.8, BOLD, '#111827', 'center');
    });
    hy += infoH + 4 + 8;

    // الجدول
    const cols = [0.9, 0.85, 0.95, 2.6, 0.8, 0.8, 0.95], sumC = cols.reduce((a, b) => a + b, 0);
    const colX = []; let acc = L + W;
    cols.forEach(f => { const w = W * f / sumC; acc -= w; colX.push([acc, w]); });
    const cell = (s, i, y, h, size, weight, align, bg) => {
      const [x, w] = colX[i];
      g.fillStyle = bg; g.fillRect(x, y, w, h);
      g.strokeStyle = '#CBD5E1'; g.lineWidth = .45; g.strokeRect(x + .225, y + .225, w - .45, h - .45);
      txt(g, s, x + .45 + 3, y + .45 + 2, w - .9 - 6, size, weight, '#111827', align);
    };
    const rowH = 24;
    ['رقم العملية', 'التاريخ', 'نوع الحركة', 'الوصف', 'مدين', 'دائن', 'الرصيد'].forEach((h, i) => cell(h, i, hy, rowH, 8.5, BOLD, 'center', '#E5E7EB'));
    hy += rowH;
    pageRows.forEach(r => {
      cell(r.no, 0, hy, rowH, 8.2, SEMI, 'center', '#FFFFFF');
      cell(r.date, 1, hy, rowH, 8.2, SEMI, 'center', '#FFFFFF');
      cell(r.type, 2, hy, rowH, 8.2, SEMI, 'center', '#FFFFFF');
      cell(r.desc, 3, hy, rowH, 8.2, SEMI, 'right', '#FFFFFF');
      cell(r.debit === 0 ? '-' : n2(r.debit), 4, hy, rowH, 8.2, SEMI, 'center', '#FFFFFF');
      cell(r.credit === 0 ? '-' : n2(r.credit), 5, hy, rowH, 8.2, SEMI, 'center', '#FFFFFF');
      cell(n2(r.bal), 6, hy, rowH, 8.2, SEMI, 'center', '#FFFFFF');
      hy += rowH;
    });
    if (!c.rows.length) {
      const h = 8 + LH(11) + 8;
      g.strokeStyle = '#CBD5E1'; g.lineWidth = .7; g.strokeRect(L + .35, hy + .35, W - .7, h - .7);
      txt(g, 'لا توجد حركات ضمن الفلتر الحالي.', L + 8, hy + 8, W - 16, 11, BOLD, '#6B7280', 'center');
    }

    // التذييل في أسفل الصفحة
    const footH = 4 + LH(8.5);
    const fy = B - footH;
    g.strokeStyle = '#CBD5E1'; g.lineWidth = .8;
    g.beginPath(); g.moveTo(L, fy + .4); g.lineTo(L + W, fy + .4); g.stroke();
    txt(g, `كشف حساب مستخرج آليًا من منظومة إنجاز - صفحة ${pageNo} من ${pageCount}`, L, fy + 4.8, W, 8.5, BOLD, '#4B5563', 'center');

    // الإجماليات فوق التذييل في الصفحة الأخيرة
    if (pageNo === pageCount) {
      const totH = 3 + LH(8.3) + LH(11) + 3, ty = fy - 6 - 2 - totH;
      [['رصيد بداية الفترة', c.sum.opening], ['إجمالي المدين', c.sum.debit], ['إجمالي الدائن', c.sum.credit], ['رصيد نهاية الفترة', c.sum.closing], ['الرصيد الحالي', c.sum.current]].forEach(([l, v], i) => {
        const w = W / 5, x = L + W - (i + 1) * w;
        box(g, x + 2 + .4, ty + .4, w - 4 - .8, totH - .8, 6, '#F8FAFC', '#94A3B8', .8);
        txt(g, l, x + 2 + 5, ty + 3, w - 4 - 10, 8.3, BOLD, '#6B7280', 'center');
        txt(g, n2(v), x + 2 + 5, ty + 3 + LH(8.3), w - 4 - 10, 11, BOLD, '#111827', 'center');
      });
    }
  }

  async function buildPages() {
    await fontsReady();
    const p = A.st.p, c = compute(), printed = stamp();
    const count = Math.max(1, Math.ceil(c.rows.length / ROWS));
    const pages = [];
    for (let i = 0; i < count; i++) {
      const cv = document.createElement('canvas');
      cv.width = Math.round(PW * SCALE); cv.height = Math.round(PH * SCALE);
      const g = cv.getContext('2d');
      g.scale(SCALE, SCALE);
      drawPage(g, p, c, c.rows.slice(i * ROWS, (i + 1) * ROWS), i + 1, count, printed);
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

  async function preview() {
    const st = A.st; if (!st || !st.entries) return;
    openSheet('<h4>كشف حساب</h4><div class="empty">جارٍ تجهيز كشف الحساب…</div>');
    try {
      const pages = await buildPages();
      const safe = (st.p.name || 'حساب').replace(/[\\/:*?"<>|]+/g, ' ').trim();
      const base = 'كشف حساب - ' + safe;
      const pdf = await makePdf(pages);
      const imgs = [];
      for (let i = 0; i < pages.length; i++) imgs.push(new File([await blobOf(pages[i], 'image/png')], base + (pages.length > 1 ? ` (${i + 1})` : '') + '.png', { type: 'image/png' }));
      st.files = { pdf: new File([pdf], base + '.pdf', { type: 'application/pdf' }), imgs };
      const urls = imgs.map(f => URL.createObjectURL(f));
      if (!sheet.classList.contains('on')) return;
      openSheet(`<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px"><div style="min-width:0"><div class="sub">${N(pages.length)} صفحة · A5 أفقي · نفس كشف منظومة إنجاز</div><h4>${esc(st.p.name)}</h4></div><button class="chip" data-acc-act="back">رجوع</button></div>
        <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:14px">${urls.map(u => `<img src="${u}" alt="صفحة من كشف الحساب" style="width:100%;border-radius:8px;display:block;background:#fff;box-shadow:0 6px 24px -8px rgba(0,0,0,.6)">`).join('')}</div>
        <div style="display:flex;flex-direction:column;gap:10px">
          <button class="btn-gold" data-acc-act="share-pdf" style="display:flex;align-items:center;justify-content:center;gap:8px">${svg(IC.share, 20)} مشاركة PDF عبر واتساب</button>
          <button class="btn-ghost" data-acc-act="share-img" style="display:flex;align-items:center;justify-content:center;gap:8px">${svg(IC.image, 18)} مشاركة كصورة</button>
        </div>
        <p class="sub" style="text-align:center;margin-top:10px">بعد الضغط اختر واتساب من قائمة المشاركة ثم اختر جهة الاتصال</p>`);
    } catch (e) { toast(e.message || 'تعذر تجهيز كشف الحساب'); }
  }

  async function share(kind) {
    const f = A.st && A.st.files; if (!f) return;
    const files = kind === 'pdf' ? [f.pdf] : f.imgs;
    try {
      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({ files, title: files[0].name });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    // متصفح لا يدعم مشاركة الملفات: نفتح الملف ليُحفظ أو يُشارك يدوياً
    const a = document.createElement('a');
    a.href = URL.createObjectURL(files[0]); a.download = files[0].name; a.target = '_blank';
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- الأحداث ---------- */
  function click(d) {
    if (d.accType) { A.type = d.accType; store.set('rasd.accType', A.type); render(); return true; }
    if (d.accFilter) { A.filter = d.accFilter; render(true); return true; }
    if (d.accOpen) { openStatement(d.accOpen); return true; }
    if (d.accRange) { A.st.range = d.accRange; store.set('rasd.accRange', d.accRange); stSheet(); return true; }
    if (d.accAct === 'refresh') { load(true); render(true); return true; }
    if (d.accAct === 'preview') { preview(); return true; }
    if (d.accAct === 'back') { stSheet(); return true; }
    if (d.accAct === 'share-pdf') { share('pdf'); return true; }
    if (d.accAct === 'share-img') { share('img'); return true; }
    return false;
  }
  function after() {
    const q = document.getElementById('aq');
    if (q) q.addEventListener('input', e => { A.q = e.target.value; const pos = e.target.selectionStart; render(true); const n = document.getElementById('aq'); n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) { } });
  }
  function reset() { A.parties = null; A.loadedAt = 0; A.st = null; A.err = ''; }

  return { view, click, after, load, reset, icon: svg(IC.users, 20) };
};
