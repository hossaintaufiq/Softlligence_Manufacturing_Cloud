import { newId, store } from '../core/store';
import type { User } from '../core/types';

const LIMIT = 5000;

/** Appends to the audit trail. The caller is responsible for saving the store. */
export function audit(actor: User, action: string, target: string, detail?: string, tenantId = actor.tenantId ?? null) {
  store.db.audit.unshift({
    id: newId('log'),
    at: new Date().toISOString(),
    tenantId,
    userId: actor.id,
    userName: actor.name,
    action,
    target,
    detail,
  });
  if (store.db.audit.length > LIMIT) store.db.audit.length = LIMIT;
}
