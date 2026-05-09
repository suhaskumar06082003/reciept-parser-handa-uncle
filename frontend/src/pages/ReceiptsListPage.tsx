import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import styles from './ReceiptsListPage.module.css';

interface ReceiptSummary {
  id: number;
  merchant: string | null;
  date: string | null;
  total: number | null;
  created_at: string;
}

export default function ReceiptsListPage() {
  const [receipts, setReceipts] = useState<ReceiptSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    axios.get<ReceiptSummary[]>('/api/receipts')
      .then(({ data }) => setReceipts(data))
      .catch(() => setError('Failed to load receipts.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className={styles.page}>
      <div className={styles.content}>
        <div className={styles.titleRow}>
          <h1 className={styles.heading}>Receipts</h1>
          <Link to="/" className={styles.uploadBtn}>
            + Upload new receipt
          </Link>
        </div>

        {loading && (
          <div className={styles.feedback}>
            <span className={styles.spinner} aria-hidden="true" />
            Loading…
          </div>
        )}

        {error && (
          <p className={styles.errorMsg} role="alert">{error}</p>
        )}

        {!loading && !error && receipts.length === 0 && (
          <div className={styles.empty}>
            <div className={styles.emptyIcon} aria-hidden="true">🧾</div>
            <p className={styles.emptyTitle}>No receipts yet</p>
            <p className={styles.emptySubtitle}>
              Upload your first receipt and the AI will extract the details.
            </p>
            <Link to="/" className={styles.uploadBtn}>
              + Upload new receipt
            </Link>
          </div>
        )}

        {receipts.length > 0 && (
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.thId}>#</th>
                <th>Merchant</th>
                <th>Date</th>
                <th className={styles.right}>Total</th>
                <th>Added</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map(r => (
                <tr key={r.id} className={styles.row}>
                  <td className={styles.idCell}>
                    <Link to={`/receipts/${r.id}`} className={styles.idLink}>
                      #{r.id}
                    </Link>
                  </td>
                  <td className={styles.merchantCell}>
                    <Link to={`/receipts/${r.id}`} className={styles.rowLink}>
                      {r.merchant ?? <span className={styles.unknown}>Unknown</span>}
                    </Link>
                  </td>
                  <td className={styles.dim}>{r.date ?? '—'}</td>
                  <td className={`${styles.right} ${styles.mono}`}>
                    {r.total != null ? `$${r.total.toFixed(2)}` : '—'}
                  </td>
                  <td className={styles.dim}>
                    {new Date(r.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
