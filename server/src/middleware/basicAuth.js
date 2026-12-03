import crypto from 'node:crypto';
import { env } from '../config/env.js';

function safeEqual(a, b) {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function basicAuth(req, res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const encoded = header.slice(6).trim();
  let decoded = '';
  try {
    decoded = Buffer.from(encoded, 'base64').toString('utf8');
  } catch {
    return res.status(401).json({ error: 'Malformed authorization header.' });
  }

  const separatorIdx = decoded.indexOf(':');
  if (separatorIdx === -1) {
    return res.status(401).json({ error: 'Invalid authorization format.' });
  }

  const username = decoded.slice(0, separatorIdx);
  const password = decoded.slice(separatorIdx + 1);

  if (!safeEqual(username, env.auth.username) || !safeEqual(password, env.auth.password)) {
    return res.status(401).json({ error: 'Invalid ID or password.' });
  }

  req.user = { username };
  return next();
}
