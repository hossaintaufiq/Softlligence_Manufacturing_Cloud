import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { forbidden, unauthorized, HttpError } from '../core/errors';
import { store } from '../core/store';
import type { Portal, Session, Tenant, User } from '../core/types';
import { can, permissionsOf } from '../rbac/permissions';
import { findSession } from './sessions';

export interface Auth {
  user: User;
  session: Session;
  permissions: string[];
  /** Present for workspace requests. */
  tenant?: Tenant;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: Auth;
    }
  }
}

/** Requires a live session. The tenant always comes from the user, never from the request. */
export const requireSession = (portal: Portal) => (req: Request, _res: Response, next: NextFunction) => {
  const session = findSession(req, portal);
  if (!session) throw unauthorized('Your session has ended. Sign in again.');
  const user = store.db.users.find((u) => u.id === session.userId);
  if (!user || user.status !== 'active' || user.portal !== portal) throw unauthorized();
  let tenant: Tenant | undefined;
  if (portal === 'workspace') {
    tenant = store.db.tenants.find((t) => t.id === user.tenantId);
    if (!tenant) throw unauthorized();
    if (tenant.status === 'suspended') throw forbidden('This company account is suspended. Contact support.');
  }
  req.auth = { user, session, tenant, permissions: permissionsOf(user.roleId) };
  next();
};

export function assertCan(req: Request, permission: string) {
  if (!can(req.auth!.permissions, permission)) throw forbidden();
}

export const requirePermission = (permission: string) => (req: Request, _res: Response, next: NextFunction) => {
  assertCan(req, permission);
  next();
};

/**
 * CSRF defence for state-changing requests: the Origin must be one of our apps
 * (or the same host the proxy served), and bodies must be JSON.
 */
export function originGuard(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && !config.allowedOrigins.includes(origin)) {
    const forwardedHost = req.headers['x-forwarded-host'];
    let host = '';
    try {
      host = new URL(origin).host;
    } catch {
      /* malformed origin is rejected below */
    }
    if (!host || host !== forwardedHost) throw forbidden('Request blocked: unknown origin.');
  }
  if (Number(req.headers['content-length'] || 0) > 0 && !req.is('application/json')) {
    throw new HttpError(415, 'Send JSON.');
  }
  next();
}

/** Fixed-window limiter, used on sign-in. */
export function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.reset < now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(key, entry);
      if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    }
    if (++entry.count > max) throw new HttpError(429, 'Too many attempts. Wait a minute and try again.');
    next();
  };
}
