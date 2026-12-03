import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { createKafkaClient } from './client.js';

let producer = null;

async function getProducer() {
  if (!producer) {
    const kafka = createKafkaClient('producer');
    producer = kafka.producer();
    await producer.connect();
  }
  return producer;
}

export async function publishInventoryEvents(events) {
  const list = Array.isArray(events) ? events : [events];
  if (list.length === 0) return [];

  const kafkaProducer = await getProducer();

  const normalized = list.map((evt) => ({
    ...evt,
    event_id: evt.event_id || crypto.randomUUID(),
    timestamp: evt.timestamp || new Date().toISOString(),
  }));

  await kafkaProducer.send({
    topic: env.kafka.topic,
    messages: normalized.map((evt) => ({
      key: String(evt.product_id),
      value: JSON.stringify(evt),
    })),
  });

  return normalized;
}

export async function disconnectProducer() {
  if (producer) {
    await producer.disconnect().catch(() => {});
    producer = null;
  }
}

/**
 * Generates an 8-event realistic purchase + FIFO sale sequence.
 * Designed so every sale is backed by newly simulated purchases (guaranteed valid FIFO flow).
 */
export function buildSimulatedEventsBatch() {
  const now = Date.now();
  const ts = (offsetMs) => new Date(now + offsetMs).toISOString();

  const batch1Price = Number((95 + Math.random() * 15).toFixed(2));
  const batch2Price = Number((batch1Price + 15 + Math.random() * 10).toFixed(2));
  const prd2Price1 = Number((42 + Math.random() * 8).toFixed(2));
  const prd2Price2 = Number((prd2Price1 + 10).toFixed(2));
  const prd3Price = Number((210 + Math.random() * 30).toFixed(2));

  return [
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD001',
      event_type: 'purchase',
      quantity: 40,
      unit_price: batch1Price,
      timestamp: ts(0),
    },
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD001',
      event_type: 'purchase',
      quantity: 30,
      unit_price: batch2Price,
      timestamp: ts(1000),
    },
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD002',
      event_type: 'purchase',
      quantity: 60,
      unit_price: prd2Price1,
      timestamp: ts(2000),
    },
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD001',
      event_type: 'sale',
      quantity: 50,
      timestamp: ts(3000),
    },
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD002',
      event_type: 'purchase',
      quantity: 25,
      unit_price: prd2Price2,
      timestamp: ts(4000),
    },
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD002',
      event_type: 'sale',
      quantity: 70,
      timestamp: ts(5000),
    },
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD003',
      event_type: 'purchase',
      quantity: 20,
      unit_price: prd3Price,
      timestamp: ts(6000),
    },
    {
      event_id: crypto.randomUUID(),
      product_id: 'PRD003',
      event_type: 'sale',
      quantity: 8,
      timestamp: ts(7000),
    },
  ];
}
