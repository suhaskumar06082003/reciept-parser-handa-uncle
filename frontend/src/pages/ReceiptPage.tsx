import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';
import styles from './ReceiptPage.module.css';

// ─── Types ────────────────────────────────────────────────────────────────────

interface LineItem { name: string; amount: number }

interface Receipt {
  id: number;
  image_path: string;
  merchant: string | null;
  date: string | null;
  line_items: LineItem[];
  total: number | null;
  raw_llm_output: string | null;
  created_at: string;
  updated_at: string;
}

interface ReceiptSummary {
  id: number;
  merchant: string | null;
  date: string | null;
  total: number | null;
  created_at: string;
}

interface FormRow { _key: string; name: string; amount: string }

interface FormState {
  merchant: string;
  date: string;
  total: string;
  line_items: FormRow[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function uid(): string { return Math.random().toString(36).slice(2, 10); }

function toForm(r: Receipt): FormState {
  return {
    merchant: r.merchant ?? '',
    date: r.date ?? '',
    total: r.total != null ? String(r.total) : '',
    line_items: r.line_items.map(li => ({
      _key: uid(),
      name: li.name,
      amount: String(li.amount),
    })),
  };
}

function parseMeta(raw: string | null): { confidence?: string; notes?: string } {
  if (!raw) return {};
  try { return JSON.parse(raw) as { confidence?: string; notes?: string }; }
  catch { return {}; }
}

function imgSrc(imagePath: string): string {
  return `/uploads/${imagePath.split(/[/\\]/).pop() ?? ''}`;
}

function fmtCurrency(n: number | null): string {
  return n != null ? `$${n.toFixed(2)}` : '—';
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ReceiptPage() {
  const { id } = useParams<{ id: string }>();
  const numId = Number(id);

  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [imgBroken, setImgBroken] = useState(false);

  const [form, setForm] = useState<FormState | null>(null);
  const [snapshot, setSnapshot] = useState<FormState | null>(null);

  type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const [recent, setRecent] = useState<ReceiptSummary[]>([]);

  // Fetch receipt
  useEffect(() => {
    if (!Number.isFinite(numId) || numId <= 0) {
      setLoadErr('Invalid receipt ID.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadErr(null);
    setImgBroken(false);
    axios.get<Receipt>(`/api/receipts/${numId}`)
      .then(({ data }) => {
        setReceipt(data);
        const fs = toForm(data);
        setForm(fs);
        setSnapshot(fs);
      })
      .catch(err => setLoadErr(
        axios.isAxiosError(err) && err.response?.status === 404
          ? 'Receipt not found.'
          : 'Failed to load receipt.',
      ))
      .finally(() => setLoading(false));
  }, [numId]);

  // Fetch recent list (non-critical)
  useEffect(() => {
    if (!Number.isFinite(numId) || numId <= 0) return;
    axios.get<ReceiptSummary[]>('/api/receipts')
      .then(({ data }) => setRecent(data.filter(r => r.id !== numId).slice(0, 5)))
      .catch(() => { /* non-critical */ });
  }, [numId]);

  async function handleSave() {
    if (!form || !receipt || saveStatus === 'saving') return;
    setSaveStatus('saving');
    setSaveErr(null);
    try {
      await axios.patch(`/api/receipts/${receipt.id}`, {
        merchant: form.merchant || null,
        date: form.date || null,
        total: form.total !== '' ? parseFloat(form.total) : null,
        line_items: form.line_items.map(({ name, amount }) => ({
          name,
          amount: parseFloat(amount) || 0,
        })),
      });
      setSnapshot(form);
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus(s => s === 'saved' ? 'idle' : s), 2500);
    } catch (err) {
      const msg = axios.isAxiosError(err) && err.response
        ? ((err.response.data as { error?: string })?.error ?? `Error ${err.response.status}`)
        : 'Save failed — check your connection';
      setSaveErr(msg);
      setSaveStatus('error');
    }
  }

  // Form updaters
  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(f => f ? { ...f, [key]: value } : f);
  }
  function updateRow(k: string, field: 'name' | 'amount', value: string) {
    setForm(f => f ? {
      ...f,
      line_items: f.line_items.map(r => r._key === k ? { ...r, [field]: value } : r),
    } : f);
  }
  function removeRow(k: string) {
    setForm(f => f ? { ...f, line_items: f.line_items.filter(r => r._key !== k) } : f);
  }
  function addRow() {
    setForm(f => f
      ? { ...f, line_items: [...f.line_items, { _key: uid(), name: '', amount: '' }] }
      : f);
  }

  // ── Loading / error guards ───────────────────────────────────────────────────

  if (loading) {
    return (
      <div className={styles.screen}>
        <span className={styles.bigSpinner} aria-label="Loading" />
        <p className={styles.screenMsg}>Loading receipt…</p>
      </div>
    );
  }

  if (loadErr || !receipt || !form) {
    return (
      <div className={styles.screen}>
        <p className={styles.screenErr}>{loadErr ?? 'Something went wrong.'}</p>
        <Link to="/" className={styles.link}>← Parse another</Link>
      </div>
    );
  }

  const { confidence, notes } = parseMeta(receipt.raw_llm_output);
  const showBanner = confidence === 'medium' || confidence === 'low';
  const isDirty = JSON.stringify(form) !== JSON.stringify(snapshot);

  return (
    <div className={styles.page}>

      {/* ── Nav ─────────────────────────────────────────────────────────── */}
      <nav className={styles.nav}>
        <Link to="/" className={styles.link}>← Parse another</Link>
        <Link to="/receipts" className={styles.link}>All receipts</Link>
      </nav>

      {/* ── Confidence banner ───────────────────────────────────────────── */}
      {showBanner && (
        <div className={styles.banner} role="alert">
          ⚠&nbsp; {confidence === 'low' ? 'Low' : 'Medium'} confidence extraction
          &mdash; please review carefully
        </div>
      )}

      {/* ── LLM notes ───────────────────────────────────────────────────── */}
      {notes && (
        <div className={styles.notesHint}>
          <span className={styles.notesIcon}>ℹ</span>
          {notes}
        </div>
      )}

      {/* ── Two-column layout ───────────────────────────────────────────── */}
      <div className={styles.main}>

        {/* Image */}
        <aside className={styles.imagePane}>
          {!imgBroken ? (
            <img
              src={imgSrc(receipt.image_path)}
              alt="Receipt"
              className={styles.receiptImg}
              onError={() => setImgBroken(true)}
            />
          ) : (
            <div className={styles.imgFallback}>
              <span>Image unavailable</span>
            </div>
          )}
        </aside>

        {/* Form */}
        <section className={styles.formPane}>
          <p className={styles.receiptMeta}>
            Receipt #{receipt.id}
            &nbsp;&middot;&nbsp;
            <span className={styles.metaDate}>
              Added {new Date(receipt.created_at).toLocaleDateString()}
            </span>
          </p>

          {/* Merchant */}
          <div className={styles.field}>
            <label htmlFor="merchant" className={styles.label}>Merchant</label>
            <input
              id="merchant"
              className={styles.input}
              type="text"
              value={form.merchant}
              onChange={e => setField('merchant', e.target.value)}
              placeholder="e.g. Whole Foods Market"
            />
          </div>

          {/* Date + Total */}
          <div className={styles.fieldRow}>
            <div className={styles.field}>
              <label htmlFor="date" className={styles.label}>Date</label>
              <input
                id="date"
                className={styles.input}
                type="date"
                value={form.date}
                onChange={e => setField('date', e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label htmlFor="total" className={styles.label}>Total</label>
              <input
                id="total"
                className={`${styles.input} ${styles.mono}`}
                type="number"
                step="0.01"
                min="0"
                value={form.total}
                onChange={e => setField('total', e.target.value)}
                placeholder="0.00"
              />
            </div>
          </div>

          {/* Line items */}
          <div className={styles.lineItems}>
            <h3 className={styles.sectionLabel}>Line Items</h3>

            {form.line_items.length > 0 && (
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.colName}>Item</th>
                    <th className={styles.colAmt}>Amount</th>
                    <th className={styles.colDel} aria-hidden="true" />
                  </tr>
                </thead>
                <tbody>
                  {form.line_items.map(row => (
                    <tr key={row._key}>
                      <td>
                        <input
                          className={`${styles.input} ${styles.inputFull}`}
                          type="text"
                          value={row.name}
                          onChange={e => updateRow(row._key, 'name', e.target.value)}
                          placeholder="Item name"
                          aria-label="Item name"
                        />
                      </td>
                      <td>
                        <input
                          className={`${styles.input} ${styles.mono}`}
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.amount}
                          onChange={e => updateRow(row._key, 'amount', e.target.value)}
                          placeholder="0.00"
                          aria-label="Item amount"
                        />
                      </td>
                      <td>
                        <button
                          className={styles.deleteBtn}
                          onClick={() => removeRow(row._key)}
                          type="button"
                          aria-label={`Remove ${row.name || 'item'}`}
                          title="Remove"
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {form.line_items.length === 0 && (
              <p className={styles.emptyMsg}>No line items.</p>
            )}

            <button className={styles.addBtn} onClick={addRow} type="button">
              + Add item
            </button>
          </div>

          {/* Save bar */}
          <div className={styles.saveBar}>
            <button
              className={styles.saveBtn}
              onClick={handleSave}
              disabled={!isDirty || saveStatus === 'saving'}
              type="button"
            >
              {saveStatus === 'saving'
                ? <><span className={styles.spinner} aria-hidden="true" />Saving…</>
                : 'Save'}
            </button>

            {saveStatus === 'saved' && (
              <span className={styles.savedOk} role="status">Saved ✓</span>
            )}
            {saveStatus === 'error' && saveErr && (
              <span className={styles.saveErrMsg} role="alert">{saveErr}</span>
            )}
          </div>
        </section>
      </div>

      {/* ── Recent receipts ─────────────────────────────────────────────── */}
      {recent.length > 0 && (
        <section className={styles.recent}>
          <h3 className={styles.recentHeading}>Other receipts</h3>
          <div className={styles.recentGrid}>
            {recent.map(r => (
              <Link key={r.id} to={`/receipts/${r.id}`} className={styles.recentCard}>
                <span className={styles.recentMerchant}>{r.merchant ?? 'Unknown'}</span>
                <span className={styles.recentDate}>{r.date ?? '—'}</span>
                <span className={styles.recentTotal}>{fmtCurrency(r.total)}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
