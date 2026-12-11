import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { config } from '../config';
import type { Database } from './types';

const empty = (): Database => ({
  version: 2,
  tenants: [],
  users: [],
  roles: [],
  sessions: [],
  audit: [],
  records: {},
});

let cache: Database | null = null;

export const newId = (prefix: string) => `${prefix}_${crypto.randomBytes(8).toString('hex')}`;

/**
 * Single-process JSON store. Reads are served from memory; every mutation is
 * written to a temp file and renamed so a crash cannot leave a half-written db.
 */
export const store = {
  get db(): Database {
    if (!cache) {
      cache = fs.existsSync(config.dataFile)
        ? (JSON.parse(fs.readFileSync(config.dataFile, 'utf8')) as Database)
        : empty();
    }
    return cache;
  },

  save() {
    fs.mkdirSync(path.dirname(config.dataFile), { recursive: true });
    const tmp = `${config.dataFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store.db));
    fs.renameSync(tmp, config.dataFile);
  },

  /** Run a mutation and persist it. If the mutation throws, nothing is saved. */
  mutate<T>(fn: (db: Database) => T): T {
    const result = fn(store.db);
    store.save();
    return result;
  },

  replace(next: Database) {
    cache = next;
    store.save();
  },

  empty,
};
