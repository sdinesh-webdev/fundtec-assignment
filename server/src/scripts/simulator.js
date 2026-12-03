import crypto from 'node:crypto';
import 'dotenv/config';
import { disconnectProducer, publishInventoryEvents } from '../kafka/producer.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const SAMPLE_EVENTS = [
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD001',
    event_type: 'purchase',
    quantity: 50,
    unit_price: 100.0,
    timestamp: '2025-07-12T10:00:00Z',
  },
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD001',
    event_type: 'purchase',
    quantity: 30,
    unit_price: 120.0,
    timestamp: '2025-07-12T10:05:00Z',
  },
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD001',
    event_type: 'sale',
    quantity: 65,
    timestamp: '2025-07-12T10:15:00Z',
  },
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD002',
    event_type: 'purchase',
    quantity: 40,
    unit_price: 50.0,
    timestamp: '2025-07-12T10:20:00Z',
  },
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD002',
    event_type: 'purchase',
    quantity: 40,
    unit_price: 65.0,
    timestamp: '2025-07-12T10:25:00Z',
  },
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD002',
    event_type: 'sale',
    quantity: 55,
    timestamp: '2025-07-12T10:30:00Z',
  },
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD003',
    event_type: 'purchase',
    quantity: 25,
    unit_price: 200.0,
    timestamp: '2025-07-12T10:35:00Z',
  },
  {
    event_id: crypto.randomUUID(),
    product_id: 'PRD003',
    event_type: 'sale',
    quantity: 10,
    timestamp: '2025-07-12T10:40:00Z',
  },
];

async function run() {
  console.log('Publishing sample FIFO inventory events to Kafka...');
  for (const evt of SAMPLE_EVENTS) {
    await publishInventoryEvents([evt]);
    console.log(
      `[Produced] ${evt.event_type.toUpperCase()} | ${evt.product_id} | qty=${evt.quantity}${
        evt.unit_price !== undefined ? ` | unit_price=₹${evt.unit_price}` : ''
      }`
    );
    await sleep(300);
  }
  console.log('Done! All 8 events published.');
}

run()
  .catch((err) => {
    console.error('Simulator failed:', err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectProducer();
  });
