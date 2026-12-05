'use strict';
/* Audrix - single page app (vanilla JS, no build step). Data lives in the browser: see store.js. */
(() => {
  // ------------------------------------------------------------------ utils
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NF = new Intl.NumberFormat('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = (c) => (c < 0 ? '−RM ' : 'RM ') + NF.format(Math.abs(c || 0) / 100);
  const signed = (c, kind) => (kind === 'income' ? '+' : '−') + 'RM ' + NF.format((c || 0) / 100);
  const plain = (c) => ((c || 0) / 100).toFixed(2);
  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayISO = () => isoOf(new Date());
  const curMonth = () => todayISO().slice(0, 7);
  const addMonth = (m, n) => {
    const [y, mo] = m.split('-').map(Number);
    const i = y * 12 + mo - 1 + n;
    return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
  };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const monthLabel = (m) => (m ? `${MONTHS[+m.slice(5) - 1]} ${m.slice(0, 4)}` : '');
  const monthDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
  const monthShort = (m) => MONTHS[+m.slice(5) - 1].slice(0, 3);
  const dateLabel = (iso) => {
    if (iso === todayISO()) return 'Today';
    const y = new Date(); y.setDate(y.getDate() - 1);
    if (iso === isoOf(y)) return 'Yesterday';
    const d = new Date(iso + 'T00:00:00');
    const opts = { weekday: 'short', day: 'numeric', month: 'short' };
    if (iso.slice(0, 4) !== todayISO().slice(0, 4)) opts.year = 'numeric';
    return d.toLocaleDateString('en-MY', opts);
  };
  const shortDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
  const ordinal = (d) => { const s = ['th', 'st', 'nd', 'rd'], v = d % 100; return d + (s[(v - 20) % 10] || s[v] || s[0]); };
  const initials = (n) => (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } };
  const lsDel = (k) => { try { localStorage.removeItem(k); } catch { /* storage unavailable */ } };
  const validAmount = (v) => /^\d{1,12}(\.\d{0,2})?$/.test(String(v).replace(/,/g, '').trim()) && parseFloat(String(v).replace(/,/g, '')) > 0;

  const CAT_ICONS = {
    expense: ['🍔', '🍜', '🍱', '☕', '🧋', '🛒', '🍎', '⛽', '🚗', '🛵', '🚌', '🚆', '✈️', '🅿️', '🛣️', '🔧',
      '💡', '💧', '📱', '🌐', '📺', '🏠', '🏢', '🧾', '🏦', '💳', '🛍️', '👕', '👟', '💄', '💇', '🎁',
      '💊', '🏥', '🦷', '🏋️', '👨‍👩‍👧', '👶', '🍼', '🐱', '📚', '🎓', '✏️', '🎬', '🎮', '🎵', '⚽', '🏖️',
      '🕌', '🤲', '💒', '🛡️', '🔌', '🧹', '🪴', '💻', '📦', '🏷️'],
    income: ['💼', '💰', '💵', '💸', '🏆', '📈', '🪙', '🧧', '🎁', '🏪', '🛠️', '🏘️'],
  };
  const PALETTE = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948', '#8a8a86'];

  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    chevL: '<path d="m15 18-6-6 6-6"/>',
    chevR: '<path d="m9 18 6-6-6-6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    pie: '<path d="M21.2 15.9A10 10 0 1 1 8 2.8"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  };
  const svg = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

  // ------------------------------------------------------------------ state
  const S = {
    me: null,
    cats: null,
    month: curMonth(),
    ctab: 'month',
    txKind: '',
    txQuery: '',
    catKind: 'expense',
    installPrompt: null,
  };

  // ------------------------------------------------------------------ ui primitives
  function toast(msg, type = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function sheet(title, html, opts = {}) {
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="grab"></div>
      <div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${svg('x')}</button></div>
      <div class="sheet-body">${html}</div></div>`;
    document.body.appendChild(ov);
    document.body.style.overflow = 'hidden';
    let closed = false;
    const onKey = (e) => { if (e.key === 'Escape' && $$('.overlay').pop() === ov) close(); };
    function close() {
      if (closed) return;
      closed = true;
      ov.remove();
      document.removeEventListener('keydown', onKey);
      if (!$('.overlay')) document.body.style.overflow = '';
      if (opts.onClose) opts.onClose();
    }
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-close]')) close(); });
    const body = $('.sheet-body', ov);
    return { el: body, close, $: (s) => $(s, body), $$: (s) => $$(s, body) };
  }

  function confirmDlg(title, msg, okLabel = 'Confirm', danger = false) {
    return new Promise((resolve) => {
      let ok = false;
      const s = sheet(title, `<p class="muted" style="margin:0 2px 18px">${esc(msg)}</p>
        <div class="btn-row"><button class="btn" data-close>Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" id="ok">${esc(okLabel)}</button></div>`, { onClose: () => resolve(ok) });
      s.$('#ok').onclick = () => { ok = true; s.close(); };
    });
  }

  async function busy(btn, fn) {
    if (btn && btn.disabled) return;
    if (btn) btn.disabled = true;
    try { await fn(); } catch (e) { if (!e.quiet) toast(e.message, 'err'); } finally { if (btn) btn.disabled = false; }
  }

  // ------------------------------------------------------------------ data (local, see store.js)
  const api = (method, url, body) => Store.api(method, url, body);

  async function getCats() {
    if (!S.cats) S.cats = (await api('GET', '/api/categories')).categories;
    return S.cats;
  }

  async function loadMe() {
    S.me = (await api('GET', '/api/me')).user;
  }

  // ------------------------------------------------------------------ theme
  function applyTheme() {
    const t = lsGet('audrix_theme') || 'system';
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
  }

  // ------------------------------------------------------------------ boot
  const app = $('#app');

  async function boot() {
    applyTheme();
    try {
      Store.init();
      await loadMe();
      renderShell();
    } catch (e) {
      app.innerHTML = `<div class="auth"><div class="card glass" style="text-align:center">
        <div style="font-size:40px">⚠️</div><h1>Can't open your data</h1><p class="sub">${esc(e.message)}</p>
        <button class="btn primary block" id="retry">Try again</button></div></div>`;
      $('#retry').onclick = boot;
    }
  }

  // Another tab changed the data: refresh what is on screen.
  Store.onExternalChange = () => {
    S.cats = null;
    if (S.me && $('#view')) { $('#view').dataset.route = ''; loadMe().then(render); }
  };

  // ------------------------------------------------------------------ shell & routing
  const ROUTES = {
    '': { title: 'Home', view: viewHome },
    transactions: { title: 'Transactions', view: viewTransactions },
    commitments: { title: 'Bills & Debts', view: viewCommitments },
    budgets: { title: 'Budgets', view: viewBudgets },
    more: { title: 'More', view: viewMore },
    categories: { title: 'Categories', view: viewCategories },
    backup: { title: 'Backup & Restore', view: viewBackup },
    account: { title: 'Profile', view: viewAccount },
  };
  const SIDE = [
    ['', 'Home', 'home'], ['transactions', 'Transactions', 'list'], ['commitments', 'Bills & Debts', 'card'],
    ['budgets', 'Budgets', 'pie'], ['categories', 'Categories', 'tag'], ['backup', 'Backup & Restore', 'download'],
    ['account', 'Profile', 'user'],
  ];
  const TABS = [['', 'Home', 'home'], ['transactions', 'Activity', 'list'], null, ['commitments', 'Bills', 'card'], ['more', 'More', 'more']];
  const MORE_CHILDREN = ['more', 'budgets', 'categories', 'backup', 'account'];

  const currentRoute = () => {
    const r = location.hash.replace(/^#\/?/, '').split('?')[0];
    return r in ROUTES ? r : '';
  };

  function renderShell() {
    app.innerHTML = `<div class="shell">
      <aside class="sidebar">
        <div class="brand"><img src="icons/icon-192.png" alt="">Audrix</div>
        <button class="btn primary side-add" data-add>${svg('plus')} Add transaction</button>
        ${SIDE.map(([r, l, i]) => `<a class="side-link" data-r="${r}" href="#/${r}">${svg(i)}${l}</a>`).join('')}
      </aside>
      <div class="main-col">
        <header class="topbar"><h1 id="title"></h1></header>
        <main class="content" id="view"></main>
      </div>
      <nav class="tabbar glass" aria-label="Main">
        ${TABS.map((t) => (t ? `<a class="tab" data-r="${t[0]}" href="#/${t[0]}">${svg(t[2])}<span>${t[1]}</span></a>`
          : `<div><button class="tab-add" data-add aria-label="Add transaction">${svg('plus')}</button></div>`)).join('')}
      </nav></div>`;
    $$('[data-add]').forEach((b) => (b.onclick = () => openTxSheet()));
    render();
  }

  function updateChrome(route) {
    $('#title').textContent = ROUTES[route].title;
    document.title = ROUTES[route].title + ' · Audrix';
    $$('.side-link[data-r]').forEach((a) => a.classList.toggle('active', a.dataset.r === route));
    $$('.tab[data-r]').forEach((a) => a.classList.toggle('active', a.dataset.r === route || (a.dataset.r === 'more' && MORE_CHILDREN.includes(route))));
  }

  let renderSeq = 0;
  async function render() {
    if (!S.me || !$('#view')) return;
    const route = currentRoute();
    updateChrome(route);
    const el = $('#view');
    const seq = ++renderSeq;
    if (el.dataset.route !== route) {
      el.innerHTML = '<div class="splash" style="min-height:40vh"><div class="spinner"></div></div>';
      window.scrollTo(0, 0);
    }
    const ctx = { el, alive: () => seq === renderSeq };
    try {
      await ROUTES[route].view(ctx);
      el.dataset.route = route;
    } catch (e) {
      if (e.quiet || !ctx.alive()) return;
      el.dataset.route = '';
      el.innerHTML = `<div class="card glass empty"><div class="e-ico">📡</div><p>${esc(e.message)}</p><button class="btn" id="retry">Try again</button></div>`;
      $('#retry', el).onclick = render;
    }
  }
  window.addEventListener('hashchange', () => {
    $$('.overlay').forEach((o) => o.click()); // close any open sheet when navigating
    render();
  });

  // ------------------------------------------------------------------ shared fragments
  const monthNav = () => `<div class="month-nav">
      <button class="icon-btn" data-mnav="-1" aria-label="Previous month">${svg('chevL')}</button>
      <button class="m" data-mreset>${monthLabel(S.month)}${S.month !== curMonth() ? ' <span class="badge gray">Today ↺</span>' : ''}</button>
      <button class="icon-btn" data-mnav="1" aria-label="Next month">${svg('chevR')}</button></div>`;

  function bindMonthNav(el) {
    $$('[data-mnav]', el).forEach((b) => (b.onclick = () => { S.month = addMonth(S.month, Number(b.dataset.mnav)); render(); }));
    $$('[data-mreset]', el).forEach((b) => (b.onclick = () => { if (S.month !== curMonth()) { S.month = curMonth(); render(); } }));
  }

  const catIcon = (t) => `<span class="ico" style="box-shadow: inset 0 0 0 2px ${esc(t.category_color || '#8a8a86')}33">${esc(t.category_icon || '🏷️')}</span>`;

  function txRow(t, withDate = false) {
    const title = t.note || t.category_name || 'Transaction';
    const sub = [t.note ? t.category_name || 'Uncategorized' : null, withDate ? dateLabel(t.date) : null].filter(Boolean);
    let link = '';
    if (t.for_month && t.for_month !== t.date.slice(0, 7)) link += ` <span class="badge gray">for ${monthShort(t.for_month)}</span>`;
    if (t.commitment_id && t.commitment_type === 'income') link += ` <span class="badge good">${t.created_by ? 'Recurring' : 'Auto'}</span>`;
    else if (t.commitment_id) link = ` <span class="badge ${t.commitment_type === 'debt' ? '' : 'gray'}">${t.commitment_type === 'debt' ? 'Debt' : 'Bill'}${t.period ? '' : ' · extra'}</span>`;
    return `<button class="row tap" data-tx="${t.id}">
      ${catIcon(t)}
      <span class="main"><div class="t">${esc(title)}</div><div class="s">${esc(sub.join(' · '))}${link}</div></span>
      <span class="amt ${t.kind === 'income' ? 'inc' : 'exp'}">${signed(t.amount_cents, t.kind)}</span></button>`;
  }

  function bindTxRows(el, list) {
    const map = new Map(list.map((t) => [String(t.id), t]));
    $$('[data-tx]', el).forEach((b) => (b.onclick = () => {
      const t = map.get(b.dataset.tx);
      openTxSheet(t);
    }));
  }

  function billRow(i) {
    const paid = i.status === 'paid';
    const sub = paid ? `Paid ${shortDate(i.payment.date)}` : `Due ${shortDate(i.due_date)}`;
    const typeBadge = i.type === 'debt' ? '<span class="badge">Debt</span>' : '<span class="badge gray">Bill</span>';
    const overdue = !paid && i.due_date < todayISO();
    return `<div class="row">
      <button class="pay-toggle ${paid ? 'on' : ''}" data-toggle="${i.id}" aria-label="${paid ? 'Mark as unpaid' : 'Mark as paid'}">${svg('check')}</button>
      <span class="main tap" data-bill="${i.id}" style="cursor:pointer">
        <div class="t">${esc(i.name)} ${typeBadge}</div>
        <div class="s">${sub}${overdue ? ' · <span style="color:var(--danger);font-weight:600">Overdue</span>' : ''}${paid ? ' · <span style="color:var(--good);font-weight:600">Paid</span>' : ''}</div>
      </span>
      <span class="amt tap" data-bill="${i.id}" style="cursor:pointer">${money(i.due_cents)}${i.type === 'debt' ? `<small>Bal ${money(i.balance_cents)}</small>` : ''}</span></div>`;
  }

  function bindBillRows(el, items, month) {
    const map = new Map(items.map((i) => [String(i.id), i]));
    $$('[data-toggle]', el).forEach((b) => (b.onclick = () => quickToggle(map.get(b.dataset.toggle), month, b)));
    $$('[data-bill]', el).forEach((b) => (b.onclick = () => billSheet(map.get(b.dataset.bill), month)));
  }

  async function quickToggle(i, month, btn) {
    if (i.status === 'paid') {
      if (!(await confirmDlg('Mark as unpaid?', `This removes the ${money(i.due_cents)} expense for ${i.name} (${monthLabel(month)})${i.type === 'debt' ? ' and adds it back to the debt balance' : ''}.`, 'Mark unpaid', true))) return;
      await busy(btn, async () => {
        await api('POST', `/api/commitments/${i.id}/unpay`, { month });
        toast('Marked as unpaid');
        render();
      });
    } else {
      await busy(btn, async () => {
        await api('POST', `/api/commitments/${i.id}/pay`, { month });
        toast(`✓ ${i.name} paid · ${money(i.due_cents)}`);
        render();
      });
    }
  }

  function billSheet(i, month) {
    const paid = i.status === 'paid';
    const defDate = month === curMonth() ? todayISO() : i.due_date;
    const s = sheet(i.name, `
      <div class="kv"><span>For month</span><b>${monthLabel(month)}</b></div>
      <div class="kv"><span>Type</span><b>${i.type === 'debt' ? 'Debt instalment' : 'Recurring bill'}</b></div>
      <div class="kv"><span>Due date</span><b>${shortDate(i.due_date)}</b></div>
      <div class="kv"><span>Status</span><b>${paid ? '<span class="badge good">✓ Paid</span>' : '<span class="badge warn">Not paid</span>'}</b></div>
      ${i.type === 'debt' ? `<div class="kv"><span>Debt balance</span><b>${money(i.balance_cents)}</b></div>` : ''}
      ${paid ? `<div class="kv"><span>Paid amount</span><b>${money(i.payment.amount_cents)}</b></div><div class="kv"><span>Paid on</span><b>${shortDate(i.payment.date)}</b></div>` : ''}
      <div style="height:16px"></div>
      ${paid
        ? `<button class="btn danger block" id="unpay">Mark as unpaid</button>`
        : `<label class="field"><span>Amount paid (RM)</span><input class="input" id="amt" inputmode="decimal" value="${plain(i.due_cents)}"></label>
           <label class="field"><span>Payment date</span><input class="input" type="date" id="date" value="${defDate}"></label>
           <button class="btn primary block" id="pay">${svg('check')} Mark as paid</button>`}
      ${i.type === 'debt' ? '<button class="btn block" id="debt" style="margin-top:10px">View debt details</button>' : ''}`);
    const payBtn = s.$('#pay');
    if (payBtn) payBtn.onclick = () => {
      const amount = s.$('#amt').value;
      if (!validAmount(amount)) return toast('Enter a valid amount', 'err');
      busy(payBtn, async () => {
        await api('POST', `/api/commitments/${i.id}/pay`, { month, amount, date: s.$('#date').value });
        s.close(); toast(`✓ ${i.name} paid`); render();
      });
    };
    const unBtn = s.$('#unpay');
    if (unBtn) unBtn.onclick = () => {
      busy(unBtn, async () => {
        await api('POST', `/api/commitments/${i.id}/unpay`, { month });
        s.close(); toast('Marked as unpaid'); render();
      });
    };
    const dBtn = s.$('#debt');
    if (dBtn) dBtn.onclick = () => { s.close(); debtSheet(i.id); };
  }

  const dateOnly = (iso) => new Date(iso).toLocaleDateString('en-MY', { day: 'numeric', month: 'short', year: 'numeric' });
  const pctClass = (p) => (p == null ? '' : p > 100 ? 'bad' : p >= 80 ? 'warn' : 'good');

  // ------------------------------------------------------------------ HOME
  async function viewHome({ el, alive }) {
    const d = await api('GET', `/api/dashboard?month=${S.month}`);
    if (!alive()) return;
    const c = d.commitments;
    const paidPct = c.due_total ? Math.round((c.paid_total / c.due_total) * 100) : 0;
    const lastBk = Store.lastBackup();
    const needBackup = d.recent.length > 0 && (!lastBk || Date.now() - new Date(lastBk).getTime() > 30 * 864e5);

    // Spending by category: top 5 + "Others" fold.
    let cats = d.categories.slice(0, 5);
    if (d.categories.length > 5) {
      cats.push({ name: `${d.categories.length - 5} more`, icon: '➕', color: '#8a8a86', total: d.categories.slice(5).reduce((a, b) => a + b.total, 0) });
    }
    const catMax = Math.max(1, ...cats.map((x) => x.total));
    const tMax = Math.max(1, ...d.trend.map((t) => Math.max(t.income, t.expense)));

    el.innerHTML = `${monthNav()}
      <section class="card glass hero">
        <div class="label">Balance</div>
        <div class="big ${d.balance < 0 ? 'exp' : ''}">${money(d.balance)}</div>
        <div class="stats">
          <div class="stat"><div class="k"><span class="dot" style="background:var(--series-income)"></span>Income</div><div class="v inc">${money(d.income)}</div></div>
          <div class="stat"><div class="k"><span class="dot" style="background:var(--series-expense)"></span>Expenses</div><div class="v exp">${money(d.expense)}</div></div>
          <div class="stat" style="grid-column:1/-1"><div class="k">💰 Left for ${monthShort(S.month)}</div><div class="v ${d.income - d.expense < 0 ? 'exp' : 'inc'}">${money(d.income - d.expense)}</div><div class="faint" style="font-size:11.5px">Income for ${monthShort(S.month)} − expenses in ${monthShort(S.month)}</div></div>
          <div class="stat"><div class="k">🧾 Bills unpaid</div><div class="v">${c.unpaid_count ? money(c.unpaid_total) : '<span class="inc">All paid</span>'}</div></div>
          <div class="stat"><div class="k">🏦 Debt balance</div><div class="v">${money(d.debt_balance)}</div></div>
        </div>
      </section>

      ${d.prev_unpaid_count && S.month === curMonth() ? `<button class="card glass row tap" id="prevUnpaid" style="padding:12px 16px">
        <span class="ico">⚠️</span><span class="main"><div class="t">${d.prev_unpaid_count} unpaid bill${d.prev_unpaid_count > 1 ? 's' : ''} last month</div><div class="s">${monthLabel(addMonth(S.month, -1))} · tap to review</div></span><span class="chev">${svg('chevR')}</span></button>` : ''}

      ${needBackup ? `<a class="card glass row tap" href="#/backup" style="padding:12px 16px">
        <span class="ico">💾</span><span class="main"><div class="t">Back up your data</div><div class="s">${lastBk ? 'Last backup ' + dateOnly(lastBk) : 'Not backed up yet'} · data is saved on this device only</div></span><span class="chev">${svg('chevR')}</span></a>` : ''}

      <section class="card glass">
        <h3>Bills this month <a href="#/commitments" data-ctab="month">See all</a></h3>
        ${c.count ? `
          <div style="display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:6px"><span class="muted">Paid ${money(c.paid_total)} of ${money(c.due_total)}</span><b>${paidPct}%</b></div>
          <div class="progress good"><i style="width:${paidPct}%"></i></div>
          <div class="list" style="margin-top:6px">${d.upcoming.map(billRow).join('') || '<div class="empty" style="padding:14px 0 4px">🎉 All bills paid for this month</div>'}</div>`
        : `<div class="empty"><div class="e-ico">🧾</div>No bills or debts yet.<br><a href="#/commitments">Add your first commitment</a></div>`}
      </section>

      <div class="grid-2">
        <section class="card glass">
          <h3>Spending by category</h3>
          ${cats.length ? `<div class="cbars">${cats.map((x) => `
            <div class="cbar" title="${esc(x.name)}: ${money(x.total)}">
              <div class="top"><span class="n">${esc(x.icon)} ${esc(x.name)}</span><span class="v">${money(x.total)} · ${d.expense ? Math.round((x.total / d.expense) * 100) : 0}%</span></div>
              <div class="track"><i style="width:${(x.total / catMax) * 100}%;background:${esc(x.color)}"></i></div></div>`).join('')}</div>`
            : '<div class="empty"><div class="e-ico">🧘</div>No spending this month</div>'}
        </section>
        <section class="card glass">
          <h3>Budget <a href="#/budgets">Manage</a></h3>
          ${d.budgets.length ? (() => {
            const p = d.budget_limit ? Math.round((d.budget_spent / d.budget_limit) * 100) : 0;
            return `<div style="display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:6px"><span class="muted">${money(d.budget_spent)} of ${money(d.budget_limit)}</span><b>${p}%</b></div>
              <div class="progress ${pctClass(p)}"><i style="width:${Math.min(p, 100)}%"></i></div>
              <div class="cbars" style="margin-top:14px">${d.budgets.slice(0, 4).map((b) => `
                <div class="cbar"><div class="top"><span class="n">${esc(b.icon)} ${esc(b.name)}</span><span class="v">${b.pct > 100 ? '⚠️ ' : ''}${Math.round(b.pct)}%</span></div>
                <div class="progress ${pctClass(b.pct)}"><i style="width:${Math.min(b.pct, 100)}%"></i></div></div>`).join('')}</div>`;
          })() : `<div class="empty"><div class="e-ico">🎯</div>No budget set.<br><a href="#/budgets">Set a monthly budget</a></div>`}
        </section>
      </div>

      <section class="card glass">
        <h3>Last 6 months</h3>
        <div class="legend"><span><i style="background:var(--series-income)"></i>Income</span><span><i style="background:var(--series-expense)"></i>Expenses</span></div>
        <div class="trend">${d.trend.map((t, idx) => `
          <div class="col ${t.month === S.month ? 'on' : ''}" data-t="${idx}" title="${monthLabel(t.month)} · Income ${money(t.income)} · Expenses ${money(t.expense)}">
            <i style="height:${(t.income / tMax) * 100}%;background:var(--series-income)"></i>
            <i style="height:${(t.expense / tMax) * 100}%;background:var(--series-expense)"></i></div>`).join('')}</div>
        <div class="trend-x">${d.trend.map((t) => `<span>${monthShort(t.month)}</span>`).join('')}</div>
        <div class="trend-tip" id="ttip"></div>
      </section>

      ${d.debts.length ? `<section class="card glass"><h3>Debts <a href="#/commitments" data-ctab="debts">See all</a></h3>
        ${d.debts.map((x) => debtCard(x)).join('')}</section>` : ''}

      <section class="card glass">
        <h3>Recent <a href="#/transactions">See all</a></h3>
        ${d.recent.length ? `<div class="list">${d.recent.map((t) => txRow(t, true)).join('')}</div>`
          : `<div class="empty"><div class="e-ico">✨</div>No transactions yet.<br>Tap <b>+</b> to add your first one.</div>`}
      </section>`;

    bindMonthNav(el);
    bindBillRows(el, d.upcoming, S.month);
    bindTxRows(el, d.recent);
    $$('[data-ctab]', el).forEach((a) => (a.onclick = () => { S.ctab = a.dataset.ctab; }));
    $$('[data-debt]', el).forEach((b) => (b.onclick = () => debtSheet(Number(b.dataset.debt))));
    const prev = $('#prevUnpaid', el);
    if (prev) prev.onclick = () => { S.month = addMonth(curMonth(), -1); S.ctab = 'month'; location.hash = '#/commitments'; };
    const tip = $('#ttip', el);
    const showTip = (t) => { tip.innerHTML = `<b>${monthLabel(t.month)}</b> · Income <span class="inc">${money(t.income)}</span> · Expenses <span class="exp">${money(t.expense)}</span>`; };
    showTip(d.trend[d.trend.length - 1]);
    $$('.trend .col', el).forEach((col) => {
      const t = d.trend[Number(col.dataset.t)];
      col.onmouseenter = () => showTip(t);
      col.onclick = () => { $$('.trend .col', el).forEach((x) => x.classList.remove('on')); col.classList.add('on'); showTip(t); };
    });
  }

  function debtCard(x) {
    return `<div class="debt" data-debt="${x.id}" role="button" tabindex="0">
      <div class="head"><span class="t">${esc(x.name)}</span>${x.settled ? '<span class="badge good">✓ Settled</span>' : `<b>${money(x.balance_cents)}</b>`}</div>
      <div class="progress ${x.settled ? 'good' : ''}"><i style="width:${x.progress}%"></i></div>
      <div class="meta"><span>${x.progress}% paid of ${money(x.total_cents)}</span>
      <span>${x.settled ? '' : `${money(x.amount_cents)}/mo · ${x.months_left} mo left${x.est_end_month ? ' · ends ' + monthShort(x.est_end_month) + ' ' + x.est_end_month.slice(0, 4) : ''}`}</span></div></div>`;
  }

  // ------------------------------------------------------------------ TRANSACTIONS
  async function viewTransactions({ el, alive }) {
    const qs = new URLSearchParams({ month: S.month });
    if (S.txKind) qs.set('kind', S.txKind);
    if (S.txQuery) qs.set('q', S.txQuery);
    const d = await api('GET', `/api/transactions?${qs}`);
    if (!alive()) return;
    const groups = [];
    for (const t of d.transactions) {
      const g = groups[groups.length - 1];
      if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] });
    }
    const hadFocus = document.activeElement && document.activeElement.id === 'txq';
    el.innerHTML = `${monthNav()}
      <div class="seg" id="kseg">${[['', 'All'], ['expense', 'Expenses'], ['income', 'Income']].map(([v, l]) => `<button data-v="${v}" class="${S.txKind === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="searchbar"><input class="input glass" id="txq" type="search" placeholder="Search note or category" value="${esc(S.txQuery)}"></div>
      <section class="card glass"><div class="stats">
        <div class="stat"><div class="k">In</div><div class="v inc">${money(d.income)}</div></div>
        <div class="stat"><div class="k">Out</div><div class="v exp">${money(d.expense)}</div></div></div></section>
      ${groups.length ? `<section class="card glass">${groups.map((g) => {
        const net = g.items.reduce((a, t) => a + (t.kind === 'income' ? t.amount_cents : -t.amount_cents), 0);
        return `<div class="day-head"><span>${g.date.slice(0, 7) === S.month ? dateLabel(g.date) : 'On ' + shortDate(g.date)}</span><span>${money(net)}</span></div><div class="list">${g.items.map((t) => txRow(t)).join('')}</div>`;
      }).join('')}</section>`
        : `<div class="card glass empty"><div class="e-ico">🗂️</div>No transactions in ${monthLabel(S.month)}${S.txQuery ? ' matching your search' : ''}.</div>`}`;
    bindMonthNav(el);
    bindTxRows(el, d.transactions);
    $$('#kseg button', el).forEach((b) => (b.onclick = () => { S.txKind = b.dataset.v; render(); }));
    const q = $('#txq', el);
    if (hadFocus) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); }
    let timer;
    q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { S.txQuery = q.value.trim(); render(); }, 350); };
  }

  async function openTxSheet(tx) {
    let cats;
    try { cats = await getCats(); } catch (e) { return toast(e.message, 'err'); }
    const isEdit = !!tx;
    const linked = tx && tx.commitment_id;
    let kind = tx ? tx.kind : 'expense';
    let cat = tx ? tx.category_id : null;
    const s = sheet(isEdit ? 'Edit transaction' : 'New transaction', `
      ${linked ? `<div class="readonly-bar glass">🔗 Linked to <b>${esc(tx.commitment_name)}</b> ${tx.period ? '(' + monthLabel(tx.period) + ')' : '(extra payment)'}. ${tx.commitment_type === 'income' ? (tx.created_by ? 'Recorded from recurring income.' : 'Recorded automatically on pay day.') : `Changes here also update the ${tx.commitment_type === 'debt' ? 'debt balance' : 'bill status'}.`}</div>` : ''}
      ${linked ? '' : `<div class="seg inc-exp" id="kind"><button data-v="expense">Expense</button><button data-v="income">Income</button></div>`}
      <input class="input amount" id="amt" inputmode="decimal" placeholder="RM 0.00" autocomplete="off" value="${tx ? plain(tx.amount_cents) : ''}" aria-label="Amount">
      <div class="section-label">Category</div>
      <div class="cat-picker" id="cats"></div>
      <label class="field"><span>Date</span><input class="input" type="date" id="date" value="${tx ? tx.date : todayISO()}"></label>
      <div id="fmWrap" hidden>
        <div class="section-label" style="margin-top:0">Use this money for</div>
        <div class="seg" id="fm" style="margin-bottom:6px"></div>
        <div class="hint" style="margin:0 4px 12px">Salary usually pays for <b>next month's</b> bills &amp; expenses.</div>
      </div>
      <label class="field"><span>Note</span><input class="input" id="note" maxlength="200" placeholder="Optional, e.g. Lunch with team" value="${esc(tx ? tx.note : '')}"></label>
      <button class="btn primary block" id="save">${isEdit ? 'Save changes' : 'Add transaction'}</button>
      ${isEdit ? '<button class="btn danger block" id="del" style="margin-top:10px">Delete transaction</button>' : ''}`);

    // Which month an income funds, as an offset from the month of its date (0 = same month, 1 = next).
    let fmOffset = tx && tx.kind === 'income' && tx.for_month ? monthDiff(tx.date.slice(0, 7), tx.for_month) : 0;
    let fmTouched = !!(tx && tx.for_month);
    const drawFm = () => {
      s.$('#fmWrap').hidden = kind !== 'income';
      if (kind !== 'income') return;
      const base = (s.$('#date').value || todayISO()).slice(0, 7);
      const offs = [...new Set([0, 1, fmOffset])].sort((a, b) => a - b);
      s.$('#fm').innerHTML = offs.map((o) => `<button type="button" data-o="${o}" class="${o === fmOffset ? 'on' : ''}">${monthShort(addMonth(base, o))} ${addMonth(base, o).slice(0, 4)}${o === 0 ? ' · same month' : o === 1 ? ' · next month' : ''}</button>`).join('');
      s.$$('#fm button').forEach((b) => (b.onclick = () => { fmOffset = Number(b.dataset.o); fmTouched = true; drawFm(); }));
    };
    s.$('#date').addEventListener('change', drawFm);
    const drawCats = () => {
      const list = cats.filter((c) => c.kind === kind);
      s.$('#cats').innerHTML = list.length
        ? list.map((c) => `<button type="button" data-c="${c.id}" class="${c.id === cat ? 'on' : ''}"><span class="ci">${esc(c.icon)}</span><span>${esc(c.name)}</span></button>`).join('')
        : '<div class="hint" style="grid-column:1/-1;margin:0">No categories yet. Add some in More → Categories.</div>';
      s.$$('#cats button').forEach((b) => (b.onclick = () => {
        cat = Number(b.dataset.c);
        const picked = cats.find((c) => c.id === cat);
        if (kind === 'income' && !fmTouched) fmOffset = picked && /salary|gaji/i.test(picked.name) ? 1 : 0;
        drawCats();
      }));
      s.$$('#kind button').forEach((b) => b.classList.toggle('on', b.dataset.v === kind));
      drawFm();
    };
    s.$$('#kind button').forEach((b) => (b.onclick = () => { if (kind !== b.dataset.v) { kind = b.dataset.v; cat = null; drawCats(); } }));
    drawCats();
    if (!isEdit) setTimeout(() => s.$('#amt').focus(), 250);

    const saveBtn = s.$('#save');
    saveBtn.onclick = () => {
      const amount = s.$('#amt').value;
      if (!validAmount(amount)) return toast('Enter a valid amount', 'err');
      if (!cat) return toast('Choose a category', 'err');
      const body = { amount, category_id: cat, date: s.$('#date').value, note: s.$('#note').value };
      if (!linked) body.kind = kind;
      if (kind === 'income') body.for_month = addMonth((body.date || todayISO()).slice(0, 7), fmOffset);
      busy(saveBtn, async () => {
        if (isEdit) await api('PATCH', `/api/transactions/${tx.id}`, body);
        else await api('POST', '/api/transactions', body);
        s.close();
        toast(isEdit ? 'Saved' : 'Transaction added');
        render();
      });
    };
    const del = s.$('#del');
    if (del) del.onclick = async () => {
      const extra = !linked ? '' : tx.commitment_type === 'income' ? ` It won't be recorded again automatically for ${monthLabel(tx.period)}.`
        : tx.commitment_type === 'debt' ? ` ${tx.commitment_name} balance will increase back.` : ` ${tx.commitment_name} will show as unpaid again.`;
      if (!(await confirmDlg('Delete transaction?', `This cannot be undone.${extra}`, 'Delete', true))) return;
      busy(del, async () => {
        await api('DELETE', `/api/transactions/${tx.id}`);
        s.close(); toast('Deleted'); render();
      });
    };
  }

  // ------------------------------------------------------------------ COMMITMENTS
  async function viewCommitments({ el, alive }) {
    const d = await api('GET', `/api/commitments?month=${S.month}`);
    if (!alive()) return;
    const tab = S.ctab;
    const s = d.summary;
    const pp = s.due_total ? Math.round((s.paid_total / s.due_total) * 100) : 0;
    let body = '';
    if (tab === 'month') {
      body = `${monthNav()}
        <section class="card glass">
          <div class="stats three">
            <div class="stat"><div class="k">Total</div><div class="v">${money(s.due_total)}</div></div>
            <div class="stat"><div class="k">Paid</div><div class="v inc">${money(s.paid_total)}</div></div>
            <div class="stat"><div class="k">Unpaid</div><div class="v ${s.unpaid_total ? 'exp' : ''}">${money(s.unpaid_total)}</div></div>
          </div>
          <div class="progress good" style="margin-top:12px"><i style="width:${pp}%"></i></div>
          <div class="hint" style="margin:8px 2px 0">${s.count - s.unpaid_count} of ${s.count} paid · tap ✓ to mark as paid</div>
        </section>
        <section class="card glass">${d.items.length ? `<div class="list">${d.items.map(billRow).join('')}</div>`
          : `<div class="empty"><div class="e-ico">🧾</div>No bills for ${monthLabel(S.month)}.<br>Add a debt or recurring bill in the other tabs.</div>`}</section>`;
    } else if (tab === 'debts') {
      const settled = d.debts.filter((x) => x.settled);
      const active = d.debts.filter((x) => !x.settled);
      const paidPct = d.debt_total ? Math.round(((d.debt_total - d.debt_balance) / d.debt_total) * 100) : 0;
      body = `<button class="btn primary block" id="addDebt" style="margin-bottom:14px">${svg('plus')} Add debt</button>
        ${d.debts.length ? `<section class="card glass hero">
          <div class="label">Total debt balance</div><div class="big">${money(d.debt_balance)}</div>
          <div class="progress good"><i style="width:${paidPct}%"></i></div>
          <div class="hint" style="margin:8px 2px 0">${paidPct}% paid of ${money(d.debt_total)} · ${active.length} active</div></section>` : ''}
        <section class="card glass">${active.length ? active.map(debtCard).join('')
          : '<div class="empty"><div class="e-ico">🏦</div>No active debts.<br><span class="faint">e.g. car loan, housing loan, PTPTN, personal loan</span></div>'}</section>
        ${settled.length ? `<div class="section-label">Settled</div><section class="card glass">${settled.map(debtCard).join('')}</section>` : ''}`;
    } else if (tab === 'income') {
      const total = d.income.reduce((a, r) => a + r.amount_cents, 0);
      body = `<button class="btn primary block" id="addInc" style="margin-bottom:14px">${svg('plus')} Add recurring income</button>
        <section class="card glass"><div class="hint" style="margin:0">💡 Recurring income (e.g. salary) is <b>recorded automatically</b> on pay day and counts as money for the <b>following month</b> (salary on 25 Oct pays November's bills). If the amount is different, just edit the transaction.</div></section>
        <section class="card glass">
          ${d.income.length ? `<div class="kv" style="margin-bottom:4px"><span>Total per month</span><b class="inc">${money(total)}</b></div><div class="list">${d.income.map((r) => `
            <button class="row tap" data-inc="${r.id}"><span class="ico">${esc((r.category || {}).icon || '💼')}</span>
            <span class="main"><div class="t">${esc(r.name)}</div><div class="s">${r.received ? `<span style="color:var(--good);font-weight:600">✓ Received ${shortDate(r.received.date)}</span>` : `Next: ${shortDate(r.next_date)}`} · every ${ordinal(r.due_day)}</div></span>
            <span class="amt inc">${money(r.amount_cents)}<small>/month</small></span></button>`).join('')}</div>`
            : '<div class="empty"><div class="e-ico">💼</div>No recurring income.<br><span class="faint">e.g. salary, allowance, rental income</span></div>'}
        </section>`;
    } else {
      const total = d.recurring.reduce((a, r) => a + r.amount_cents, 0);
      body = `<button class="btn primary block" id="addRec" style="margin-bottom:14px">${svg('plus')} Add recurring bill</button>
        <section class="card glass">
          ${d.recurring.length ? `<div class="kv" style="margin-bottom:4px"><span>Total per month</span><b>${money(total)}</b></div><div class="list">${d.recurring.map((r) => `
            <button class="row tap" data-rec="${r.id}"><span class="ico">${esc((r.category || {}).icon || '🔁')}</span>
            <span class="main"><div class="t">${esc(r.name)}</div><div class="s">Every ${ordinal(r.due_day)} · ${esc((r.category || {}).name || 'Uncategorized')}</div></span>
            <span class="amt">${money(r.amount_cents)}<small>/month</small></span></button>`).join('')}</div>`
            : '<div class="empty"><div class="e-ico">🔁</div>No recurring bills.<br><span class="faint">e.g. rent, internet, Netflix, insurance</span></div>'}
        </section>`;
    }
    el.innerHTML = `
      <div class="seg" id="ctab">${[['month', 'This Month'], ['debts', 'Debts'], ['recurring', 'Bills'], ['income', 'Income']].map(([v, l]) => `<button data-v="${v}" class="${tab === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      ${body}`;
    $$('#ctab button', el).forEach((b) => (b.onclick = () => { S.ctab = b.dataset.v; render(); }));
    bindMonthNav(el);
    bindBillRows(el, d.items, S.month);
    $$('[data-debt]', el).forEach((b) => (b.onclick = () => debtSheet(Number(b.dataset.debt))));
    const rmap = new Map(d.recurring.map((r) => [String(r.id), r]));
    $$('[data-rec]', el).forEach((b) => (b.onclick = () => commitmentForm('recurring', rmap.get(b.dataset.rec))));
    const imap = new Map(d.income.map((r) => [String(r.id), r]));
    $$('[data-inc]', el).forEach((b) => (b.onclick = () => incomeSheet(imap.get(b.dataset.inc))));
    const ad = $('#addDebt', el); if (ad) ad.onclick = () => commitmentForm('debt');
    const ar = $('#addRec', el); if (ar) ar.onclick = () => commitmentForm('recurring');
    const ai = $('#addInc', el); if (ai) ai.onclick = () => commitmentForm('income');
  }

  const dueDateFor = (month, day) => {
    const [y, m] = month.split('-').map(Number);
    return `${month}-${pad(Math.min(day, new Date(y, m, 0).getDate()))}`;
  };
  // First month a new recurring income will be auto-recorded (skip this month if pay day already passed).
  const firstIncomeMonth = (day) => (dueDateFor(curMonth(), day) > todayISO() ? curMonth() : addMonth(curMonth(), 1));

  async function commitmentForm(type, c) {
    const isDebt = type === 'debt';
    const isInc = type === 'income';
    let cats;
    try { cats = (await getCats()).filter((x) => x.kind === (isInc ? 'income' : 'expense')); } catch (e) { return toast(e.message, 'err'); }
    const noun = isDebt ? 'debt' : isInc ? 'income' : 'bill';
    const defCat = c ? c.category_id : (cats.find((x) => x.name === (isDebt ? 'Loan & Debt' : isInc ? 'Salary' : 'Bills & Utilities')) || {}).id;
    const defDay = c ? c.due_day : isInc ? 25 : 1;
    const defStart = c ? c.start_month : isInc ? firstIncomeMonth(defDay) : S.month;
    const title = c ? `Edit ${noun}` : isDebt ? 'New debt' : isInc ? 'New recurring income' : 'New recurring bill';
    const s = sheet(title, `
      <label class="field"><span>Name</span><input class="input" id="name" maxlength="60" placeholder="${isDebt ? 'e.g. Car loan' : isInc ? 'e.g. Salary' : 'e.g. Internet'}" value="${esc(c ? c.name : '')}"></label>
      ${isDebt ? `<label class="field"><span>Total debt (RM)</span><input class="input" id="total" inputmode="decimal" placeholder="50000.00" value="${c ? plain(c.total_cents) : ''}"></label>
        <div class="hint">Total amount you need to pay, including interest.</div>
        <label class="field"><span>Already paid before (RM)</span><input class="input" id="opening" inputmode="decimal" placeholder="0.00" value="${c && c.opening_paid_cents ? plain(c.opening_paid_cents) : ''}"></label>
        <div class="hint">Optional. Amount already paid before you started using this app (not counted as expense).</div>` : ''}
      <div class="field-row">
        <label class="field"><span>Monthly (RM)</span><input class="input" id="amount" inputmode="decimal" placeholder="${isInc ? '5000.00' : '500.00'}" value="${c ? plain(c.amount_cents) : ''}"></label>
        <label class="field"><span>${isInc ? 'Pay day' : 'Due day'}</span><select class="input" id="due">${Array.from({ length: 31 }, (_, i) => i + 1).map((n) => `<option value="${n}" ${defDay === n ? 'selected' : ''}>${ordinal(n)}</option>`).join('')}</select></label>
      </div>
      <div class="field-row">
        <label class="field"><span>Category</span><select class="input" id="cat"><option value="">Uncategorized</option>${cats.map((x) => `<option value="${x.id}" ${x.id === defCat ? 'selected' : ''}>${esc(x.icon)} ${esc(x.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Start month</span><input class="input" type="month" id="start" value="${defStart}"></label>
      </div>
      ${isInc ? '<div class="hint" id="firstHint"></div>' : ''}
      <label class="field"><span>Note</span><input class="input" id="note" maxlength="200" placeholder="Optional" value="${esc(c ? c.note : '')}"></label>
      <button class="btn primary block" id="save">${c ? 'Save changes' : `Add ${noun}`}</button>
      ${c ? `<button class="btn danger block" id="del" style="margin-top:10px">Delete ${noun}</button>` : ''}`);
    if (isInc) {
      let startTouched = !!c;
      const startEl = s.$('#start');
      const dueEl = s.$('#due');
      const hint = () => {
        const day = Number(dueEl.value);
        if (!startTouched) startEl.value = firstIncomeMonth(day);
        let m = startEl.value || curMonth();
        if (c && (c.received || c.skipped_this_month) && m <= curMonth()) m = addMonth(curMonth(), 1);
        s.$('#firstHint').innerHTML = `🤖 ${c ? 'Next' : 'First'} automatic record: <b>${shortDate(dueDateFor(m, day))}</b>`;
      };
      startEl.oninput = () => { startTouched = true; hint(); };
      dueEl.onchange = hint;
      hint();
    }
    const save = s.$('#save');
    save.onclick = () => {
      const body = {
        type, name: s.$('#name').value.trim(), amount: s.$('#amount').value, due_day: Number(s.$('#due').value),
        category_id: s.$('#cat').value ? Number(s.$('#cat').value) : null, start_month: s.$('#start').value || defStart, note: s.$('#note').value,
      };
      if (!body.name) return toast('Name is required', 'err');
      if (!validAmount(body.amount)) return toast('Enter a valid monthly amount', 'err');
      if (isDebt) {
        body.total = s.$('#total').value;
        body.opening_paid = s.$('#opening').value || '0';
        if (!validAmount(body.total)) return toast('Enter a valid total debt', 'err');
      }
      busy(save, async () => {
        if (c) await api('PATCH', `/api/commitments/${c.id}`, body);
        else await api('POST', '/api/commitments', body);
        s.close(); toast(c ? 'Saved' : 'Added'); render();
      });
    };
    const del = s.$('#del');
    if (del) del.onclick = async () => {
      const msg = isInc ? 'It will no longer be recorded automatically. Past income stays in your transaction history.'
        : 'It will stop appearing as a monthly bill. Past payments stay in your transaction history.';
      if (!(await confirmDlg(`Delete ${c.name}?`, msg, 'Delete', true))) return;
      busy(del, async () => {
        await api('DELETE', `/api/commitments/${c.id}`);
        s.close(); toast('Deleted'); render();
      });
    };
  }

  async function incomeSheet(r) {
    let d;
    try { d = await api('GET', `/api/commitments/${r.id}/payments`); } catch (e) { return toast(e.message, 'err'); }
    const c = d.commitment;
    const canRecordNow = !c.received && !c.skipped_this_month && c.next_date.slice(0, 7) === curMonth();
    const s = sheet(c.name, `
      <div style="text-align:center;margin:4px 0 14px">
        <div style="font-size:34px">${esc((c.category || {}).icon || '💼')}</div>
        <div class="inc" style="font-size:30px;font-weight:800;letter-spacing:-0.02em">${money(c.amount_cents)}</div>
        <div class="muted" style="font-size:13px">every ${ordinal(c.due_day)} of the month</div>
      </div>
      <div class="kv"><span>This month</span><b>${c.received ? `<span class="badge good">✓ Received ${shortDate(c.received.date)}</span>` : c.skipped_this_month ? '<span class="badge gray">Removed</span>' : c.start_month > curMonth() ? `<span class="badge gray">Starts ${monthLabel(c.start_month)}</span>` : '<span class="badge warn">Not yet</span>'}</b></div>
      <div class="kv"><span>Next automatic record</span><b>${shortDate(c.next_date)}</b></div>
      <div class="kv"><span>Counts for</span><b>${monthLabel(addMonth(c.next_date.slice(0, 7), 1))}</b></div>
      <div class="kv"><span>Category</span><b>${esc((c.category || {}).name || 'Uncategorized')}</b></div>
      <div class="kv"><span>Total received</span><b>${money(c.paid_cents)}</b></div>
      ${c.note ? `<div class="kv"><span>Note</span><b>${esc(c.note)}</b></div>` : ''}
      ${canRecordNow ? `<div class="hint" style="margin:14px 4px 8px">Got paid early? Record it now and it won't be added again on pay day.</div>
        <label class="field"><span>Amount received (RM)</span><input class="input" id="amt" inputmode="decimal" value="${plain(c.amount_cents)}"></label>
        <button class="btn primary block" id="now">${svg('check')} Record now</button>` : ''}
      <button class="btn block" id="edit" style="margin-top:10px">Edit</button>
      <div class="section-label">History</div>
      ${d.payments.length ? `<div class="list">${d.payments.map((t) => txRow(t, true)).join('')}</div>` : '<div class="empty" style="padding:12px">Nothing recorded yet</div>'}`);
    bindTxRows(s.el, d.payments);
    s.$$('[data-tx]').forEach((b) => b.addEventListener('click', () => s.close()));
    const now = s.$('#now');
    if (now) now.onclick = () => {
      const amount = s.$('#amt').value;
      if (!validAmount(amount)) return toast('Enter a valid amount', 'err');
      busy(now, async () => {
        await api('POST', `/api/commitments/${c.id}/pay`, { month: curMonth(), amount, date: todayISO() });
        s.close(); toast(`✓ ${c.name} recorded`); render();
      });
    };
    const ed = s.$('#edit');
    if (ed) ed.onclick = () => { s.close(); commitmentForm('income', c); };
  }

  async function debtSheet(id) {
    let d;
    try { d = await api('GET', `/api/commitments/${id}/payments`); } catch (e) { return toast(e.message, 'err'); }
    const c = d.commitment;
    const s = sheet(c.name, `
      <div style="text-align:center;margin:4px 0 14px">
        <div class="muted" style="font-size:13px;font-weight:600">Balance</div>
        <div style="font-size:32px;font-weight:800;letter-spacing:-0.02em">${money(c.balance_cents)}</div>
        ${c.settled ? '<span class="badge good">✓ Fully settled</span>' : ''}
      </div>
      <div class="progress ${c.settled ? 'good' : ''}" style="margin-bottom:12px"><i style="width:${c.progress}%"></i></div>
      <div class="kv"><span>Total debt</span><b>${money(c.total_cents)}</b></div>
      ${c.opening_paid_cents ? `<div class="kv"><span>Paid before app</span><b>${money(c.opening_paid_cents)}</b></div>` : ''}
      <div class="kv"><span>Paid in app</span><b>${money(c.paid_cents)}</b></div>
      <div class="kv"><span>Progress</span><b>${c.progress}%</b></div>
      <div class="kv"><span>Monthly</span><b>${money(c.amount_cents)} · every ${ordinal(c.due_day)}</b></div>
      ${c.settled ? '' : `<div class="kv"><span>Months left</span><b>${c.months_left}</b></div><div class="kv"><span>Estimated finish</span><b>${monthLabel(c.est_end_month)}</b></div>`}
      ${c.note ? `<div class="kv"><span>Note</span><b>${esc(c.note)}</b></div>` : ''}
      <div class="btn-row" style="margin-top:16px">
        ${!c.settled && c.active ? '<button class="btn" id="extra">+ Extra payment</button>' : ''}
        ${c.active ? '<button class="btn" id="edit">Edit</button>' : ''}
      </div>
      <div class="section-label">Payment history</div>
      ${d.payments.length ? `<div class="list">${d.payments.map((t) => txRow(t, true)).join('')}</div>` : '<div class="empty" style="padding:12px">No payments recorded yet</div>'}`);
    bindTxRows(s.el, d.payments);
    s.$$('[data-tx]').forEach((b) => b.addEventListener('click', () => s.close()));
    const ex = s.$('#extra');
    if (ex) ex.onclick = () => { s.close(); extraPaymentSheet(c); };
    const ed = s.$('#edit');
    if (ed) ed.onclick = () => { s.close(); commitmentForm('debt', c); };
  }

  function extraPaymentSheet(c) {
    const s = sheet('Extra payment', `
      <p class="hint" style="margin:0 4px 12px">Pay more than the monthly instalment for <b>${esc(c.name)}</b>. Balance: <b>${money(c.balance_cents)}</b>. This is recorded as an expense and reduces the debt.</p>
      <input class="input amount" id="amt" inputmode="decimal" placeholder="RM 0.00" aria-label="Amount">
      <label class="field" style="margin-top:12px"><span>Date</span><input class="input" type="date" id="date" value="${todayISO()}"></label>
      <label class="field"><span>Note</span><input class="input" id="note" maxlength="200" placeholder="Optional"></label>
      <button class="btn primary block" id="save">Record payment</button>`);
    const b = s.$('#save');
    b.onclick = () => {
      const amount = s.$('#amt').value;
      if (!validAmount(amount)) return toast('Enter a valid amount', 'err');
      busy(b, async () => {
        await api('POST', `/api/commitments/${c.id}/extra`, { amount, date: s.$('#date').value, note: s.$('#note').value });
        s.close(); toast('Extra payment recorded'); render();
      });
    };
  }

  // ------------------------------------------------------------------ BUDGETS
  async function viewBudgets({ el, alive }) {
    const d = await api('GET', `/api/budgets?month=${S.month}`);
    if (!alive()) return;
    const withB = d.items.filter((i) => i.limit_cents);
    const noB = d.items.filter((i) => !i.limit_cents);
    const p = d.total_limit ? Math.round((d.total_spent / d.total_limit) * 100) : 0;
    const status = (i) => {
      const left = i.limit_cents - i.spent_cents;
      return left < 0 ? `<span class="badge bad">⚠️ Over by ${money(-left)}</span>` : i.pct >= 80 ? `<span class="badge warn">${money(left)} left</span>` : `<span class="badge good">${money(left)} left</span>`;
    };
    el.innerHTML = `${monthNav()}
      ${withB.length ? `<section class="card glass hero">
        <div class="label">Spent of monthly budget</div>
        <div class="big">${money(d.total_spent)} <span class="muted" style="font-size:16px;font-weight:600">/ ${money(d.total_limit)}</span></div>
        <div class="progress ${pctClass(p)}"><i style="width:${Math.min(p, 100)}%"></i></div>
        <div class="hint" style="margin:8px 2px 0">${p}% used · ${d.total_limit - d.total_spent >= 0 ? money(d.total_limit - d.total_spent) + ' left' : 'over by ' + money(d.total_spent - d.total_limit)}</div></section>
        <section class="card glass"><div class="list">${withB.map((i) => `
          <button class="row tap" data-b="${i.category_id}" style="flex-wrap:wrap">
            <span class="ico">${esc(i.icon)}</span>
            <span class="main"><div class="t">${esc(i.name)}</div><div class="s">${money(i.spent_cents)} of ${money(i.limit_cents)}</div></span>
            ${status(i)}
            <div class="progress ${pctClass(i.pct)}" style="flex-basis:100%;margin-top:2px"><i style="width:${Math.min(i.pct, 100)}%"></i></div>
          </button>`).join('')}</div></section>`
        : `<div class="card glass empty"><div class="e-ico">🎯</div>No budgets yet.<br>Pick a category below to set a monthly limit.</div>`}
      ${noB.length ? `<div class="section-label">No budget set</div><section class="card glass"><div class="list">${noB.map((i) => `
        <button class="row tap" data-b="${i.category_id}"><span class="ico">${esc(i.icon)}</span>
          <span class="main"><div class="t">${esc(i.name)}</div><div class="s">Spent ${money(i.spent_cents)} this month</div></span>
          <span class="badge">Set budget</span></button>`).join('')}</div></section>` : ''}`;
    bindMonthNav(el);
    const map = new Map(d.items.map((i) => [String(i.category_id), i]));
    $$('[data-b]', el).forEach((b) => (b.onclick = () => budgetSheet(map.get(b.dataset.b))));
  }

  function budgetSheet(i) {
    const s = sheet(`${i.icon} ${i.name} budget`, `
      <p class="hint" style="margin:0 4px 12px">Monthly spending limit for this category. You'll see a warning at 80% and when you go over.</p>
      <input class="input amount" id="amt" inputmode="decimal" placeholder="RM 0.00" value="${i.limit_cents ? plain(i.limit_cents) : ''}" aria-label="Budget amount">
      <div style="height:14px"></div>
      <button class="btn primary block" id="save">Save budget</button>
      ${i.limit_cents ? '<button class="btn danger block" id="rm" style="margin-top:10px">Remove budget</button>' : ''}`);
    const put = (amount, btn) => busy(btn, async () => {
      await api('PUT', '/api/budgets', { category_id: i.category_id, amount });
      s.close(); toast('Budget saved'); render();
    });
    s.$('#save').onclick = (e) => {
      const v = s.$('#amt').value;
      if (!validAmount(v)) return toast('Enter a valid amount', 'err');
      put(v, e.currentTarget);
    };
    const rm = s.$('#rm');
    if (rm) rm.onclick = () => put('0', rm);
  }

  // ------------------------------------------------------------------ MORE
  async function viewMore({ el }) {
    const theme = lsGet('audrix_theme') || 'system';
    const item = (href, icon, title, sub) => `<a class="row tap" href="${href}"><span class="ico">${icon}</span><span class="main"><div class="t">${title}</div>${sub ? `<div class="s">${sub}</div>` : ''}</span><span class="chev">${svg('chevR')}</span></a>`;
    const lb = Store.lastBackup();
    el.innerHTML = `
      <section class="card glass" style="display:flex;align-items:center;gap:14px">
        <span class="avatar lg">${esc(initials(S.me.display_name))}</span>
        <div style="flex:1;min-width:0"><div style="font-weight:700;font-size:17px">${esc(S.me.display_name)}</div>
        <div class="muted" style="font-size:13px">Data is saved on this device only</div></div>
      </section>
      <section class="card glass menu-list"><div class="list">
        ${item('#/budgets', '🎯', 'Budgets', 'Monthly limits per category')}
        ${item('#/categories', '🏷️', 'Categories', 'Income & expense categories')}
        ${item('#/backup', '💾', 'Backup & Restore', lb ? 'Last backup ' + dateOnly(lb) : 'Download or import your data')}
        ${item('#/account', '👤', 'Profile', 'Your name')}
      </div></section>
      <section class="card glass">
        <h3>Appearance</h3>
        <div class="seg" id="theme" style="margin:0">${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<button data-v="${v}" class="${theme === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      </section>
      ${installCard()}
      <p class="faint" style="text-align:center;font-size:12px;margin-top:18px">Audrix v1.0</p>`;
    $$('#theme button', el).forEach((b) => (b.onclick = () => { lsSet('audrix_theme', b.dataset.v); applyTheme(); $$('#theme button', el).forEach((x) => x.classList.toggle('on', x === b)); }));
    const ins = $('#install', el);
    if (ins) ins.onclick = async () => { S.installPrompt.prompt(); await S.installPrompt.userChoice; S.installPrompt = null; render(); };
  }

  // Install: use the browser's prompt when it offers one, otherwise explain how to install by hand.
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function installCard() {
    if (isStandalone()) return '';
    if (S.installPrompt) return '<button class="btn block glass" id="install" style="margin-bottom:14px">📲 Install app</button>';
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const steps = ios
      ? (/crios|fxios|edgios/i.test(ua)
        ? 'Open this page in <b>Safari</b>, tap <b>Share</b> → <b>Add to Home Screen</b>.'
        : 'Tap <b>Share</b> → <b>Add to Home Screen</b>.')
      : 'Open the browser menu <b>⋮</b> → <b>Add to Home screen</b> (or <b>Install app</b>) → <b>Install</b>.<br>If that option is missing, Audrix may already be installed: look for its icon on your home screen or app drawer.';
    return `<section class="card glass"><h3>📲 Install Audrix</h3><div class="hint" style="margin:0">${steps}</div></section>`;
  }

  // ------------------------------------------------------------------ CATEGORIES
  async function viewCategories({ el, alive }) {
    S.cats = null;
    const cats = await getCats();
    if (!alive()) return;
    const list = cats.filter((c) => c.kind === S.catKind);
    el.innerHTML = `
      <div class="seg" id="kseg">${[['expense', 'Expense'], ['income', 'Income']].map(([v, l]) => `<button data-v="${v}" class="${S.catKind === v ? 'on' : ''}">${l}</button>`).join('')}</div>
      <button class="btn primary block" id="add" style="margin-bottom:14px">${svg('plus')} Add category</button>
      <section class="card glass"><div class="list">${list.map((c) => `
        <button class="row tap" data-c="${c.id}"><span class="ico" style="box-shadow: inset 0 0 0 2px ${esc(c.color)}55">${esc(c.icon)}</span>
        <span class="main"><div class="t">${esc(c.name)}</div><div class="s">${c.used} transaction${c.used === 1 ? '' : 's'}</div></span>
        <span class="dot" style="background:${esc(c.color)};width:12px;height:12px"></span></button>`).join('') || '<div class="empty">No categories</div>'}</div></section>`;
    $$('#kseg button', el).forEach((b) => (b.onclick = () => { S.catKind = b.dataset.v; render(); }));
    const add = $('#add', el); if (add) add.onclick = () => categorySheet(null);
    const map = new Map(cats.map((c) => [String(c.id), c]));
    $$('[data-c]', el).forEach((b) => (b.onclick = () => categorySheet(map.get(b.dataset.c))));
  }

  function categorySheet(c) {
    let color = c ? c.color : PALETTE[0];
    const s = sheet(c ? 'Edit category' : `New ${S.catKind} category`, `
      <div class="field-row" style="grid-template-columns:90px 1fr">
        <label class="field"><span>Icon</span><input class="input" id="icon" maxlength="8" style="text-align:center;font-size:22px" value="${esc(c ? c.icon : '🏷️')}"></label>
        <label class="field"><span>Name</span><input class="input" id="name" maxlength="40" value="${esc(c ? c.name : '')}"></label>
      </div>
      <div class="section-label" style="margin-top:0">Choose icon</div>
      <div class="icon-picker" id="ip">${[...new Set([...(S.catKind === 'income' ? CAT_ICONS.income : []), ...CAT_ICONS.expense, ...(S.catKind === 'income' ? [] : CAT_ICONS.income)])]
        .map((i) => `<button type="button" data-ic="${esc(i)}" aria-label="Icon ${esc(i)}">${esc(i)}</button>`).join('')}</div>
      <div class="hint">Or type any emoji in the Icon box (Windows: <b>Win + .</b> · Mac: <b>Ctrl + Cmd + Space</b>).</div>
      <div class="section-label" style="margin-top:4px">Color</div>
      <div class="swatches" id="sw">${PALETTE.map((p) => `<button type="button" data-col="${p}" style="background:${p}" aria-label="Color ${p}"></button>`).join('')}</div>
      <button class="btn primary block" id="save">${c ? 'Save' : 'Add category'}</button>
      ${c ? '<button class="btn danger block" id="del" style="margin-top:10px">Delete category</button>' : ''}`);
    const drawSw = () => s.$$('#sw button').forEach((b) => b.classList.toggle('on', b.dataset.col === color));
    s.$$('#sw button').forEach((b) => (b.onclick = () => { color = b.dataset.col; drawSw(); }));
    drawSw();
    const iconInput = s.$('#icon');
    const drawIc = () => s.$$('#ip button').forEach((b) => b.classList.toggle('on', b.dataset.ic === iconInput.value.trim()));
    s.$$('#ip button').forEach((b) => (b.onclick = () => { iconInput.value = b.dataset.ic; drawIc(); }));
    iconInput.oninput = drawIc;
    drawIc();
    const save = s.$('#save');
    save.onclick = () => {
      const body = { name: s.$('#name').value.trim(), icon: s.$('#icon').value.trim(), color };
      if (!body.name) return toast('Name is required', 'err');
      busy(save, async () => {
        if (c) await api('PATCH', `/api/categories/${c.id}`, body);
        else await api('POST', '/api/categories', { ...body, kind: S.catKind });
        S.cats = null; s.close(); toast('Saved'); render();
      });
    };
    const del = s.$('#del');
    if (del) del.onclick = async () => {
      if (!(await confirmDlg(`Delete ${c.name}?`, c.used ? `${c.used} transaction(s) will become "Uncategorized". Budget for this category will be removed.` : 'This category will be removed.', 'Delete', true))) return;
      busy(del, async () => {
        await api('DELETE', `/api/categories/${c.id}`);
        S.cats = null; s.close(); toast('Deleted'); render();
      });
    };
  }

  // ------------------------------------------------------------------ BACKUP & RESTORE
  async function viewBackup({ el }) {
    const lb = Store.lastBackup();
    el.innerHTML = `
      <section class="card glass">
        <h3>Your data stays on this device</h3>
        <p class="hint" style="margin:0">Audrix has no server and no account. Everything you add is saved in this browser only. If you clear your browsing data, or switch phone or browser, it will be gone, so <b>download a backup regularly</b> and import it on the new device.</p>
      </section>
      <section class="card glass">
        <h3>Backup</h3>
        <p class="hint" style="margin:0 2px 14px">${lb ? `Last backup: <b>${dateOnly(lb)}</b>.` : 'You have not made a backup yet.'} The file (.json) has all your transactions, bills, debts, income, categories and budgets.</p>
        <button class="btn primary block" id="bk">${svg('download')} Download backup (.json)</button>
      </section>
      <section class="card glass">
        <h3>Restore</h3>
        <p class="hint" style="margin:0 2px 14px">Import a backup file made by Audrix. You choose whether to replace your current data or merge the two.</p>
        <input type="file" id="file" accept=".json,application/json" hidden>
        <button class="btn block" id="imp">${svg('upload')} Import backup (.json)</button>
      </section>
      <section class="card glass">
        <h3>Spreadsheet export</h3>
        <p class="hint" style="margin:0 2px 14px">For reading or printing only (it cannot be imported back). Leave dates empty to export everything. Excel has sheets for Transactions, Debts, Recurring bills, Recurring income and Budget.</p>
        <div class="field-row">
          <label class="field"><span>From</span><input class="input" type="date" id="from"></label>
          <label class="field"><span>To</span><input class="input" type="date" id="to"></label>
        </div>
        <button class="btn block" data-f="xlsx">${svg('download')} Download Excel (.xlsx)</button>
        <button class="btn block" data-f="csv" style="margin-top:10px">${svg('download')} Download CSV (transactions)</button>
      </section>
      <section class="card glass">
        <h3>Erase all data</h3>
        <p class="hint" style="margin:0 2px 14px">Deletes everything saved on this device and starts fresh. Download a backup first.</p>
        <button class="btn danger block" id="erase">Erase all data</button>
      </section>`;

    $('#bk', el).onclick = () => { Exporter.backup(); toast('Backup downloaded'); setTimeout(render, 300); };

    $$('[data-f]', el).forEach((b) => (b.onclick = () => busy(b, async () => {
      await Exporter.spreadsheet(b.dataset.f, $('#from', el).value, $('#to', el).value);
    })));

    const file = $('#file', el);
    $('#imp', el).onclick = () => file.click();
    file.onchange = async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      let raw;
      let info;
      try {
        if (f.size > 25 * 1024 * 1024) throw new Error('This file is too large to be an Audrix backup.');
        raw = JSON.parse(await f.text());
        info = Store.inspectBackup(raw);
      } catch (e) {
        toast(e instanceof SyntaxError ? 'This file is not valid JSON.' : e.message, 'err');
        return;
      }
      importSheet(raw, info);
    };

    $('#erase', el).onclick = async () => {
      if (!(await confirmDlg('Erase all data?', 'Every transaction, bill, debt, category and budget on this device will be deleted. This cannot be undone.', 'Erase everything', true))) return;
      Store.eraseAll();
      S.cats = null;
      await loadMe();
      toast('All data erased');
      render();
    };
  }

  function importSheet(raw, info) {
    const c = info.counts;
    const cur = info.current;
    const s = sheet('Import backup', `
      <div class="kv"><span>Backup made</span><b>${info.exported_at ? shortDate(info.exported_at.slice(0, 10)) : 'Unknown'}</b></div>
      <div class="kv"><span>Transactions</span><b>${c.transactions}</b></div>
      <div class="kv"><span>Bills, debts &amp; income</span><b>${c.commitments}</b></div>
      <div class="kv"><span>Categories</span><b>${c.categories}</b></div>
      <div class="kv"><span>Budgets</span><b>${c.budgets}</b></div>
      <div style="height:14px"></div>
      ${info.current_has_data ? `<div class="readonly-bar glass">⚠️ This device already has data (${cur.transactions} transactions, ${cur.commitments} bills/debts/income). <b>Replace</b> deletes it and uses the backup. <b>Merge</b> keeps it and adds what is missing, skipping duplicates.</div>
        <button class="btn primary block" id="merge">Merge with current data</button>
        <button class="btn danger block" id="replace" style="margin-top:10px">Replace current data</button>`
        : '<button class="btn primary block" id="replace">Import backup</button>'}`);

    const run = (mode, btn) => busy(btn, async () => {
      const r = Store.importBackup(raw, mode);
      S.cats = null;
      await loadMe();
      s.close();
      const a = r.added;
      toast(mode === 'replace' ? `Imported ${a.transactions} transactions` : `Added ${a.transactions} transactions${r.skipped ? ` · ${r.skipped} duplicates skipped` : ''}`);
      $('#view').dataset.route = '';
      render();
    });
    const merge = s.$('#merge');
    if (merge) merge.onclick = () => run('merge', merge);
    const rep = s.$('#replace');
    rep.onclick = async () => {
      if (info.current_has_data && !(await confirmDlg('Replace current data?', 'Your current data on this device will be deleted and replaced by the backup. Download a backup of it first if you may need it.', 'Replace', true))) return;
      run('replace', rep);
    };
  }

  // ------------------------------------------------------------------ PROFILE
  async function viewAccount({ el }) {
    el.innerHTML = `
      <section class="card glass">
        <h3>Profile</h3>
        <label class="field"><span>Your name</span><input class="input" id="name" maxlength="60" value="${esc(S.me.display_name)}"></label>
        <button class="btn primary block" id="saveName">Save name</button>
      </section>`;
    const sn = $('#saveName', el);
    sn.onclick = () => busy(sn, async () => {
      await api('PATCH', '/api/me', { display_name: $('#name', el).value });
      await loadMe();
      toast('Name saved');
      render();
    });
  }

  // ------------------------------------------------------------------ PWA
  // The prompt can arrive after the More page is already on screen, so redraw it when it does.
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    S.installPrompt = e;
    if (S.me && currentRoute() === 'more') render();
  });
  window.addEventListener('appinstalled', () => {
    S.installPrompt = null;
    toast('Audrix installed');
    if (S.me && currentRoute() === 'more') render();
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker registration failed:', e));
  }

  boot();
})();
