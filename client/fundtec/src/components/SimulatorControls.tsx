import { useState } from 'react';
import { Play, PlusCircle, Square, Zap } from 'lucide-react';
import type { NewInventoryEventInput } from '../types/inventory.ts';

interface SimulatorControlsProps {
  simulating: boolean;
  autoRunning: boolean;
  onSimulateBatch: () => Promise<void>;
  onToggleAuto: () => void;
  onSubmitCustom: (payload: NewInventoryEventInput) => Promise<void>;
}

export function SimulatorControls({
  simulating,
  autoRunning,
  onSimulateBatch,
  onToggleAuto,
  onSubmitCustom,
}: SimulatorControlsProps) {
  const [showForm, setShowForm] = useState(false);
  const [productId, setProductId] = useState('PRD001');
  const [eventType, setEventType] = useState<'purchase' | 'sale'>('purchase');
  const [quantity, setQuantity] = useState('25');
  const [unitPrice, setUnitPrice] = useState('115.00');
  const [submitting, setSubmitting] = useState(false);

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmitCustom({
        product_id: productId.trim().toUpperCase(),
        event_type: eventType,
        quantity: Number(quantity),
        ...(eventType === 'purchase' ? { unit_price: Number(unitPrice) } : {}),
        timestamp: new Date().toISOString(),
      });
      setShowForm(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card simulator-card">
      <div className="simulator-bar">
        <div>
          <h2>
            <Zap size={18} /> Test Live Events
          </h2>
          <p className="muted">Send sample buys and sales through Kafka.</p>
        </div>

        <div className="simulator-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onSimulateBatch}
            disabled={simulating}
          >
            <Zap size={16} />
            {simulating ? 'Sending...' : 'Simulate 8 Events'}
          </button>

          <button
            type="button"
            className={`btn ${autoRunning ? 'btn-danger' : 'btn-outline'}`}
            onClick={onToggleAuto}
          >
            {autoRunning ? <Square size={15} /> : <Play size={15} />}
            {autoRunning ? 'Stop Auto' : 'Auto Mode'}
          </button>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setShowForm((prev) => !prev)}
          >
            <PlusCircle size={16} />
            {showForm ? 'Close' : 'Add Event'}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleCustomSubmit} className="custom-event-form">
          <label>
            <span>Product ID</span>
            <input
              type="text"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              placeholder="PRD001"
              required
            />
          </label>

          <label>
            <span>Type</span>
            <select
              value={eventType}
              onChange={(e) =>
                setEventType(e.target.value === 'sale' ? 'sale' : 'purchase')
              }
            >
              <option value="purchase">Purchase (Buy)</option>
              <option value="sale">Sale (Sell)</option>
            </select>
          </label>

          <label>
            <span>Quantity</span>
            <input
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </label>

          {eventType === 'purchase' && (
            <label>
              <span>Price / Unit (₹)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                required
              />
            </label>
          )}

          <div className="custom-submit-wrap">
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Sending...' : 'Send'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
