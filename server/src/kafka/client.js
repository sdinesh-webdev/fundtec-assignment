import { Kafka, logLevel } from 'kafkajs';
import { env } from '../config/env.js';

export function isKafkaConfigured() {
  return env.kafka.brokers.length > 0;
}

export function createKafkaClient(clientIdSuffix = '') {
  if (!isKafkaConfigured()) {
    throw new Error(
      'KAFKA_BROKERS is not configured. Add your Redpanda Cloud bootstrap server in server/.env.'
    );
  }

  const config = {
    clientId: clientIdSuffix
      ? `${env.kafka.clientId}-${clientIdSuffix}`
      : env.kafka.clientId,
    brokers: env.kafka.brokers,
    logLevel: logLevel.WARN,
    ssl: env.kafka.ssl,
  };

  if (env.kafka.username && env.kafka.password) {
    config.sasl = {
      mechanism: env.kafka.saslMechanism,
      username: env.kafka.username,
      password: env.kafka.password,
    };
  }

  return new Kafka(config);
}
