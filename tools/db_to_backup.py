#!/usr/bin/env python3
"""Convert a Money Tracker SQLite database (tracker.db) into an Audrix backup (.json).

    python tools/db_to_backup.py path/to/tracker.db out.json [--user USERNAME]

Open Audrix -> Backup & Restore -> Import backup, and pick out.json.
Only one user's data goes into a backup (the first admin unless --user is given).
Never commit the output file: it contains your real financial data.
"""
import argparse
import datetime as dt
import json
import sqlite3
import sys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("db")
    ap.add_argument("out")
    ap.add_argument("--user", help="username to export (default: first admin)")
    a = ap.parse_args()

    conn = sqlite3.connect("file:%s?mode=ro" % a.db.replace("\\", "/"), uri=True)
    conn.row_factory = sqlite3.Row
    users = conn.execute("SELECT * FROM users ORDER BY id").fetchall()
    if not users:
        sys.exit("No users in this database.")
    if a.user:
        u = next((x for x in users if x["username"].lower() == a.user.lower()), None)
        if not u:
            sys.exit("User not found. Users: " + ", ".join(x["username"] for x in users))
    else:
        u = next((x for x in users if x["role"] == "admin"), users[0])
    uid = u["id"]

    def rows(sql, *args):
        return [dict(r) for r in conn.execute(sql, args)]

    cats = rows("SELECT id, kind, name, icon, color FROM categories WHERE owner_id = ? ORDER BY id", uid)
    comm = rows("""SELECT id, type, name, amount_cents, total_cents, opening_paid_cents, due_day, category_id,
                          start_month, note, active, ended_at, created_at, posted_through
                   FROM commitments WHERE owner_id = ? ORDER BY id""", uid)
    for c in comm:
        c["active"] = bool(c["active"])
    txs = rows("""SELECT id, kind, amount_cents, category_id, date, note, commitment_id, period,
                         created_by, created_at, for_month
                  FROM transactions WHERE owner_id = ? ORDER BY id""", uid)
    for t in txs:
        t["created_by"] = 1 if t["created_by"] else None
    buds = rows("SELECT category_id, amount_cents FROM budgets WHERE owner_id = ? ORDER BY id", uid)

    out = {
        "app": "Audrix",
        "format": "audrix-backup",
        "version": 1,
        "exported_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
        "currency": "MYR",
        "note": "Amounts are integer cents (RM 12.50 = 1250). Import this file in Audrix -> Backup & Restore.",
        "profile": {"display_name": u["display_name"]},
        "categories": cats,
        "commitments": comm,
        "transactions": txs,
        "budgets": buds,
    }
    with open(a.out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
    print("User %s: %d categories, %d bills/debts/income, %d transactions, %d budgets -> %s"
          % (u["username"], len(cats), len(comm), len(txs), len(buds), a.out))


if __name__ == "__main__":
    main()
