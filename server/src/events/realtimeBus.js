import { EventEmitter } from 'node:events';

export const realtimeBus = new EventEmitter();
realtimeBus.setMaxListeners(100);
