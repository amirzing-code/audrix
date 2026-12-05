# Audrix

Tracker duit, perbelanjaan, bil bulanan dan hutang. Website statik (HTML/CSS/JS sahaja), tiada server dan tiada akaun.

**Live:** https://audrix.nexamir.com

## Cara data disimpan

Semua data disimpan dalam **LocalStorage browser** pengguna (key `audrix_data_v1`). Tiada apa yang dihantar ke server atau GitHub.

- Tambah, edit dan padam transaksi, bil, hutang, pendapatan berulang, kategori dan bajet berfungsi seperti biasa.
- Data hanya ada pada browser dan device tu. Phone dan laptop ada data berasingan.
- Kalau user clear browsing data, tukar browser atau tukar phone, data hilang. Sebab tu ada **Backup & Restore**.
- Safari (iPhone/Mac) boleh padam data laman web yang tak dibuka 7 hari. Install sebagai app ("Add to Home Screen") atau backup selalu.
- Had LocalStorage kira-kira 5 MB, cukup untuk berpuluh ribu transaksi.

## Backup & Restore (More → Backup & Restore)

| Fungsi | Format | Boleh import semula? |
|---|---|---|
| Download backup | `.json` | Ya |
| Import backup | `.json` | Replace (ganti semua) atau Merge (tambah yang tiada, langkau duplikasi) |
| Export spreadsheet | `.xlsx` dan `.csv` (boleh tapis tarikh) | Tidak, untuk baca atau cetak sahaja |
| Erase all data | n/a | n/a |

Fail backup disahkan dulu sebelum apa-apa diubah. Fail yang rosak atau bukan dari Audrix ditolak dan data sedia ada kekal. Format:

```json
{
  "app": "Audrix", "format": "audrix-backup", "version": 1,
  "exported_at": "2026-12-05T10:00:00.000Z",
  "profile": { "display_name": "Amir" },
  "categories":   [{ "id": 1, "kind": "expense", "name": "Food & Drinks", "icon": "🍔", "color": "#2a78d6" }],
  "commitments":  [{ "id": 4, "type": "debt", "name": "...", "amount_cents": 100000, "total_cents": 26000000, "opening_paid_cents": 300000, "due_day": 5, "start_month": "2026-11", "active": true, "...": "..." }],
  "transactions": [{ "id": 1, "kind": "income", "amount_cents": 500000, "category_id": 11, "date": "2026-10-30", "for_month": "2026-11", "...": "..." }],
  "budgets":      [{ "category_id": 1, "amount_cents": 50000 }]
}
```

Jumlah wang disimpan dalam **sen** (RM 12.50 = `1250`).

## Pindah data dari versi lama (Money Tracker + SQLite)

```
python tools/db_to_backup.py path/ke/tracker.db audrix-data-saya.json
```

Buka Audrix, pergi ke More → Backup & Restore → Import backup, lepas tu pilih fail tu. Jangan commit fail ni ke GitHub (dah ada dalam `.gitignore`).

## Deploy ke GitHub Pages dengan domain sendiri

1. Push semua fail ke branch `main` (fail di root repo: `index.html`, `app.js`, dll.).
2. Repo → **Settings → Pages** → Source: *Deploy from a branch*, branch `main`, folder `/ (root)`.
3. Di DNS domain `nexamir.com`, tambah rekod:
   - Type `CNAME`, Name `audrix`, Value `amirzing-code.github.io`
4. Di Settings → Pages, isi Custom domain `audrix.nexamir.com` (fail `CNAME` dalam repo dah ada), tunggu check DNS lulus, kemudian tick **Enforce HTTPS**.

HTTPS diperlukan untuk install sebagai app (PWA) dan mod offline.

## Jalankan di komputer sendiri

```
python -m http.server 8000
```

Buka http://localhost:8000 (service worker dan PWA hanya jalan di `localhost` atau HTTPS, bukan bila buka `index.html` terus).

## Struktur fail

```
index.html            halaman tunggal
app.js                UI (semua skrin)
store.js              lapisan data: LocalStorage + logik hutang/bil/gaji/bajet + import/export JSON
exporter.js           jana fail .xlsx, .csv dan muat turun backup
app.css               gaya (tema glass)
sw.js, manifest.*     PWA dan mod offline
icons/, fonts/        aset
tools/db_to_backup.py tukar tracker.db lama kepada backup JSON
tools/make_icons.py   jana semula ikon PNG
CNAME                 domain GitHub Pages
```

## Peraturan pengiraan (sama seperti versi server)

- Baki hutang tak disimpan, ia sentiasa dikira: jumlah hutang − dibayar sebelum ini − semua bayaran. Edit atau padam bayaran, baki ikut berubah.
- Bil berulang muncul setiap bulan sampai dipadam; sejarah bayaran kekal.
- Gaji (pendapatan berulang) direkod automatik pada hari gaji (bila app dibuka) dan dikira sebagai duit untuk **bulan depan**.
