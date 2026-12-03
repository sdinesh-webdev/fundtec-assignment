import crypto from 'node:crypto';
import express from 'express';
import { realtimeBus } from '../events/realtimeBus.js';
import { getConsumerStatus } from '../kafka/consumer.js';
import {
  buildSimulatedEventsBatch,
  publishInventoryEvents,
} from '../kafka/producer.js';
import { basicAuth } from '../middleware/basicAuth.js';
import { validateInventoryEvent } from '../services/fifoCalculator.js';
import {
  getRecentFailedEvents,
  getStockOverview,
  getTransactionLedger,
} from '../services/fifoService.js';

export const inventoryRouter = express.Router();

inventoryRouter.use(basicAuth);

inventoryRouter.get('/auth/verify', (req, res) => {
  res.json({ ok: true, username: req.user.username });
});

inventoryRouter.get('/inventory/overview', async (_req, res, next) => {
  try {
    const overview = await getStockOverview();
    res.json({
      ...overview,
      kafka: getConsumerStatus(),
    });
  } catch (err) {
    next(err);
  }
});

inventoryRouter.get('/inventory/ledger', async (req, res, next) => {
  try {
    const { product_id: productId, event_type: eventType, limit } = req.query;
    const [transactions, failedEvents] = await Promise.all([
      getTransactionLedger({ productId, eventType, limit }),
      getRecentFailedEvents(10),
    ]);
    res.json({ transactions, failed_events: failedEvents });
  } catch (err) {
    next(err);
  }
});

inventoryRouter.post('/events', async (req, res, next) => {
  try {
    const validated = validateInventoryEvent(req.body);
    const eventPayload = {
      event_id: validated.event_id || crypto.randomUUID(),
      product_id: validated.product_id,
      event_type: validated.event_type,
      quantity: validated.quantity,
      ...(validated.event_type === 'purchase'
        ? { unit_price: validated.unit_price }
        : {}),
      timestamp: validated.timestamp,
    };

    const published = await publishInventoryEvents([eventPayload]);
    res.status(202).json({
      queued: true,
      message: 'Event published to Kafka topic.',
      event: published[0],
    });
  } catch (err) {
    if (err.message.includes('KAFKA_BROKERS')) {
      return res.status(503).json({ error: err.message });
    }
    if (
      err.message.includes('Invalid') ||
      err.message.includes('Missing') ||
      err.message.includes('must be')
    ) {
      return res.status(400).json({ error: err.message });
    }
    return next(err);
  }
});

inventoryRouter.post('/events/simulate', async (req, res, next) => {
  try {
    const mode = req.body?.mode === 'single' ? 'single' : 'batch';

    let events;
    if (mode === 'single') {
      const overview = await getStockOverview();
      const stocked = overview.products.filter((p) => p.current_quantity >= 5);
      const shouldSell = stocked.length > 0 && Math.random() > 0.4;

      if (shouldSell) {
        const pick = stocked[Math.floor(Math.random() * stocked.length)];
        const maxSell = Math.max(1, Math.min(25, Math.floor(pick.current_quantity * 0.6)));
        const qty = Math.max(1, Math.floor(Math.random() * maxSell) + 1);
        events = [
          {
            event_id: crypto.randomUUID(),
            product_id: pick.product_id,
            event_type: 'sale',
            quantity: qty,
            timestamp: new Date().toISOString(),
          },
        ];
      } else {
        const catalog = ['PRD001', 'PRD002', 'PRD003'];
        const productId = catalog[Math.floor(Math.random() * catalog.length)];
        events = [
          {
            event_id: crypto.randomUUID(),
            product_id: productId,
            event_type: 'purchase',
            quantity: Math.floor(Math.random() * 40) + 15,
            unit_price: Number((45 + Math.random() * 140).toFixed(2)),
            timestamp: new Date().toISOString(),
          },
        ];
      }
    } else {
      events = buildSimulatedEventsBatch();
    }

    const published = await publishInventoryEvents(events);
    res.status(202).json({
      queued: true,
      count: published.length,
      events: published,
    });
  } catch (err) {
    if (err.message.includes('KAFKA_BROKERS')) {
      return res.status(503).json({ error: err.message });
    }
    return next(err);
  }
});

inventoryRouter.get('/events/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (eventName, data) => {
    res.write(`event: ${eventName}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('connected', {
    status: 'live',
    kafka: getConsumerStatus(),
    timestamp: new Date().toISOString(),
  });

  const onUpdate = (payload) => sendEvent('inventory_updated', payload);
  const onReject = (payload) => sendEvent('event_rejected', payload);

  realtimeBus.on('inventory_updated', onUpdate);
  realtimeBus.on('event_rejected', onReject);

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    realtimeBus.off('inventory_updated', onUpdate);
    realtimeBus.off('event_rejected', onReject);
  });
});
