import cors from 'cors';
import express from 'express';
import { env } from './config/env.js';
import { initDatabase } from './db/init.js';
import { closePool, getPool } from './db/pool.js';
import {
  getConsumerStatus,
  startKafkaConsumer,
  stopKafkaConsumer,
} from './kafka/consumer.js';
import { disconnectProducer } from './kafka/producer.js';
import { inventoryRouter } from './routes/inventoryRoutes.js';

const app = express();

const allowedOrigins = env.frontendUrl
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes('*')) {
        return callback(null, true);
      }
      const cleanOrigin = origin.replace(/\/$/, '');
      if (allowedOrigins.includes(cleanOrigin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'OPTIONS'],
  })
);

app.use(express.json({ limit: '1mb' }));

app.get('/health', async (_req, res) => {
  let dbStatus = 'disconnected';
  try {
    await getPool().query('SELECT 1');
    dbStatus = 'connected';
  } catch (err) {
    dbStatus = `error: ${err.message}`;
  }

  res.json({
    ok: dbStatus === 'connected',
    database: dbStatus,
    kafka: getConsumerStatus(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', inventoryRouter);

app.use((err, _req, res, _next) => {
  console.error('[Server] Unhandled error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

async function bootstrap() {
  await initDatabase();

  const server = app.listen(env.port, () => {
    console.log(`[Server] Listening on http://localhost:${env.port}`);
  });

  // Start Kafka consumer in background so HTTP server is immediately healthy
  startKafkaConsumer().catch((err) => {
    console.error('[Kafka] Failed to start consumer:', err.message);
  });

  const shutdown = async (signal) => {
    console.log(`[Server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await stopKafkaConsumer();
      await disconnectProducer();
      await closePool();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[Server] Startup failed:', err);
  process.exit(1);
});
