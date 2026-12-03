export function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function validateInventoryEvent(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Event payload must be a JSON object.');
  }

  const productId = typeof raw.product_id === 'string' ? raw.product_id.trim() : '';
  if (!productId) {
    throw new Error('Missing or invalid product_id.');
  }

  const eventType = typeof raw.event_type === 'string' ? raw.event_type.trim().toLowerCase() : '';
  if (eventType !== 'purchase' && eventType !== 'sale') {
    throw new Error(`Invalid event_type "${raw.event_type}". Must be "purchase" or "sale".`);
  }

  const quantity = Number(raw.quantity);
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('quantity must be a positive integer.');
  }

  let unitPrice = null;
  if (eventType === 'purchase') {
    unitPrice = Number(raw.unit_price);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error('unit_price must be a non-negative number for purchase events.');
    }
    unitPrice = roundCurrency(unitPrice);
  }

  const timestampStr = raw.timestamp || new Date().toISOString();
  const parsedDate = new Date(timestampStr);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error(`Invalid timestamp "${raw.timestamp}".`);
  }

  const eventId =
    typeof raw.event_id === 'string' && raw.event_id.trim().length > 0
      ? raw.event_id.trim()
      : null;

  const productName =
    typeof raw.product_name === 'string' && raw.product_name.trim().length > 0
      ? raw.product_name.trim()
      : productId;

  return {
    product_id: productId,
    product_name: productName,
    event_type: eventType,
    quantity,
    unit_price: unitPrice,
    timestamp: parsedDate.toISOString(),
    event_id: eventId,
  };
}

/**
 * Pure FIFO calculation over an array of batches ordered oldest-first.
 * Each batch must have { id, remaining_quantity, unit_price }.
 */
export function calculateFifoConsumption(batches, requestedQuantity) {
  if (!Number.isInteger(requestedQuantity) || requestedQuantity <= 0) {
    throw new Error('requestedQuantity must be a positive integer.');
  }

  const totalAvailable = batches.reduce(
    (sum, batch) => sum + Number(batch.remaining_quantity),
    0
  );

  if (totalAvailable < requestedQuantity) {
    const err = new Error(
      `Insufficient stock: requested ${requestedQuantity}, available ${totalAvailable}.`
    );
    err.code = 'INSUFFICIENT_STOCK';
    err.available = totalAvailable;
    err.requested = requestedQuantity;
    throw err;
  }

  let remainingToSell = requestedQuantity;
  let totalCostCents = 0;
  const allocations = [];

  for (const batch of batches) {
    if (remainingToSell <= 0) break;

    const batchRemaining = Number(batch.remaining_quantity);
    if (batchRemaining <= 0) continue;

    const take = Math.min(batchRemaining, remainingToSell);
    const unitPrice = roundCurrency(batch.unit_price);
    const unitPriceCents = Math.round(unitPrice * 100);
    const costCents = take * unitPriceCents;

    totalCostCents += costCents;
    remainingToSell -= take;

    allocations.push({
      batch_id: batch.id,
      quantity_taken: take,
      unit_price: unitPrice,
      cost: costCents / 100,
      new_remaining_quantity: batchRemaining - take,
    });
  }

  return {
    total_cost: totalCostCents / 100,
    allocations,
  };
}
