import { env } from '../config/env.js';
import { realtimeBus } from '../events/realtimeBus.js';
import { processInventoryEvent } from '../services/fifoService.js';
import { createKafkaClient, isKafkaConfigured } from './client.js';

let consumer = null;

const consumerState = {
  status: 'not_configured',
  topic: env.kafka.topic,
  groupId: env.kafka.groupId,
  processedCount: 0,
  lastEventAt: null,
  lastError: null,
};

export function getConsumerStatus() {
  return { ...consumerState };
}

async function ensureTopicExists(kafka) {
  const admin = kafka.admin();
  try {
    await admin.connect();
    const existingTopics = await admin.listTopics();
    if (!existingTopics.includes(env.kafka.topic)) {
      await admin.createTopics({
        waitForLeaders: true,
        topics: [
          {
            topic: env.kafka.topic,
            numPartitions: 3,
            replicationFactor: 1,
          },
        ],
      });
      console.log(`[Kafka] Created topic "${env.kafka.topic}".`);
    }
  } catch (err) {
    // Managed clusters may disallow admin topic creation; topic can be created in Redpanda Console
    console.warn(`[Kafka] Topic check warning: ${err.message}`);
  } finally {
    await admin.disconnect().catch(() => {});
  }
}

export async function startKafkaConsumer() {
  if (!isKafkaConfigured()) {
    consumerState.status = 'not_configured';
    consumerState.lastError = 'KAFKA_BROKERS not configured';
    console.warn('[Kafka] Skipping consumer startup: KAFKA_BROKERS not set.');
    return;
  }

  consumerState.status = 'connecting';
  consumerState.lastError = null;

  const kafka = createKafkaClient('consumer');
  await ensureTopicExists(kafka);

  consumer = kafka.consumer({ groupId: env.kafka.groupId });

  consumer.on(consumer.events.GROUP_JOIN, () => {
    consumerState.status = 'connected';
    consumerState.lastError = null;
    console.log(`[Kafka] Consumer joined group "${env.kafka.groupId}" on topic "${env.kafka.topic}".`);
  });

  consumer.on(consumer.events.DISCONNECT, () => {
    consumerState.status = 'disconnected';
  });

  consumer.on(consumer.events.CRASH, ({ payload }) => {
    consumerState.status = 'error';
    consumerState.lastError = payload?.error?.message || 'Consumer crashed';
    console.error('[Kafka] Consumer crash:', consumerState.lastError);
  });

  await consumer.connect();
  await consumer.subscribe({ topic: env.kafka.topic, fromBeginning: true });

  await consumer.run({
    eachMessage: async ({ message }) => {
      const rawText = message.value ? message.value.toString('utf8') : '';
      let payload;

      try {
        payload = JSON.parse(rawText);
      } catch {
        console.error('[Kafka] Ignoring invalid JSON message:', rawText);
        realtimeBus.emit('event_rejected', {
          reason: 'Invalid JSON payload received from Kafka.',
          raw: rawText,
        });
        return;
      }

      try {
        const result = await processInventoryEvent(payload);
        consumerState.processedCount += 1;
        consumerState.lastEventAt = new Date().toISOString();

        if (result.status === 'processed') {
          realtimeBus.emit('inventory_updated', {
            event_type: result.event_type,
            product_id: payload.product_id,
            processed_at: consumerState.lastEventAt,
          });
        }
      } catch (err) {
        console.warn(`[Kafka] Event rejected (${payload?.product_id || 'unknown'}): ${err.message}`);
        realtimeBus.emit('event_rejected', {
          product_id: payload?.product_id,
          event_type: payload?.event_type,
          reason: err.message,
          rejected_at: new Date().toISOString(),
        });
      }
    },
  });

  consumerState.status = 'connected';
}

export async function stopKafkaConsumer() {
  if (consumer) {
    await consumer.disconnect().catch(() => {});
    consumer = null;
    consumerState.status = 'disconnected';
  }
}
