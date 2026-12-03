import { getPool } from '../db/pool.js';
import {
  calculateFifoConsumption,
  roundCurrency,
  validateInventoryEvent,
} from './fifoCalculator.js';

async function recordFailedEvent(payload, reason) {
  try {
    const pool = getPool();
    await pool.query(
      `INSERT INTO failed_events (product_id, event_type, payload, reason)
       VALUES ($1, $2, $3::jsonb, $4)`,
      [
        payload?.product_id ?? null,
        payload?.event_type ?? null,
        JSON.stringify(payload ?? {}),
        reason,
      ]
    );
  } catch (err) {
    console.error('[FIFO] Failed to log failed_event:', err.message);
  }
}

async function processPurchase(client, event) {
  if (event.event_id) {
    const existing = await client.query(
      'SELECT id FROM inventory_batches WHERE event_id = $1 LIMIT 1',
      [event.event_id]
    );
    if (existing.rowCount > 0) {
      return { status: 'duplicate', event_type: 'purchase', batch_id: existing.rows[0].id };
    }
  }

  await client.query(
    `INSERT INTO products (product_id, name)
     VALUES ($1, $2)
     ON CONFLICT (product_id) DO NOTHING`,
    [event.product_id, event.product_name]
  );

  const inserted = await client.query(
    `INSERT INTO inventory_batches
      (product_id, initial_quantity, remaining_quantity, unit_price, purchased_at, event_id)
     VALUES ($1, $2, $2, $3, $4, $5)
     RETURNING id, product_id, initial_quantity, remaining_quantity, unit_price, purchased_at`,
    [event.product_id, event.quantity, event.unit_price, event.timestamp, event.event_id]
  );

  return {
    status: 'processed',
    event_type: 'purchase',
    batch: inserted.rows[0],
  };
}

async function processSale(client, event) {
  if (event.event_id) {
    const existing = await client.query(
      'SELECT id FROM sales WHERE event_id = $1 LIMIT 1',
      [event.event_id]
    );
    if (existing.rowCount > 0) {
      return { status: 'duplicate', event_type: 'sale', sale_id: existing.rows[0].id };
    }
  }

  // Lock open batches in strict FIFO order (oldest purchase timestamp first)
  const batchResult = await client.query(
    `SELECT id, remaining_quantity, unit_price, purchased_at
     FROM inventory_batches
     WHERE product_id = $1 AND remaining_quantity > 0
     ORDER BY purchased_at ASC, id ASC
     FOR UPDATE`,
    [event.product_id]
  );

  const { total_cost, allocations } = calculateFifoConsumption(
    batchResult.rows,
    event.quantity
  );

  for (const alloc of allocations) {
    await client.query(
      'UPDATE inventory_batches SET remaining_quantity = $1 WHERE id = $2',
      [alloc.new_remaining_quantity, alloc.batch_id]
    );
  }

  const saleResult = await client.query(
    `INSERT INTO sales (product_id, quantity_sold, total_cost, sold_at, event_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, product_id, quantity_sold, total_cost, sold_at`,
    [event.product_id, event.quantity, total_cost, event.timestamp, event.event_id]
  );

  const sale = saleResult.rows[0];

  for (const alloc of allocations) {
    await client.query(
      `INSERT INTO sale_batch_allocations (sale_id, batch_id, quantity_taken, unit_price, cost)
       VALUES ($1, $2, $3, $4, $5)`,
      [sale.id, alloc.batch_id, alloc.quantity_taken, alloc.unit_price, alloc.cost]
    );
  }

  return {
    status: 'processed',
    event_type: 'sale',
    sale: {
      ...sale,
      total_cost: Number(sale.total_cost),
      allocations,
    },
  };
}

export async function processInventoryEvent(rawPayload) {
  let event;
  try {
    event = validateInventoryEvent(rawPayload);
  } catch (validationErr) {
    await recordFailedEvent(rawPayload, validationErr.message);
    throw validationErr;
  }

  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const result =
      event.event_type === 'purchase'
        ? await processPurchase(client, event)
        : await processSale(client, event);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    await recordFailedEvent(rawPayload, err.message);
    throw err;
  } finally {
    client.release();
  }
}

export async function getStockOverview() {
  const pool = getPool();

  const [productsRes, batchesRes, salesTotalsRes] = await Promise.all([
    pool.query(`
      SELECT
        p.product_id,
        p.name,
        COALESCE(SUM(b.remaining_quantity), 0)::INTEGER AS current_quantity,
        COALESCE(SUM(b.remaining_quantity * b.unit_price), 0)::NUMERIC(14, 2) AS total_inventory_cost
      FROM products p
      LEFT JOIN inventory_batches b
        ON b.product_id = p.product_id AND b.remaining_quantity > 0
      GROUP BY p.product_id, p.name
      ORDER BY p.product_id ASC
    `),
    pool.query(`
      SELECT id, product_id, initial_quantity, remaining_quantity, unit_price, purchased_at
      FROM inventory_batches
      WHERE remaining_quantity > 0
      ORDER BY purchased_at ASC, id ASC
    `),
    pool.query(`
      SELECT
        COALESCE(SUM(quantity_sold), 0)::INTEGER AS total_units_sold,
        COALESCE(SUM(total_cost), 0)::NUMERIC(14, 2) AS total_cogs,
        COUNT(*)::INTEGER AS total_sales_count
      FROM sales
    `),
  ]);

  const batchesByProduct = new Map();
  for (const row of batchesRes.rows) {
    const list = batchesByProduct.get(row.product_id) || [];
    list.push({
      id: row.id,
      initial_quantity: Number(row.initial_quantity),
      remaining_quantity: Number(row.remaining_quantity),
      unit_price: Number(row.unit_price),
      purchased_at: row.purchased_at,
    });
    batchesByProduct.set(row.product_id, list);
  }

  let totalUnitsInStock = 0;
  let totalInventoryValue = 0;

  const products = productsRes.rows.map((row) => {
    const qty = Number(row.current_quantity);
    const totalCost = roundCurrency(row.total_inventory_cost);
    const avgCost = qty > 0 ? roundCurrency(totalCost / qty) : 0;

    totalUnitsInStock += qty;
    totalInventoryValue = roundCurrency(totalInventoryValue + totalCost);

    return {
      product_id: row.product_id,
      name: row.name,
      current_quantity: qty,
      total_inventory_cost: totalCost,
      average_cost_per_unit: avgCost,
      active_batches: batchesByProduct.get(row.product_id) || [],
    };
  });

  const salesSummary = salesTotalsRes.rows[0] || {
    total_units_sold: 0,
    total_cogs: 0,
    total_sales_count: 0,
  };

  return {
    summary: {
      total_products: products.length,
      total_units_in_stock: totalUnitsInStock,
      total_inventory_value: totalInventoryValue,
      total_units_sold: Number(salesSummary.total_units_sold),
      total_cogs: roundCurrency(salesSummary.total_cogs),
      total_sales_count: Number(salesSummary.total_sales_count),
    },
    products,
  };
}

export async function getTransactionLedger({ productId, eventType, limit = 100 } = {}) {
  const pool = getPool();
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);

  const conditions = [];
  const params = [];

  if (productId) {
    params.push(productId);
    conditions.push(`product_id = $${params.length}`);
  }
  if (eventType === 'purchase' || eventType === 'sale') {
    params.push(eventType);
    conditions.push(`event_type = $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  params.push(safeLimit);

  const ledgerSql = `
    WITH combined AS (
      SELECT
        'purchase-' || b.id AS ledger_id,
        b.id AS record_id,
        'purchase'::TEXT AS event_type,
        b.product_id,
        b.initial_quantity AS quantity,
        b.unit_price::NUMERIC(14, 2) AS unit_price,
        ROUND((b.initial_quantity * b.unit_price)::NUMERIC, 2) AS total_cost,
        b.purchased_at AS event_timestamp,
        b.created_at,
        '[]'::JSONB AS allocations
      FROM inventory_batches b

      UNION ALL

      SELECT
        'sale-' || s.id AS ledger_id,
        s.id AS record_id,
        'sale'::TEXT AS event_type,
        s.product_id,
        s.quantity_sold AS quantity,
        ROUND((s.total_cost / NULLIF(s.quantity_sold, 0))::NUMERIC, 2) AS unit_price,
        s.total_cost::NUMERIC(14, 2) AS total_cost,
        s.sold_at AS event_timestamp,
        s.created_at,
        COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'batch_id', a.batch_id,
                'quantity_taken', a.quantity_taken,
                'unit_price', a.unit_price,
                'cost', a.cost
              )
              ORDER BY a.id ASC
            )
            FROM sale_batch_allocations a
            WHERE a.sale_id = s.id
          ),
          '[]'::JSONB
        ) AS allocations
      FROM sales s
    )
    SELECT *
    FROM combined
    ${whereClause}
    ORDER BY event_timestamp DESC, record_id DESC
    LIMIT $${params.length}
  `;

  const result = await pool.query(ledgerSql, params);
  return result.rows.map((row) => ({
    ledger_id: row.ledger_id,
    record_id: row.record_id,
    event_type: row.event_type,
    product_id: row.product_id,
    quantity: Number(row.quantity),
    unit_price: Number(row.unit_price),
    total_cost: Number(row.total_cost),
    event_timestamp: row.event_timestamp,
    created_at: row.created_at,
    allocations: Array.isArray(row.allocations)
      ? row.allocations.map((a) => ({
          batch_id: a.batch_id,
          quantity_taken: Number(a.quantity_taken),
          unit_price: Number(a.unit_price),
          cost: Number(a.cost),
        }))
      : [],
  }));
}

export async function getRecentFailedEvents(limit = 20) {
  const pool = getPool();
  const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
  const res = await pool.query(
    `SELECT id, product_id, event_type, payload, reason, created_at
     FROM failed_events
     ORDER BY created_at DESC
     LIMIT $1`,
    [safeLimit]
  );
  return res.rows;
}
