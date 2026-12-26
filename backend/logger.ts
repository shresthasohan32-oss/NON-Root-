import { EventEmitter } from 'node:events';
import type { LogEntry, LogLevel } from '../shared/types.js';
import { deleteAllLogs, insertLog, listLogs } from './db.js';

const bus = new EventEmitter();
bus.setMaxListeners(50);

export function emitLog(level: LogLevel, source: string, message: string): LogEntry {
  const entry = insertLog(level, source, message);
  bus.emit('log', entry);
  return entry;
}

export function getLogs(limit = 400): LogEntry[] {
  return listLogs(limit);
}

export function clearLogs(): void {
  deleteAllLogs();
  const entry = insertLog('info', 'Terminal', 'Log buffer cleared by operator.');
  bus.emit('log', entry);
}

export function subscribeLogs(listener: (entry: LogEntry) => void): () => void {
  bus.on('log', listener);
  return () => {
    bus.off('log', listener);
  };
}

export function exportLogsAsText(): string {
  const logs = listLogs(2000);
  const lines = logs.map(
    (entry) => `[${entry.createdAt}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}`
  );
  return lines.join('\n');
}
