import 'dotenv/config';

const parseBrokers = (raw) =>
  (raw || '')
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);

const databaseUrl = process.env.DATABASE_URL || '';
const kafkaUsername = process.env.KAFKA_USERNAME || '';
const kafkaPassword = process.env.KAFKA_PASSWORD || '';

export const env = {
  port: Number(process.env.PORT) || 4000,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  databaseUrl,
  databaseSsl:
    process.env.DATABASE_SSL === 'true' ||
    databaseUrl.includes('supabase.com') ||
    databaseUrl.includes('supabase.co') ||
    databaseUrl.includes('render.com'),
  kafka: {
    clientId: process.env.KAFKA_CLIENT_ID || 'fundtec-inventory-service',
    brokers: parseBrokers(process.env.KAFKA_BROKERS),
    username: kafkaUsername,
    password: kafkaPassword,
    saslMechanism: process.env.KAFKA_SASL_MECHANISM || 'scram-sha-256',
    ssl: process.env.KAFKA_SSL === 'true' || Boolean(kafkaUsername),
    topic: process.env.KAFKA_TOPIC || 'inventory-events',
    groupId: process.env.KAFKA_GROUP_ID || 'inventory-fifo-consumer-v1',
  },
  auth: {
    username: process.env.AUTH_USERNAME || 'admin',
    password: process.env.AUTH_PASSWORD || 'fundtec2025',
  },
};
