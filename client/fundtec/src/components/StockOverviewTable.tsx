import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, Layers, Package } from 'lucide-react';
import type { ProductStock } from '../types/inventory.ts';
import { formatRupees, formatShortTime } from '../utils/format.ts';

interface StockOverviewTableProps {
  products: ProductStock[];
  loading: boolean;
}

export function StockOverviewTable({ products, loading }: StockOverviewTableProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2>
            <Package size={18} /> Product Stock Overview
          </h2>
          <p className="muted">Click a row to see its oldest-first batches.</p>
        </div>
        <span className="pill">{products.length} Products</span>
      </div>

      {loading && products.length === 0 ? (
        <div className="empty-state">Loading stock...</div>
      ) : products.length === 0 ? (
        <div className="empty-state">
          No stock yet. Click <strong>Simulate 8 Events</strong> above to start.
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th></th>
                <th>Product ID</th>
                <th className="num">Current Qty</th>
                <th className="num">Total Cost</th>
                <th className="num">Avg Cost / Unit</th>
                <th className="num">Batches</th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => {
                const isExpanded = expandedId === product.product_id;
                return (
                  <Fragment key={product.product_id}>
                    <tr
                      className="clickable-row"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : product.product_id)
                      }
                    >
                      <td className="chevron-cell">
                        {isExpanded ? (
                          <ChevronDown size={16} />
                        ) : (
                          <ChevronRight size={16} />
                        )}
                      </td>
                      <td>
                        <span className="sku-badge">{product.product_id}</span>
                      </td>
                      <td className="num strong">
                        {product.current_quantity.toLocaleString('en-IN')}
                      </td>
                      <td className="num strong">
                        {formatRupees(product.total_inventory_cost)}
                      </td>
                      <td className="num">
                        {product.current_quantity > 0
                          ? formatRupees(product.average_cost_per_unit)
                          : '—'}
                      </td>
                      <td className="num">
                        <span className="batch-count">
                          <Layers size={13} /> {product.active_batches.length}
                        </span>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="batch-detail-row">
                        <td colSpan={6}>
                          <div className="batch-panel">
                            <div className="batch-panel-title">
                              FIFO Queue (oldest batch sells first)
                            </div>
                            {product.active_batches.length === 0 ? (
                              <div className="muted">All items sold.</div>
                            ) : (
                              <div className="batch-grid">
                                {product.active_batches.map((batch, idx) => (
                                  <div key={batch.id} className="batch-chip">
                                    <div className="batch-chip-top">
                                      <span className="batch-order">
                                        #{idx + 1} (Batch {batch.id})
                                      </span>
                                      <span className="muted">
                                        {formatShortTime(batch.purchased_at)}
                                      </span>
                                    </div>
                                    <div className="batch-chip-metrics">
                                      <span>
                                        <strong>{batch.remaining_quantity}</strong> /{' '}
                                        {batch.initial_quantity} left
                                      </span>
                                      <span>@ {formatRupees(batch.unit_price)}</span>
                                      <strong>
                                        {formatRupees(
                                          batch.remaining_quantity * batch.unit_price
                                        )}
                                      </strong>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
