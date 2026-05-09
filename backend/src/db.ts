import Database from 'better-sqlite3';
import path from 'path';
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export const LineItemSchema = z.object({
  name: z.string(),
  amount: z.number(),
});

export const ReceiptSchema = z.object({
  id: z.number().int(),
  image_path: z.string(),
  merchant: z.string().nullable(),
  date: z.string().nullable(),
  line_items: z.array(LineItemSchema),
  total: z.number().nullable(),
  raw_llm_output: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export const InsertReceiptSchema = z.object({
  image_path: z.string(),
  merchant: z.string().nullable().optional(),
  date: z.string().nullable().optional(),
  line_items: z.array(LineItemSchema).optional(),
  total: z.number().nullable().optional(),
  raw_llm_output: z.string().nullable().optional(),
});

export const UpdateReceiptSchema = InsertReceiptSchema.partial();

export type LineItem = z.infer<typeof LineItemSchema>;
export type Receipt = z.infer<typeof ReceiptSchema>;
export type InsertReceipt = z.infer<typeof InsertReceiptSchema>;
export type UpdateReceipt = z.infer<typeof UpdateReceiptSchema>;

// ---------------------------------------------------------------------------
// Database setup
// ---------------------------------------------------------------------------

const DB_PATH = process.env.DB_PATH ?? path.join(__dirname, '..', 'receipts.db');

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS receipts (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    image_path      TEXT    NOT NULL,
    merchant        TEXT,
    date            TEXT,
    line_items      TEXT    NOT NULL DEFAULT '[]',
    total           REAL,
    raw_llm_output  TEXT,
    created_at      DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at      DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TRIGGER IF NOT EXISTS receipts_set_updated_at
  AFTER UPDATE ON receipts
  BEGIN
    UPDATE receipts SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
  END;
`);

// ---------------------------------------------------------------------------
// Internal row type (line_items is raw JSON in SQLite)
// ---------------------------------------------------------------------------

interface ReceiptRow {
  id: number;
  image_path: string;
  merchant: string | null;
  date: string | null;
  line_items: string;
  total: number | null;
  raw_llm_output: string | null;
  created_at: string;
  updated_at: string;
}

function parseRow(row: ReceiptRow): Receipt {
  return ReceiptSchema.parse({
    ...row,
    line_items: JSON.parse(row.line_items),
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function insertReceipt(data: InsertReceipt): Receipt {
  const info = db
    .prepare(
      `INSERT INTO receipts (image_path, merchant, date, line_items, total, raw_llm_output)
       VALUES (@image_path, @merchant, @date, @line_items, @total, @raw_llm_output)`,
    )
    .run({
      image_path: data.image_path,
      merchant: data.merchant ?? null,
      date: data.date ?? null,
      line_items: JSON.stringify(data.line_items ?? []),
      total: data.total ?? null,
      raw_llm_output: data.raw_llm_output ?? null,
    });

  return getReceipt(info.lastInsertRowid as number) as Receipt;
}

export function getReceipt(id: number): Receipt | null {
  const row = db
    .prepare('SELECT * FROM receipts WHERE id = ?')
    .get(id) as ReceiptRow | undefined;
  return row ? parseRow(row) : null;
}

export function updateReceipt(id: number, data: UpdateReceipt): Receipt | null {
  const entries = Object.entries(data).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return getReceipt(id);

  const setClauses: string[] = [];
  const params: Record<string, unknown> = { id };

  for (const [key, value] of entries) {
    setClauses.push(`${key} = @${key}`);
    params[key] = key === 'line_items' ? JSON.stringify(value) : value;
  }

  db.prepare(`UPDATE receipts SET ${setClauses.join(', ')} WHERE id = @id`).run(params);
  return getReceipt(id);
}

export function listReceipts(): Receipt[] {
  const rows = db
    .prepare('SELECT * FROM receipts ORDER BY created_at DESC')
    .all() as ReceiptRow[];
  return rows.map(parseRow);
}
