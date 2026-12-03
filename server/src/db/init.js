import { getPool } from './pool.js';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS products (
  product_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_batches (
  id SERIAL PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
  initial_quantity INTEGER NOT NULL CHECK (initial_quantity > 0),
  remaining_quantity INTEGER NOT NULL CHECK (remaining_quantity >= 0),
  unit_price NUMERIC(14, 2) NOT NULL CHECK (unit_price >= 0),
  purchased_at TIMESTAMPTZ NOT NULL,
  event_id VARCHAR(128) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inventory_batches_fifo
  ON inventory_batches (product_id, purchased_at ASC, id ASC)
  WHERE remaining_quantity > 0;

CREATE TABLE IF NOT EXISTS sales (
  id SERIAL PRIMARY KEY,
  product_id VARCHAR(64) NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
  quantity_sold INTEGER NOT NULL CHECK (quantity_sold > 0),
  total_cost NUMERIC(14, 2) NOT NULL CHECK (total_cost >= 0),
  sold_at TIMESTAMPTZ NOT NULL,
  event_id VARCHAR(128) UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sales_sold_at
  ON sales (sold_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS sale_batch_allocations (
  id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  batch_id INTEGER NOT NULL REFERENCES inventory_batches(id) ON DELETE CASCADE,
  quantity_taken INTEGER NOT NULL CHECK (quantity_taken > 0),
  unit_price NUMERIC(14, 2) NOT NULL,
  cost NUMERIC(14, 2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sale_allocations_sale_id
  ON sale_batch_allocations (sale_id);

CREATE TABLE IF NOT EXISTS failed_events (
  id SERIAL PRIMARY KEY,
  product_id VARCHAR(64),
  event_type VARCHAR(32),
  payload JSONB NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS so Supabase Data API (anon/authenticated) cannot access these tables publicly
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_batch_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE failed_events ENABLE ROW LEVEL SECURITY;
`;

export async function initDatabase() {
  const pool = getPool();
  await pool.query(SCHEMA_SQL);
  console.log('[PostgreSQL] Schema verified and ready.');
}
