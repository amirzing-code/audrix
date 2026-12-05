'use strict';
/*
 * Audrix data layer.
 *
 * Replaces the old Python/SQLite server. Everything is stored in this browser's localStorage and the
 * same API routes the UI always used (GET /api/dashboard, POST /api/transactions, ...) are answered
 * locally, so the screens did not need to change. The business rules (debt balance computed from
 * payments, recurring bills, auto-posted salary that funds next month, budgets) are a direct port of
 * the old server.
 *
 * Money is stored as integer cents. Months are 'YYYY-MM', dates are 'YYYY-MM-DD' (local time).
 */
(function (root) {
  const KEY = 'audrix_data_v1';
  const LAST_BACKUP_KEY = 'audrix_last_backup';
  const FORMAT = 'audrix-backup';
  const FORMAT_VERSION = 1;
  const MAX_CENTS = 100000000000; // RM 1 billion
  const GRAY = '#8a8a86';
  const PALETTE = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
  const DEFAULT_CATEGORIES = [
    ['expense', 'Food & Drinks', '🍔', PALETTE[0]],
    ['expense', 'Transport', '⛽', PALETTE[1]],
    ['expense', 'Bills & Utilities', '💡', PALETTE[2]],
    ['expense', 'Shopping', '🛍️', PALETTE[3]],
    ['expense', 'Health', '💊', PALETTE[4]],
    ['expense', 'Family', '👨‍👩‍👧', PALETTE[5]],
    ['expense', 'Entertainment', '🎬', PALETTE[6]],
    ['expense', 'Loan & Debt', '🏦', PALETTE[7]],
    ['expense', 'Subscriptions', '📺', PALETTE[0]],
    ['expense', 'Others', '📦', GRAY],
    ['income', 'Salary', '💼', PALETTE[2]],
    ['income', 'Side Income', '💰', PALETTE[0]],
    ['income', 'Gift', '🎁', PALETTE[4]],
    ['income', 'Others', '💵', GRAY],
  ];

  class ApiError extends Error {
    constructor(status, message) { super(message); this.status = status; }
  }

  // ------------------------------------------------------------------ dates
  const pad = (n) => String(n).padStart(2, '0');
  let clockOverride = null; // tests only: 'YYYY-MM-DD'
  const today = () => {
    if (clockOverride) return clockOverride;
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const currentMonth = () => today().slice(0, 7);
  const nowIso = () => {
    const d = new Date();
    return `${today()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };
  const monthAdd = (month, delta) => {
    const y = Number(month.slice(0, 4));
    const m = Number(month.slice(5, 7));
    const idx = y * 12 + (m - 1) + delta;
    return `${String(Math.floor(idx / 12)).padStart(4, '0')}-${pad((idx % 12) + 1)}`;
  };
  const daysIn = (month) => new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const dueDateFor = (month, day) => `${month}-${pad(Math.min(day, daysIn(month)))}`;

  // ------------------------------------------------------------------ validation helpers
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

  function parseCents(value, field = 'amount', allowZero = false) {
    if (value === null || value === undefined || value === '') throw new ApiError(400, `${cap(field)} is required`);
    const s = String(value).replace(/,/g, '').trim();
    const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(s);
    if (!m || (m[2] === '' && !m[3])) throw new ApiError(400, `${cap(field)} must be a number`);
    const whole = m[2] || '0';
    const frac = m[3] || '';
    if (whole.length > 12) throw new ApiError(400, `${cap(field)} is too large`);
    let cents = Number(whole) * 100 + Number((frac + '00').slice(0, 2)) + (frac.length > 2 && frac[2] >= '5' ? 1 : 0);
    if (m[1] && cents !== 0) cents = -cents;
    if (cents < 0 || (cents === 0 && !allowZero)) throw new ApiError(400, `${cap(field)} must be more than 0`);
    if (cents > MAX_CENTS) throw new ApiError(400, `${cap(field)} is too large`);
    return cents;
  }

  function parseMonth(value, field = 'month') {
    if (!value) return currentMonth();
    if (!MONTH_RE.test(String(value))) throw new ApiError(400, `Invalid ${field}`);
    return String(value);
  }

  const validDate = (s) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };

  function parseDate(value, field = 'date') {
    if (!value) return today();
    if (!validDate(String(value))) throw new ApiError(400, `Invalid ${field}`);
    return String(value);
  }

  function cleanText(value, field, maxLen = 120, required = false) {
    const s = String(value || '').trim();
    if (required && !s) throw new ApiError(400, `${cap(field)} is required`);
    if (s.length > maxLen) throw new ApiError(400, `${cap(field)} is too long (max ${maxLen})`);
    return s;
  }

  function asInt(value, field) {
    const n = Number(value);
    if (value === null || value === '' || value === undefined || !Number.isInteger(n)) throw new ApiError(400, `Invalid ${field}`);
    return n;
  }

  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const r1 = (x) => Math.round(x * 10) / 10;
  const money = (c) => (c / 100).toFixed(2);

  // ------------------------------------------------------------------ storage
  let db = null;

  function emptyDb() {
    return {
      profile: { display_name: 'Me' },
      seq: { category: 0, commitment: 0, transaction: 0 },
      categories: [], commitments: [], transactions: [], budgets: [],
    };
  }

  function seedCategories(d) {
    for (const [kind, name, icon, color] of DEFAULT_CATEGORIES) {
      d.categories.push({ id: ++d.seq.category, kind, name, icon, color });
    }
  }

  function fixSeq(d) {
    const max = (arr) => arr.reduce((a, x) => Math.max(a, x.id), 0);
    d.seq.category = Math.max(d.seq.category || 0, max(d.categories));
    d.seq.commitment = Math.max(d.seq.commitment || 0, max(d.commitments));
    d.seq.transaction = Math.max(d.seq.transaction || 0, max(d.transactions));
  }

  function storage() {
    try { return root.localStorage || null; } catch { return null; }
  }

  function load() {
    const ls = storage();
    if (!ls) throw new Error('This browser is blocking local storage (private mode?). Audrix cannot save data here.');
    const raw = ls.getItem(KEY);
    if (raw === null) {
      const d = emptyDb();
      seedCategories(d);
      return d;
    }
    let d;
    try { d = JSON.parse(raw); } catch { d = null; }
    if (!d || !Array.isArray(d.categories) || !Array.isArray(d.commitments) || !Array.isArray(d.transactions) || !Array.isArray(d.budgets)) {
      throw new Error('Saved data could not be read. Your data was NOT deleted (key "' + KEY + '" in browser storage). Restore from a backup, or contact support.');
    }
    d.profile = d.profile || { display_name: 'Me' };
    d.seq = d.seq || {};
    fixSeq(d);
    return d;
  }

  function save() {
    const ls = storage();
    try {
      ls.setItem(KEY, JSON.stringify(db));
    } catch (e) {
      db = null; // drop unsaved in-memory changes, reload from storage next call
      throw new ApiError(507, 'Browser storage is full or unavailable. Download a backup and free up space.');
    }
  }

  const data = () => {
    if (!db) db = load();
    return db;
  };

  // ------------------------------------------------------------------ row helpers
  const catOf = (id) => (id == null ? null : data().categories.find((c) => c.id === id) || null);
  const commOf = (id) => (id == null ? null : data().commitments.find((c) => c.id === id) || null);
  const monthOf = (t) => t.for_month || t.date.slice(0, 7);

  function row(list, id, label) {
    const r = list.find((x) => x.id === id);
    if (!r) throw new ApiError(404, `${label} not found`);
    return r;
  }

  function checkCategory(catId, kind) {
    if (catId === null || catId === undefined || catId === '' || catId === 0) return null;
    const cat = row(data().categories, asInt(catId, 'category'), 'Category');
    if (kind && cat.kind !== kind) throw new ApiError(400, 'Category does not match transaction type');
    return cat.id;
  }

  function txView(t) {
    const c = catOf(t.category_id);
    const m = commOf(t.commitment_id);
    return {
      ...t,
      category_name: c ? c.name : null,
      category_icon: c ? c.icon : null,
      category_color: c ? c.color : null,
      commitment_name: m ? m.name : null,
      commitment_type: m ? m.type : null,
      created_by_name: t.created_by ? data().profile.display_name : null,
    };
  }

  const byDateDesc = (a, b) => cmp(b.date, a.date) || b.id - a.id;

  function insertTx(fields) {
    const d = data();
    const t = {
      id: ++d.seq.transaction,
      kind: fields.kind,
      amount_cents: fields.amount_cents,
      category_id: fields.category_id ?? null,
      date: fields.date,
      note: fields.note || '',
      commitment_id: fields.commitment_id ?? null,
      period: fields.period ?? null,
      created_by: fields.created_by ?? null,
      created_at: nowIso(),
      for_month: fields.for_month ?? null,
    };
    d.transactions.push(t);
    return t;
  }

  // ------------------------------------------------------------------ commitment / debt logic
  const paidTotal = (cid) => data().transactions.reduce((a, t) => a + (t.commitment_id === cid ? t.amount_cents : 0), 0);
  const findPayment = (cid, period) => data().transactions.find((t) => t.commitment_id === cid && t.period === period) || null;

  function commitmentView(c) {
    const d = { ...c, active: !!c.active };
    const cat = catOf(c.category_id);
    d.category = cat ? { name: cat.name, icon: cat.icon, color: cat.color } : null;
    const paid = paidTotal(c.id);
    d.paid_cents = paid;
    if (c.type === 'debt') {
      const total = c.total_cents || 0;
      const done = paid + (c.opening_paid_cents || 0);
      const balance = Math.max(total - done, 0);
      d.balance_cents = balance;
      d.progress = total ? r1(Math.min(done / total, 1) * 100) : 0;
      d.settled = balance === 0;
      const monthsLeft = c.amount_cents ? Math.ceil(balance / c.amount_cents) : 0;
      d.months_left = monthsLeft;
      if (balance > 0) {
        const cm = currentMonth();
        let start = findPayment(c.id, cm) ? monthAdd(cm, 1) : cm;
        if (start < c.start_month) start = c.start_month;
        d.est_end_month = monthAdd(start, monthsLeft - 1);
      } else {
        d.est_end_month = null;
      }
    }
    return d;
  }

  /** Record recurring income for every pay day that has arrived and was not posted yet.
   *  posted_through remembers the last month handled, so a deleted auto transaction is never re-created. */
  function autoPostIncome() {
    const t = today();
    const cm = currentMonth();
    let changed = false;
    for (const c of data().commitments) {
      if (c.type !== 'income' || !c.active) continue;
      let m = c.posted_through ? monthAdd(c.posted_through, 1) : c.start_month;
      let last = null;
      for (let i = 0; i < 240; i++) {
        if (m > cm) break;
        const due = dueDateFor(m, c.due_day);
        if (due > t) break;
        if (!findPayment(c.id, m)) {
          insertTx({
            kind: 'income', amount_cents: c.amount_cents, category_id: c.category_id, date: due, note: c.name,
            commitment_id: c.id, period: m, created_by: null, for_month: monthAdd(m, 1),
          });
        }
        last = m;
        m = monthAdd(m, 1);
      }
      if (last) { c.posted_through = last; changed = true; }
    }
    if (changed) save();
  }

  function incomeView(c) {
    const v = commitmentView(c);
    const cm = currentMonth();
    const got = findPayment(c.id, cm);
    v.received = got ? { id: got.id, amount_cents: got.amount_cents, date: got.date } : null;
    const handled = !!got || (c.posted_through || '') >= cm;
    const nxt = handled ? monthAdd(cm, 1) : (cm > c.start_month ? cm : c.start_month);
    v.next_date = dueDateFor(nxt, c.due_day);
    v.skipped_this_month = handled && !got;
    return v;
  }

  function commitmentsForMonth(month) {
    const d = data();
    const rows = d.commitments.filter((c) => c.type !== 'income' && (
      (c.active && c.start_month <= month) || !!findPayment(c.id, month)))
      .sort((a, b) => a.due_day - b.due_day || cmp(a.name, b.name));
    const items = [];
    for (const c of rows) {
      const v = commitmentView(c);
      const pay = findPayment(c.id, month);
      if (c.type === 'debt' && v.settled && !pay) continue;
      v.status = pay ? 'paid' : 'unpaid';
      v.payment = pay ? { id: pay.id, amount_cents: pay.amount_cents, date: pay.date, note: pay.note } : null;
      if (pay) v.due_cents = pay.amount_cents;
      else if (c.type === 'debt') v.due_cents = Math.min(c.amount_cents, v.balance_cents);
      else v.due_cents = c.amount_cents;
      v.due_date = dueDateFor(month, c.due_day);
      items.push(v);
    }
    const sum = (arr) => arr.reduce((a, i) => a + i.due_cents, 0);
    const paid = items.filter((i) => i.status === 'paid');
    const unpaid = items.filter((i) => i.status === 'unpaid');
    return {
      items,
      summary: {
        due_total: sum(items), paid_total: sum(paid), unpaid_total: sum(unpaid),
        unpaid_count: unpaid.length, count: items.length,
      },
    };
  }

  function debtRoom(c) {
    if (c.type !== 'debt') return null;
    return Math.max((c.total_cents || 0) - (c.opening_paid_cents || 0) - paidTotal(c.id), 0);
  }

  // ------------------------------------------------------------------ budgets / totals
  function budgetItems(month) {
    const d = data();
    return d.categories.filter((c) => c.kind === 'expense').sort((a, b) => cmp(a.name, b.name)).map((c) => {
      const bu = d.budgets.find((b) => b.category_id === c.id);
      const limit = bu ? bu.amount_cents : null;
      const spent = d.transactions.reduce((a, t) => a + (t.category_id === c.id && t.kind === 'expense' && monthOf(t) === month ? t.amount_cents : 0), 0);
      return {
        category_id: c.id, name: c.name, icon: c.icon, color: c.color, limit_cents: limit, spent_cents: spent,
        pct: limit ? r1((spent / limit) * 100) : null,
      };
    });
  }

  function monthTotals(month) {
    let income = 0;
    let expense = 0;
    for (const t of data().transactions) {
      if (monthOf(t) !== month) continue;
      if (t.kind === 'income') income += t.amount_cents; else expense += t.amount_cents;
    }
    return { income, expense };
  }

  // ------------------------------------------------------------------ routes
  const ROUTES = [];
  const route = (method, pattern, fn) => ROUTES.push([method, new RegExp('^' + pattern + '$'), fn]);

  // --- profile
  route('GET', '/api/me', () => ({ user: { display_name: data().profile.display_name } }));
  route('PATCH', '/api/me', (req) => {
    data().profile.display_name = cleanText(req.body.display_name, 'name', 60, true);
    save();
    return { ok: true };
  });

  // --- categories
  route('GET', '/api/categories', () => {
    const d = data();
    const cats = d.categories.map((c) => ({ ...c, used: d.transactions.filter((t) => t.category_id === c.id).length }))
      .sort((a, b) => cmp(a.kind, b.kind) || cmp(a.name, b.name));
    return { categories: cats };
  });

  function categoryFields(b, partial = false) {
    const out = {};
    if (!partial || 'name' in b) out.name = cleanText(b.name, 'name', 40, true);
    if (!partial || 'icon' in b) out.icon = cleanText(b.icon, 'icon', 16) || '🏷️';
    if (!partial || 'color' in b) {
      const color = String(b.color || GRAY);
      if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new ApiError(400, 'Invalid color');
      out.color = color;
    }
    return out;
  }

  route('POST', '/api/categories', (req) => {
    const kind = req.body.kind;
    if (kind !== 'income' && kind !== 'expense') throw new ApiError(400, 'Invalid type');
    const f = categoryFields(req.body);
    const d = data();
    const c = { id: ++d.seq.category, kind, ...f };
    d.categories.push(c);
    save();
    return { id: c.id };
  });

  route('PATCH', '/api/categories/(\\d+)', (req, cid) => {
    const c = row(data().categories, Number(cid), 'Category');
    Object.assign(c, categoryFields(req.body, true));
    save();
    return { ok: true };
  });

  route('DELETE', '/api/categories/(\\d+)', (req, cid) => {
    const d = data();
    const c = row(d.categories, Number(cid), 'Category');
    d.categories = d.categories.filter((x) => x !== c);
    d.transactions.forEach((t) => { if (t.category_id === c.id) t.category_id = null; });
    d.commitments.forEach((m) => { if (m.category_id === c.id) m.category_id = null; });
    d.budgets = d.budgets.filter((b) => b.category_id !== c.id);
    save();
    return { ok: true };
  });

  // --- transactions
  route('GET', '/api/transactions', (req) => {
    let list = data().transactions;
    const month = req.q('month');
    if (month) { const m = parseMonth(month); list = list.filter((t) => monthOf(t) === m); }
    const kind = req.q('kind');
    if (kind === 'income' || kind === 'expense') list = list.filter((t) => t.kind === kind);
    const cat = req.q('category');
    if (cat) { const id = asInt(cat, 'category'); list = list.filter((t) => t.category_id === id); }
    const search = (req.q('q') || '').trim();
    if (search) {
      const needle = search.replace(/%/g, '').toLowerCase();
      list = list.filter((t) => {
        const c = catOf(t.category_id);
        const m = commOf(t.commitment_id);
        return [t.note, c && c.name, m && m.name].some((s) => s && s.toLowerCase().includes(needle));
      });
    }
    const items = list.slice().sort(byDateDesc).slice(0, 1000).map(txView);
    return {
      transactions: items,
      income: items.reduce((a, i) => a + (i.kind === 'income' ? i.amount_cents : 0), 0),
      expense: items.reduce((a, i) => a + (i.kind === 'expense' ? i.amount_cents : 0), 0),
    };
  });

  route('POST', '/api/transactions', (req) => {
    const b = req.body;
    const kind = b.kind;
    if (kind !== 'income' && kind !== 'expense') throw new ApiError(400, 'Invalid type');
    const date = parseDate(b.date);
    const forMonth = kind === 'income' ? parseMonth(b.for_month || date.slice(0, 7), 'for month') : null;
    const t = insertTx({
      kind, amount_cents: parseCents(b.amount), category_id: checkCategory(b.category_id, kind),
      date, note: cleanText(b.note, 'note', 200), created_by: 1, for_month: forMonth,
    });
    save();
    return { id: t.id };
  });

  route('PATCH', '/api/transactions/(\\d+)', (req, tid) => {
    const t = row(data().transactions, Number(tid), 'Transaction');
    const b = req.body;
    let kind = t.kind;
    if ('kind' in b && b.kind !== kind) {
      if (t.commitment_id) throw new ApiError(400, 'Linked transactions cannot change type');
      if (b.kind !== 'income' && b.kind !== 'expense') throw new ApiError(400, 'Invalid type');
      kind = b.kind;
    }
    const amount = 'amount' in b ? parseCents(b.amount) : t.amount_cents;
    if (t.commitment_id && 'amount' in b) {
      const c = commOf(t.commitment_id);
      if (c && c.type === 'debt') {
        const others = paidTotal(c.id) - t.amount_cents;
        const maxAllowed = (c.total_cents || 0) - (c.opening_paid_cents || 0) - others;
        if (amount > maxAllowed) throw new ApiError(400, `Amount is more than the remaining debt balance (RM ${money(maxAllowed)})`);
      }
    }
    let cat = 'category_id' in b ? checkCategory(b.category_id, kind) : t.category_id;
    if (kind !== t.kind && !('category_id' in b)) cat = null;
    const date = 'date' in b ? parseDate(b.date) : t.date;
    const note = 'note' in b ? cleanText(b.note, 'note', 200) : t.note;
    let forMonth;
    if (kind === 'expense') forMonth = t.commitment_id ? t.for_month : null;
    else if (b.for_month) forMonth = parseMonth(b.for_month, 'for month');
    else forMonth = t.for_month || date.slice(0, 7);
    Object.assign(t, { kind, amount_cents: amount, category_id: cat, date, note, for_month: forMonth });
    save();
    return { ok: true };
  });

  route('DELETE', '/api/transactions/(\\d+)', (req, tid) => {
    const d = data();
    const t = row(d.transactions, Number(tid), 'Transaction');
    d.transactions = d.transactions.filter((x) => x !== t);
    save();
    return { ok: true };
  });

  // --- commitments & debts
  route('GET', '/api/commitments', (req) => {
    const month = parseMonth(req.q('month'));
    const { items, summary } = commitmentsForMonth(month);
    const active = data().commitments.filter((c) => c.active).sort((a, b) => cmp(a.name, b.name));
    const allv = active.map((c) => (c.type === 'income' ? incomeView(c) : commitmentView(c)));
    const debts = allv.filter((v) => v.type === 'debt');
    return {
      month, items, summary, debts,
      recurring: allv.filter((v) => v.type === 'recurring'),
      income: allv.filter((v) => v.type === 'income'),
      debt_total: debts.reduce((a, x) => a + (x.total_cents || 0), 0),
      debt_balance: debts.reduce((a, x) => a + x.balance_cents, 0),
    };
  });

  function commitmentFields(b, ctype, partial = false) {
    const f = {};
    if (!partial || 'name' in b) f.name = cleanText(b.name, 'name', 60, true);
    if (!partial || 'amount' in b) f.amount_cents = parseCents(b.amount, 'monthly amount');
    if (!partial || 'due_day' in b) {
      const day = asInt(b.due_day || 1, 'due day');
      if (day < 1 || day > 31) throw new ApiError(400, 'Due day must be 1-31');
      f.due_day = day;
    }
    if (!partial || 'category_id' in b) f.category_id = checkCategory(b.category_id, ctype === 'income' ? 'income' : 'expense');
    if (!partial || 'note' in b) f.note = cleanText(b.note, 'note', 200);
    if (ctype === 'debt') {
      if (!partial || 'total' in b) f.total_cents = parseCents(b.total, 'total debt');
      if (!partial || 'opening_paid' in b) f.opening_paid_cents = parseCents(b.opening_paid || 0, 'amount already paid', true);
    }
    return f;
  }

  route('POST', '/api/commitments', (req) => {
    const b = req.body;
    const ctype = b.type;
    if (!['debt', 'recurring', 'income'].includes(ctype)) throw new ApiError(400, 'Invalid type');
    const f = commitmentFields(b, ctype);
    if (ctype === 'debt' && f.opening_paid_cents >= f.total_cents) throw new ApiError(400, 'Amount already paid must be less than total debt');
    let start = b.start_month;
    if (ctype === 'income' && !start) {
      // Don't back-post this month if pay day already passed (user likely recorded it manually).
      const cm = currentMonth();
      start = dueDateFor(cm, f.due_day) > today() ? cm : monthAdd(cm, 1);
    }
    const d = data();
    const c = {
      id: ++d.seq.commitment, type: ctype, name: f.name, amount_cents: f.amount_cents,
      total_cents: f.total_cents ?? null, opening_paid_cents: f.opening_paid_cents ?? 0, due_day: f.due_day,
      category_id: f.category_id, start_month: parseMonth(start, 'start month'), note: f.note, active: true,
      ended_at: null, created_at: nowIso(), posted_through: null,
    };
    d.commitments.push(c);
    save();
    return { id: c.id };
  });

  route('PATCH', '/api/commitments/(\\d+)', (req, cid) => {
    const c = row(data().commitments, Number(cid), 'Commitment');
    const f = commitmentFields(req.body, c.type, true);
    if ('start_month' in req.body) f.start_month = parseMonth(req.body.start_month, 'start month');
    if (c.type === 'debt') {
      const total = 'total_cents' in f ? f.total_cents : c.total_cents;
      const opening = 'opening_paid_cents' in f ? f.opening_paid_cents : c.opening_paid_cents;
      if (opening + paidTotal(c.id) > total) throw new ApiError(400, 'Total debt cannot be less than what has already been paid');
    }
    Object.assign(c, f);
    save();
    return { ok: true };
  });

  route('DELETE', '/api/commitments/(\\d+)', (req, cid) => {
    const c = row(data().commitments, Number(cid), 'Commitment');
    // Soft delete: stops appearing from now on, past payments stay in history.
    c.active = false;
    c.ended_at = nowIso();
    save();
    return { ok: true };
  });

  route('GET', '/api/commitments/(\\d+)/payments', (req, cid) => {
    const c = row(data().commitments, Number(cid), 'Commitment');
    const payments = data().transactions.filter((t) => t.commitment_id === c.id).sort(byDateDesc).map(txView);
    return { commitment: c.type === 'income' ? incomeView(c) : commitmentView(c), payments };
  });

  route('POST', '/api/commitments/(\\d+)/pay', (req, cid) => {
    const c = row(data().commitments, Number(cid), 'Commitment');
    if (!c.active) throw new ApiError(400, 'This commitment has been deleted');
    const b = req.body;
    const month = parseMonth(b.month);
    if (month < c.start_month) throw new ApiError(400, `This commitment starts on ${c.start_month}`);
    if (findPayment(c.id, month)) throw new ApiError(409, c.type === 'income' ? 'Already recorded for this month' : 'Already marked as paid for this month');
    const room = debtRoom(c);
    if (room !== null && room <= 0) throw new ApiError(400, 'This debt is already fully paid');
    const def = room !== null ? Math.min(c.amount_cents, room) : c.amount_cents;
    const amount = b.amount !== undefined && b.amount !== null && b.amount !== '' ? parseCents(b.amount) : def;
    if (room !== null && amount > room) throw new ApiError(400, `Amount is more than the remaining balance (RM ${money(room)})`);
    // Paying now for this/a future month happens today; back-filling a past month uses its due date.
    const date = b.date ? parseDate(b.date) : (month >= currentMonth() ? today() : dueDateFor(month, c.due_day));
    const t = insertTx({
      kind: c.type === 'income' ? 'income' : 'expense', amount_cents: amount, category_id: c.category_id, date,
      note: cleanText(b.note, 'note', 200) || c.name, commitment_id: c.id, period: month, created_by: 1,
      for_month: c.type === 'income' ? monthAdd(month, 1) : month,
    });
    if (c.type === 'income' && (c.posted_through || '') < month) c.posted_through = month; // early manual record
    save();
    return { id: t.id };
  });

  route('POST', '/api/commitments/(\\d+)/unpay', (req, cid) => {
    const d = data();
    const c = row(d.commitments, Number(cid), 'Commitment');
    const month = parseMonth(req.body.month);
    d.transactions = d.transactions.filter((t) => !(t.commitment_id === c.id && t.period === month));
    save();
    return { ok: true };
  });

  route('POST', '/api/commitments/(\\d+)/extra', (req, cid) => {
    const c = row(data().commitments, Number(cid), 'Commitment');
    if (c.type !== 'debt' || !c.active) throw new ApiError(400, 'Extra payment is only for active debts');
    const room = debtRoom(c);
    const amount = parseCents(req.body.amount);
    if (amount > room) throw new ApiError(400, `Amount is more than the remaining balance (RM ${money(room)})`);
    const t = insertTx({
      kind: 'expense', amount_cents: amount, category_id: c.category_id, date: parseDate(req.body.date),
      note: cleanText(req.body.note, 'note', 200) || `Extra payment - ${c.name}`, commitment_id: c.id, period: null, created_by: 1,
    });
    save();
    return { id: t.id };
  });

  // --- budgets
  route('GET', '/api/budgets', (req) => {
    const month = parseMonth(req.q('month'));
    const items = budgetItems(month);
    const budgeted = items.filter((i) => i.limit_cents);
    return {
      month, items,
      total_limit: budgeted.reduce((a, i) => a + i.limit_cents, 0),
      total_spent: budgeted.reduce((a, i) => a + i.spent_cents, 0),
    };
  });

  route('PUT', '/api/budgets', (req) => {
    const cat = checkCategory(req.body.category_id, 'expense');
    if (!cat) throw new ApiError(400, 'Category is required');
    const amount = parseCents(req.body.amount || 0, 'budget', true);
    const d = data();
    d.budgets = d.budgets.filter((b) => b.category_id !== cat);
    if (amount > 0) d.budgets.push({ category_id: cat, amount_cents: amount });
    save();
    return { ok: true };
  });

  // --- dashboard
  route('GET', '/api/dashboard', (req) => {
    const d = data();
    const month = parseMonth(req.q('month'));
    const td = today();
    const balance = d.transactions.reduce((a, t) => a + (t.date <= td ? (t.kind === 'income' ? t.amount_cents : -t.amount_cents) : 0), 0);
    const m = monthTotals(month);
    const groups = new Map();
    for (const t of d.transactions) {
      if (t.kind !== 'expense' || monthOf(t) !== month) continue;
      const c = catOf(t.category_id);
      const g = groups.get(t.category_id) || { name: c ? c.name : 'Uncategorized', icon: c ? c.icon : '🏷️', color: c ? c.color : GRAY, total: 0 };
      g.total += t.amount_cents;
      groups.set(t.category_id, g);
    }
    const categories = [...groups.values()].sort((a, b) => b.total - a.total);
    const { items, summary } = commitmentsForMonth(month);
    const prev = commitmentsForMonth(monthAdd(month, -1)).summary;
    const debts = d.commitments.filter((c) => c.active && c.type === 'debt').sort((a, b) => cmp(a.name, b.name))
      .map(commitmentView).filter((x) => !x.settled);
    const trend = [];
    for (let i = 5; i >= 0; i--) {
      const mm = monthAdd(month, -i);
      const r = monthTotals(mm);
      trend.push({ month: mm, income: r.income, expense: r.expense });
    }
    const budgets = budgetItems(month).filter((i) => i.limit_cents).sort((a, b) => (b.pct || 0) - (a.pct || 0));
    const recent = d.transactions.slice().sort(byDateDesc).slice(0, 6).map(txView);
    return {
      month, balance, income: m.income, expense: m.expense, categories, commitments: summary,
      upcoming: items.filter((i) => i.status === 'unpaid').slice(0, 5),
      prev_unpaid_count: prev.unpaid_count,
      debt_balance: debts.reduce((a, x) => a + x.balance_cents, 0), debts, trend, budgets,
      budget_limit: budgets.reduce((a, i) => a + i.limit_cents, 0),
      budget_spent: budgets.reduce((a, i) => a + i.spent_cents, 0),
      recent,
    };
  });

  // --- data for the spreadsheet / CSV export (files are built in exporter.js)
  route('GET', '/api/export-data', (req) => {
    const from = req.q('from') ? parseDate(req.q('from')) : null;
    const to = req.q('to') ? parseDate(req.q('to')) : null;
    const txs = data().transactions.filter((t) => (!from || t.date >= from) && (!to || t.date <= to))
      .sort((a, b) => cmp(a.date, b.date) || a.id - b.id).map(txView);
    const comm = data().commitments.slice().sort((a, b) => (b.active - a.active) || cmp(a.type, b.type) || cmp(a.name, b.name)).map(commitmentView);
    const cm = currentMonth();
    return { transactions: txs, commitments: comm, budget_month: cm, budget: budgetItems(cm).filter((i) => i.limit_cents) };
  });

  // ------------------------------------------------------------------ request entry point
  async function api(method, url, body) {
    const u = new URL(url, 'http://audrix.local');
    const req = {
      body: body && typeof body === 'object' ? body : {},
      q: (k, def) => (u.searchParams.has(k) && u.searchParams.get(k) !== '' ? u.searchParams.get(k) : def),
    };
    for (const [m, rx, fn] of ROUTES) {
      if (m !== method) continue;
      const mm = rx.exec(u.pathname);
      if (!mm) continue;
      data(); // loads (throws a readable error if storage is broken)
      autoPostIncome();
      const out = fn(req, ...mm.slice(1));
      return JSON.parse(JSON.stringify(out));
    }
    throw new ApiError(404, 'Not found');
  }

  // ------------------------------------------------------------------ backup: export / import
  function exportBackup() {
    const d = data();
    return {
      app: 'Audrix',
      format: FORMAT,
      version: FORMAT_VERSION,
      exported_at: new Date().toISOString(),
      currency: 'MYR',
      note: 'Amounts are integer cents (RM 12.50 = 1250). Import this file in Audrix → Backup & Restore.',
      profile: { display_name: d.profile.display_name },
      categories: d.categories,
      commitments: d.commitments,
      transactions: d.transactions,
      budgets: d.budgets,
    };
  }

  const isStr = (v) => typeof v === 'string';
  const isCents = (v, zero = false) => Number.isInteger(v) && v >= (zero ? 0 : 1) && v <= MAX_CENTS;
  const isMonth = (v) => isStr(v) && MONTH_RE.test(v);

  /** Validate a parsed backup file and return a clean dataset. Throws Error with a readable message. */
  function normalizeBackup(raw) {
    const fail = (msg) => { throw new Error(msg); };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('This is not an Audrix backup file.');
    if (raw.format !== FORMAT) fail('This is not an Audrix backup file (wrong format).');
    if (!Number.isInteger(raw.version) || raw.version < 1) fail('Backup file has no valid version.');
    if (raw.version > FORMAT_VERSION) fail('This backup was made by a newer version of Audrix. Please update the app first.');
    for (const k of ['categories', 'commitments', 'transactions', 'budgets']) {
      if (!Array.isArray(raw[k])) fail(`Backup is missing the "${k}" list.`);
    }
    const out = emptyDb();
    const name = raw.profile && isStr(raw.profile.display_name) ? raw.profile.display_name.trim().slice(0, 60) : '';
    out.profile.display_name = name || 'Me';

    const catIds = new Set();
    raw.categories.forEach((c, i) => {
      const at = `Category #${i + 1}`;
      if (!c || !Number.isInteger(c.id) || c.id < 1 || catIds.has(c.id)) fail(`${at}: invalid or duplicate id.`);
      if (c.kind !== 'income' && c.kind !== 'expense') fail(`${at}: invalid type.`);
      if (!isStr(c.name) || !c.name.trim() || c.name.length > 40) fail(`${at}: invalid name.`);
      catIds.add(c.id);
      out.categories.push({
        id: c.id, kind: c.kind, name: c.name.trim(),
        icon: isStr(c.icon) && c.icon.length <= 16 ? c.icon : '🏷️',
        color: isStr(c.color) && /^#[0-9a-fA-F]{6}$/.test(c.color) ? c.color : GRAY,
      });
    });

    const commIds = new Set();
    raw.commitments.forEach((c, i) => {
      const at = `Bill/debt #${i + 1}`;
      if (!c || !Number.isInteger(c.id) || c.id < 1 || commIds.has(c.id)) fail(`${at}: invalid or duplicate id.`);
      if (!['debt', 'recurring', 'income'].includes(c.type)) fail(`${at}: invalid type.`);
      if (!isStr(c.name) || !c.name.trim() || c.name.length > 60) fail(`${at}: invalid name.`);
      if (!isCents(c.amount_cents)) fail(`${at}: invalid amount.`);
      if (c.type === 'debt' && !isCents(c.total_cents)) fail(`${at}: invalid total debt.`);
      if (c.opening_paid_cents != null && !isCents(c.opening_paid_cents, true)) fail(`${at}: invalid "paid before" amount.`);
      if (!Number.isInteger(c.due_day) || c.due_day < 1 || c.due_day > 31) fail(`${at}: invalid due day.`);
      if (!isMonth(c.start_month)) fail(`${at}: invalid start month.`);
      if (c.posted_through != null && !isMonth(c.posted_through)) fail(`${at}: invalid posted month.`);
      commIds.add(c.id);
      out.commitments.push({
        id: c.id, type: c.type, name: c.name.trim(), amount_cents: c.amount_cents,
        total_cents: c.type === 'debt' ? c.total_cents : null, opening_paid_cents: c.opening_paid_cents || 0,
        due_day: c.due_day, category_id: catIds.has(c.category_id) ? c.category_id : null, start_month: c.start_month,
        note: isStr(c.note) ? c.note.slice(0, 200) : '', active: c.active === undefined ? true : !!c.active,
        ended_at: isStr(c.ended_at) ? c.ended_at : null, created_at: isStr(c.created_at) ? c.created_at : nowIso(),
        posted_through: c.posted_through || null,
      });
    });

    const txIds = new Set();
    const linked = new Set();
    raw.transactions.forEach((t, i) => {
      const at = `Transaction #${i + 1}`;
      if (!t || !Number.isInteger(t.id) || t.id < 1 || txIds.has(t.id)) fail(`${at}: invalid or duplicate id.`);
      if (t.kind !== 'income' && t.kind !== 'expense') fail(`${at}: invalid type.`);
      if (!isCents(t.amount_cents)) fail(`${at}: invalid amount.`);
      if (!isStr(t.date) || !validDate(t.date)) fail(`${at}: invalid date.`);
      if (t.period != null && !isMonth(t.period)) fail(`${at}: invalid period.`);
      if (t.for_month != null && !isMonth(t.for_month)) fail(`${at}: invalid "for month".`);
      txIds.add(t.id);
      const cid = commIds.has(t.commitment_id) ? t.commitment_id : null;
      const period = cid ? t.period || null : null;
      if (cid && period) {
        const k = cid + '|' + period;
        if (linked.has(k)) fail(`${at}: two payments for the same bill and month.`);
        linked.add(k);
      }
      out.transactions.push({
        id: t.id, kind: t.kind, amount_cents: t.amount_cents, category_id: catIds.has(t.category_id) ? t.category_id : null,
        date: t.date, note: isStr(t.note) ? t.note.slice(0, 200) : '', commitment_id: cid, period,
        created_by: t.created_by ? 1 : null, created_at: isStr(t.created_at) ? t.created_at : nowIso(), for_month: t.for_month || null,
      });
    });

    const budgetCats = new Set();
    raw.budgets.forEach((b, i) => {
      const at = `Budget #${i + 1}`;
      const cat = out.categories.find((c) => c.id === (b && b.category_id));
      if (!cat || cat.kind !== 'expense') fail(`${at}: unknown expense category.`);
      if (!isCents(b.amount_cents)) fail(`${at}: invalid amount.`);
      if (budgetCats.has(cat.id)) fail(`${at}: duplicate budget for a category.`);
      budgetCats.add(cat.id);
      out.budgets.push({ category_id: cat.id, amount_cents: b.amount_cents });
    });
    fixSeq(out);
    return out;
  }

  const summarize = (d) => ({
    categories: d.categories.length, commitments: d.commitments.length, transactions: d.transactions.length, budgets: d.budgets.length,
  });

  /** Check a parsed backup without changing anything. Returns what it contains. */
  function inspectBackup(raw) {
    const d = normalizeBackup(raw);
    const cur = data();
    return {
      exported_at: isStr(raw.exported_at) ? raw.exported_at : null,
      counts: summarize(d),
      current: summarize(cur),
      current_has_data: cur.transactions.length + cur.commitments.length + cur.budgets.length > 0
        || cur.categories.length !== DEFAULT_CATEGORIES.length,
    };
  }

  /** mode 'replace': swap everything. mode 'merge': add what is missing, never overwrite or duplicate. */
  function importBackup(raw, mode) {
    const inc = normalizeBackup(raw);
    if (mode === 'replace') {
      db = inc;
      save();
      return { mode, added: summarize(inc), skipped: 0 };
    }
    if (mode !== 'merge') throw new Error('Unknown import mode.');
    const d = data();
    const before = JSON.stringify(d);
    const added = { categories: 0, commitments: 0, transactions: 0, budgets: 0 };
    let skipped = 0;
    try {
      const catMap = new Map();
      for (const c of inc.categories) {
        const same = d.categories.find((x) => x.kind === c.kind && x.name.toLowerCase() === c.name.toLowerCase());
        if (same) { catMap.set(c.id, same.id); continue; }
        const nc = { ...c, id: ++d.seq.category };
        d.categories.push(nc);
        catMap.set(c.id, nc.id);
        added.categories++;
      }
      const mapCat = (id) => (id == null ? null : catMap.get(id) ?? null);
      const commMap = new Map();
      for (const c of inc.commitments) {
        const same = d.commitments.find((x) => x.type === c.type && x.name.toLowerCase() === c.name.toLowerCase()
          && x.amount_cents === c.amount_cents && x.start_month === c.start_month && x.due_day === c.due_day);
        if (same) { commMap.set(c.id, same.id); continue; }
        const nc = { ...c, id: ++d.seq.commitment, category_id: mapCat(c.category_id) };
        d.commitments.push(nc);
        commMap.set(c.id, nc.id);
        added.commitments++;
      }
      for (const t of inc.transactions) {
        const cid = t.commitment_id == null ? null : commMap.get(t.commitment_id) ?? null;
        const cat = mapCat(t.category_id);
        const dup = d.transactions.some((x) => (cid && t.period && x.commitment_id === cid && x.period === t.period)
          || (x.date === t.date && x.kind === t.kind && x.amount_cents === t.amount_cents && x.note === t.note
            && x.category_id === cat && x.commitment_id === cid && x.period === t.period));
        if (dup) { skipped++; continue; }
        d.transactions.push({ ...t, id: ++d.seq.transaction, category_id: cat, commitment_id: cid });
        added.transactions++;
      }
      for (const b of inc.budgets) {
        const cat = mapCat(b.category_id);
        if (cat == null || d.budgets.some((x) => x.category_id === cat)) { skipped++; continue; }
        d.budgets.push({ category_id: cat, amount_cents: b.amount_cents });
        added.budgets++;
      }
      save();
    } catch (e) {
      db = JSON.parse(before);
      throw e;
    }
    return { mode, added, skipped };
  }

  function eraseAll() {
    const ls = storage();
    if (ls) { ls.removeItem(KEY); ls.removeItem(LAST_BACKUP_KEY); }
    db = null;
  }

  function lastBackup() {
    const ls = storage();
    return ls ? ls.getItem(LAST_BACKUP_KEY) : null;
  }

  function markBackup() {
    const ls = storage();
    if (ls) { try { ls.setItem(LAST_BACKUP_KEY, new Date().toISOString()); } catch { /* ignore */ } }
  }

  function init() {
    data();
    // Ask the browser not to evict our data when storage runs low (best effort).
    try { if (root.navigator && root.navigator.storage && root.navigator.storage.persist) root.navigator.storage.persist(); } catch { /* ignore */ }
    if (root.addEventListener) {
      root.addEventListener('storage', (e) => {
        if (e.key === KEY || e.key === null) {
          db = null;
          if (Store.onExternalChange) Store.onExternalChange();
        }
      });
    }
  }

  const Store = {
    api, init, exportBackup, inspectBackup, importBackup, eraseAll, lastBackup, markBackup,
    onExternalChange: null,
    FORMAT, FORMAT_VERSION, ApiError,
    _test: { setToday: (d) => { clockOverride = d; }, reset: () => { db = null; }, normalizeBackup },
  };
  root.Store = Store;
})(typeof window !== 'undefined' ? window : globalThis);
