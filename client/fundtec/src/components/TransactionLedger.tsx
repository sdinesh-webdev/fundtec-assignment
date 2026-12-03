import { ArrowDownLeft, ArrowUpRight, History } from 'lucide-react';
import type { FailedEvent, LedgerTransaction } from '../types/inventory.ts';
import { formatRupees, formatShortTime } from '../utils/format.ts';

interface TransactionLedgerProps {
  transactions: LedgerTransaction[];
  failedEvents: FailedEvent[];
  productFilter: string;
  typeFilter: string;
  availableProducts: string[];
  onProductFilterChange: (value: string) => void;
  onTypeFilterChange: (value: string) => void;
}

export function TransactionLedger({
  transactions,
  failedEvents,
  productFilter,
  typeFilter,
  availableProducts,
  onProductFilterChange,
  onTypeFilterChange,
}: TransactionLedgerProps) {
  return (
    <section className="card">
      <div className="card-header wrap">
        <div>
          <h2>
            <History size={18} /> Transaction Ledger
          </h2>
          <p className="muted">All buys and FIFO-costed sales, newest first.</p>
        </div>

        <div className="filter-group">
          <select
            aria-label="Filter by product"
            value={productFilter}
            onChange={(e) => onProductFilterChange(e.target.value)}
          >
            <option value="">All Products</option>
            {availableProducts.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by event type"
            value={typeFilter}
            onChange={(e) => onTypeFilterChange(e.target.value)}
          >
            <option value="">All Events</option>
            <option value="purchase">Purchases</option>
            <option value="sale">Sales</option>
          </select>
        </div>
      </div>

      {transactions.length === 0 ? (
        <div className="empty-state">No transactions yet.</div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Type</th>
                <th>Product ID</th>
                <th className="num">Qty</th>
                <th className="num">Unit Cost</th>
                <th className="num">Total Cost (FIFO)</th>
                <th>Batches Used</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.ledger_id}>
                  <td className="mono-cell">{formatShortTime(tx.event_timestamp)}</td>
                  <td>
                    {tx.event_type === 'purchase' ? (
                      <span className="event-pill event-purchase">
                        <ArrowDownLeft size={13} /> Purchase
                      </span>
                    ) : (
                      <span className="event-pill event-sale">
                        <ArrowUpRight size={13} /> Sale
                      </span>
                    )}
                  </td>
                  <td>
                    <span className="sku-badge">{tx.product_id}</span>
                  </td>
                  <td className="num strong">
                    {tx.quantity.toLocaleString('en-IN')}
                  </td>
                  <td className="num">{formatRupees(tx.unit_price)}</td>
                  <td className="num strong">{formatRupees(tx.total_cost)}</td>
                  <td>
                    {tx.event_type === 'purchase' ? (
                      <span className="muted">
                        New batch #{tx.record_id} @ {formatRupees(tx.unit_price)}
                      </span>
                    ) : tx.allocations.length > 0 ? (
                      <div className="alloc-list">
                        {tx.allocations.map((alloc, i) => (
                          <span key={`${tx.ledger_id}-${i}`} className="alloc-chip">
                            {alloc.quantity_taken} @ {formatRupees(alloc.unit_price)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="muted">FIFO settled</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {failedEvents.length > 0 && (
        <div className="failed-events-box">
          <div className="failed-events-title">
            Skipped Events ({failedEvents.length})
          </div>
          <ul>
            {failedEvents.slice(0, 5).map((fe) => (
              <li key={fe.id}>
                <code>{fe.product_id || 'UNKNOWN'}</code> ({fe.event_type || 'event'}):{' '}
                {fe.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
