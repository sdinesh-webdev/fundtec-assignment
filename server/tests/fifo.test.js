import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateFifoConsumption,
  roundCurrency,
  validateInventoryEvent,
} from '../src/services/fifoCalculator.js';

test('single batch consumption computes exact FIFO cost', () => {
  const batches = [{ id: 1, remaining_quantity: 50, unit_price: 100.0 }];
  const result = calculateFifoConsumption(batches, 20);

  assert.equal(result.total_cost, 2000);
  assert.deepEqual(result.allocations, [
    {
      batch_id: 1,
      quantity_taken: 20,
      unit_price: 100,
      cost: 2000,
      new_remaining_quantity: 30,
    },
  ]);
});

test('multi-batch consumption drains oldest batch first', () => {
  const batches = [
    { id: 1, remaining_quantity: 50, unit_price: 100.0 },
    { id: 2, remaining_quantity: 30, unit_price: 120.0 },
    { id: 3, remaining_quantity: 20, unit_price: 150.0 },
  ];

  // Sell 65: 50 * 100 + 15 * 120 = 5000 + 1800 = 6800
  const result = calculateFifoConsumption(batches, 65);

  assert.equal(result.total_cost, 6800);
  assert.equal(result.allocations.length, 2);
  assert.deepEqual(result.allocations[0], {
    batch_id: 1,
    quantity_taken: 50,
    unit_price: 100,
    cost: 5000,
    new_remaining_quantity: 0,
  });
  assert.deepEqual(result.allocations[1], {
    batch_id: 2,
    quantity_taken: 15,
    unit_price: 120,
    cost: 1800,
    new_remaining_quantity: 15,
  });
});

test('decimal unit prices avoid floating-point drift', () => {
  const batches = [
    { id: 1, remaining_quantity: 3, unit_price: 19.99 },
    { id: 2, remaining_quantity: 4, unit_price: 24.55 },
  ];

  // 3 * 19.99 + 2 * 24.55 = 59.97 + 49.10 = 109.07
  const result = calculateFifoConsumption(batches, 5);
  assert.equal(result.total_cost, 109.07);
  assert.equal(roundCurrency(0.1 + 0.2), 0.3);
});

test('throws INSUFFICIENT_STOCK when requested quantity exceeds available stock', () => {
  const batches = [{ id: 1, remaining_quantity: 10, unit_price: 50 }];
  assert.throws(
    () => calculateFifoConsumption(batches, 15),
    (err) => err.code === 'INSUFFICIENT_STOCK' && err.available === 10 && err.requested === 15
  );
});

test('validateInventoryEvent validates purchase and sale payloads', () => {
  const purchase = validateInventoryEvent({
    product_id: 'PRD001',
    event_type: 'purchase',
    quantity: 50,
    unit_price: 100.0,
    timestamp: '2025-07-12T10:00:00Z',
  });
  assert.equal(purchase.product_id, 'PRD001');
  assert.equal(purchase.unit_price, 100);

  const sale = validateInventoryEvent({
    product_id: 'PRD001',
    event_type: 'sale',
    quantity: 20,
  });
  assert.equal(sale.event_type, 'sale');
  assert.equal(sale.unit_price, null);

  assert.throws(() =>
    validateInventoryEvent({
      product_id: 'PRD001',
      event_type: 'purchase',
      quantity: 10,
    })
  );
});
