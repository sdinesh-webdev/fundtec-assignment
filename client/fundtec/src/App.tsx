import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Box,
  IndianRupee,
  LogOut,
  Radio,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import {
  clearStoredAuth,
  fetchLedger,
  fetchOverview,
  getStoredAuth,
  simulateEvents,
  submitCustomEvent,
  subscribeToStream,
} from './api/client.ts';
import { LoginPage } from './components/LoginPage.tsx';
import { SimulatorControls } from './components/SimulatorControls.tsx';
import { StockOverviewTable } from './components/StockOverviewTable.tsx';
import { TransactionLedger } from './components/TransactionLedger.tsx';
import type {
  LedgerResponse,
  NewInventoryEventInput,
  OverviewResponse,
} from './types/inventory.ts';
import { formatRupees } from './utils/format.ts';

export function App() {
  const [auth, setAuth] = useState<{ token: string; username: string } | null>(
    () => getStoredAuth()
  );
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [ledger, setLedger] = useState<LedgerResponse>({
    transactions: [],
    failed_events: [],
  });
  const [loading, setLoading] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [autoRunning, setAutoRunning] = useState(false);
  const [streamLive, setStreamLive] = useState(false);
  const [productFilter, setProductFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [notice, setNotice] = useState<{
    kind: 'info' | 'error';
    text: string;
  } | null>(null);

  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!auth) return;
    setLoading(true);
    try {
      const [ov, led] = await Promise.all([
        fetchOverview(auth.token),
        fetchLedger(auth.token, {
          product_id: productFilter || undefined,
          event_type: typeFilter || undefined,
        }),
      ]);
      setOverview(ov);
      setLedger(led);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not load data.';
      if (msg.toLowerCase().includes('authentication') || msg.includes('401')) {
        clearStoredAuth();
        setAuth(null);
      } else {
        setNotice({ kind: 'error', text: msg });
      }
    } finally {
      setLoading(false);
    }
  }, [auth, productFilter, typeFilter]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void loadDashboard();
      }
    });
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  // Live SSE updates from Kafka -> Backend -> Dashboard
  useEffect(() => {
    if (!auth) return;

    const unsubscribe = subscribeToStream(auth.token, {
      onStatusChange: (live) => setStreamLive(live),
      onInventoryUpdated: () => {
        if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = setTimeout(() => {
          void loadDashboard();
        }, 250);
      },
      onEventRejected: (data) => {
        setNotice({
          kind: 'error',
          text: `${data.product_id || 'Event'} skipped: ${
            data.reason || 'Invalid event'
          }`,
        });
        void loadDashboard();
      },
    });

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      unsubscribe();
    };
  }, [auth, loadDashboard]);

  // Auto Simulator loop
  useEffect(() => {
    if (!auth || !autoRunning) return;

    const interval = setInterval(async () => {
      try {
        await simulateEvents(auth.token, 'single');
      } catch (err) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Auto mode stopped.',
        });
        setAutoRunning(false);
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [auth, autoRunning]);

  const handleSimulateBatch = async () => {
    if (!auth) return;
    setSimulating(true);
    setNotice(null);
    try {
      const res = await simulateEvents(auth.token, 'batch');
      setNotice({
        kind: 'info',
        text: `Sent ${res.count} test events to Kafka. Updating...`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not send test events.',
      });
    } finally {
      setSimulating(false);
    }
  };

  const handleCustomEvent = async (payload: NewInventoryEventInput) => {
    if (!auth) return;
    setNotice(null);
    try {
      await submitCustomEvent(auth.token, payload);
      setNotice({
        kind: 'info',
        text: `Sent ${payload.event_type} for ${payload.product_id} (${payload.quantity} qty).`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not send event.',
      });
      throw err;
    }
  };

  const handleLogout = () => {
    setAutoRunning(false);
    clearStoredAuth();
    setAuth(null);
    setOverview(null);
    setLedger({ transactions: [], failed_events: [] });
  };

  const availableProducts = useMemo(
    () => (overview?.products || []).map((p) => p.product_id),
    [overview]
  );

  if (!auth) {
    return <LoginPage onSuccess={setAuth} />;
  }

  const summary = overview?.summary;
  const kafkaStatus = overview?.kafka?.status || 'disconnected';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark">FIFO</div>
          <div>
            <div className="brand-title">FIFO Inventory</div>
            <div className="brand-subtitle">Live Stock &amp; Cost Dashboard</div>
          </div>
        </div>

        <div className="topbar-right">
          <span
            className={`status-pill ${streamLive ? 'pill-live' : 'pill-offline'}`}
          >
            <Radio size={13} />
            {streamLive ? 'Live' : 'Connecting'}
          </span>

          <span
            className={`status-pill ${
              kafkaStatus === 'connected' ? 'pill-live' : 'pill-warn'
            }`}
            title={overview?.kafka?.lastError || 'Kafka status'}
          >
            <Activity size={13} />
            Kafka: {kafkaStatus === 'connected' ? 'On' : kafkaStatus}
          </span>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={loadDashboard}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            Refresh
          </button>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleLogout}
          >
            <LogOut size={14} />
            Logout
          </button>
        </div>
      </header>

      <main className="main-content">
        {notice && (
          <div
            className={`alert ${
              notice.kind === 'error' ? 'alert-error' : 'alert-info'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              className="alert-close"
              onClick={() => setNotice(null)}
            >
              ×
            </button>
          </div>
        )}

        <section className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              <IndianRupee size={16} /> Stock Value
            </div>
            <div className="kpi-value">
              {formatRupees(summary?.total_inventory_value ?? 0)}
            </div>
            <div className="kpi-sub">Cost of items left</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <Box size={16} /> Items in Stock
            </div>
            <div className="kpi-value">
              {(summary?.total_units_in_stock ?? 0).toLocaleString('en-IN')}
            </div>
            <div className="kpi-sub">
              Across {summary?.total_products ?? 0} products
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <TrendingUp size={16} /> Total Sales Cost
            </div>
            <div className="kpi-value">
              {formatRupees(summary?.total_cogs ?? 0)}
            </div>
            <div className="kpi-sub">
              {(summary?.total_units_sold ?? 0).toLocaleString('en-IN')} items sold
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">
              <Activity size={16} /> Live Events
            </div>
            <div className="kpi-value">
              {(overview?.kafka?.processedCount ?? 0).toLocaleString('en-IN')}
            </div>
            <div className="kpi-sub">Processed from Kafka</div>
          </div>
        </section>

        <SimulatorControls
          simulating={simulating}
          autoRunning={autoRunning}
          onSimulateBatch={handleSimulateBatch}
          onToggleAuto={() => setAutoRunning((prev) => !prev)}
          onSubmitCustom={handleCustomEvent}
        />

        <StockOverviewTable
          products={overview?.products || []}
          loading={loading}
        />

        <TransactionLedger
          transactions={ledger.transactions}
          failedEvents={ledger.failed_events}
          productFilter={productFilter}
          typeFilter={typeFilter}
          availableProducts={availableProducts}
          onProductFilterChange={setProductFilter}
          onTypeFilterChange={setTypeFilter}
        />
      </main>
    </div>
  );
}

export default App;
