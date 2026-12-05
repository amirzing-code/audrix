'use strict';
/* Audrix file exports: Excel (.xlsx), CSV and JSON backup, all built in the browser. */
(function (root) {
  const enc = new TextEncoder();

  // ------------------------------------------------------------------ minimal ZIP (stored, no compression)
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = (bytes) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  function zip(files) {
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const chunks = [];
    const central = [];
    let offset = 0;
    const u16 = (v) => new Uint8Array([v & 255, (v >> 8) & 255]);
    const u32 = (v) => new Uint8Array([v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255]);
    const push = (arr, ...parts) => parts.forEach((p) => arr.push(p));
    for (const [name, text] of files) {
      const nameB = enc.encode(name);
      const body = enc.encode(text);
      const crc = crc32(body);
      const local = [];
      push(local, u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(body.length), u32(body.length), u16(nameB.length), u16(0), nameB);
      const localLen = local.reduce((a, p) => a + p.length, 0);
      chunks.push(...local, body);
      push(central, u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(dosTime), u16(dosDate), u32(crc), u32(body.length), u32(body.length),
        u16(nameB.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameB);
      offset += localLen + body.length;
    }
    const centralLen = central.reduce((a, p) => a + p.length, 0);
    const end = [];
    push(end, u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(centralLen), u32(offset), u16(0));
    return new Blob([...chunks, ...central, ...end], { type: 'application/zip' });
  }

  // ------------------------------------------------------------------ XLSX
  const xmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const xmlClean = (s) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
  const colName = (n) => {
    let s = '';
    n += 1;
    while (n) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
    return s;
  };

  /** sheets: [{ name, header: [], rows: [[]], money: Set of column indexes }] */
  function buildXlsx(sheets) {
    const files = [];
    const ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '<Default Extension="xml" ContentType="application/xml"/>',
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
    const wbSheets = [];
    const wbRels = [];
    sheets.forEach((sh, idx) => {
      const i = idx + 1;
      ct.push(`<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
      wbSheets.push(`<sheet name="${xmlEsc(sh.name.slice(0, 31))}" sheetId="${i}" r:id="rId${i}"/>`);
      wbRels.push(`<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`);
      const out = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
        '<cols>'];
      sh.header.forEach((_, ci) => out.push(`<col min="${ci + 1}" max="${ci + 1}" width="${sh.money.has(ci) ? 16 : 22}" customWidth="1"/>`));
      out.push('</cols><sheetData>');
      [sh.header, ...sh.rows].forEach((rowVals, ri0) => {
        const ri = ri0 + 1;
        out.push(`<row r="${ri}">`);
        rowVals.forEach((val, ci) => {
          const ref = colName(ci) + ri;
          if (ri === 1) out.push(`<c r="${ref}" t="inlineStr" s="1"><is><t>${xmlEsc(val)}</t></is></c>`);
          else if (typeof val === 'number') out.push(`<c r="${ref}"${sh.money.has(ci) ? ' s="2"' : ''}><v>${val}</v></c>`);
          else if (val === null || val === undefined || val === '') { /* empty cell */ }
          else out.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(xmlClean(val))}</t></is></c>`);
        });
        out.push('</row>');
      });
      out.push('</sheetData></worksheet>');
      files.push([`xl/worksheets/sheet${i}.xml`, out.join('')]);
    });
    ct.push('</Types>');
    wbRels.push(`<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`);
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    files.unshift(
      ['[Content_Types].xml', ct.join('')],
      ['_rels/.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', head + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + wbSheets.join('') + '</sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + wbRels.join('') + '</Relationships>'],
      ['xl/styles.xml', head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + '<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>'
        + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
        + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
        + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
        + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
        + '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'],
    );
    const blob = zip(files);
    return new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  // ------------------------------------------------------------------ table data shared by xlsx + csv
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const TX_HEADER = ['Date', 'Type', 'Category', 'Description', 'Amount (RM)', 'Linked Commitment', 'For Month', 'Added By'];
  const txRows = (txs) => txs.map((t) => [t.date, cap(t.kind), t.category_name || 'Uncategorized', t.note, t.amount_cents / 100,
    t.commitment_name || '', t.for_month || t.period || '', t.created_by_name || (t.commitment_id ? 'Auto' : '')]);

  function buildCsv(txs) {
    const q = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@]/.test(s)) s = "'" + s; // guard against spreadsheet formula injection
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [TX_HEADER.map(q).join(',')];
    for (const r of txRows(txs)) { const c = [...r]; c[4] = c[4].toFixed(2); lines.push(c.map(q).join(',')); }
    return new Blob(['﻿' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  }

  function buildWorkbook(d) {
    const comm = d.commitments;
    const status = (c) => (c.active ? 'Active' : 'Deleted');
    const debtRows = comm.filter((c) => c.type === 'debt').map((c) => [c.name, (c.total_cents || 0) / 100, (c.opening_paid_cents || 0) / 100,
      c.paid_cents / 100, c.balance_cents / 100, c.amount_cents / 100, c.due_day, c.start_month, c.est_end_month || '',
      c.settled ? 'Settled' : status(c)]);
    const simple = (type) => comm.filter((c) => c.type === type).map((c) => [c.name, c.amount_cents / 100, c.due_day,
      (c.category || {}).name || '', c.start_month, c.paid_cents / 100, status(c)]);
    const budRows = d.budget.map((i) => [i.name, i.limit_cents / 100, i.spent_cents / 100, (i.limit_cents - i.spent_cents) / 100]);
    return buildXlsx([
      { name: 'Transactions', header: TX_HEADER, rows: txRows(d.transactions), money: new Set([4]) },
      { name: 'Debts', header: ['Debt', 'Total (RM)', 'Paid Before App (RM)', 'Paid In App (RM)', 'Balance (RM)', 'Monthly (RM)', 'Due Day', 'Start Month', 'Est. Finish', 'Status'], rows: debtRows, money: new Set([1, 2, 3, 4, 5]) },
      { name: 'Recurring', header: ['Commitment', 'Monthly (RM)', 'Due Day', 'Category', 'Start Month', 'Total Paid (RM)', 'Status'], rows: simple('recurring'), money: new Set([1, 5]) },
      { name: 'Recurring Income', header: ['Income', 'Monthly (RM)', 'Pay Day', 'Category', 'Start Month', 'Total Received (RM)', 'Status'], rows: simple('income'), money: new Set([1, 5]) },
      { name: 'Budget ' + d.budget_month, header: ['Category', 'Budget (RM)', 'Spent (RM)', 'Remaining (RM)'], rows: budRows, money: new Set([1, 2, 3]) },
    ]);
  }

  // ------------------------------------------------------------------ download
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const stamp = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  root.Exporter = {
    async spreadsheet(format, from, to) {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const d = await Store.api('GET', '/api/export-data?' + qs);
      if (format === 'csv') download(buildCsv(d.transactions), `audrix-transactions-${stamp()}.csv`);
      else download(buildWorkbook(d), `audrix-${stamp()}.xlsx`);
    },
    backup() {
      const json = JSON.stringify(Store.exportBackup(), null, 2);
      download(new Blob([json], { type: 'application/json' }), `audrix-backup-${stamp()}.json`);
      Store.markBackup();
    },
    _test: { buildWorkbook, buildCsv, zip, crc32 },
  };
})(typeof window !== 'undefined' ? window : globalThis);
