import crypto from 'crypto';
import type { Request, Response } from 'express';
import { config } from '../config';
import { store } from '../core/store';
import type { Portal, Session, User } from '../core/types';

/** The tenant apps share one cookie (single sign-on). The platform console has its own. */
export const cookieName: Record<Portal, string> = {
  workspace: 'smc_session',
  platform: 'smc_admin_session',
};

const digest = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie || '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.isProduction,
  domain: config.cookieDomain,
  path: '/',
});

export function startSession(req: Request, res: Response, user: User): Session {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const session: Session = {
    id: digest(token),
    userId: user.id,
    portal: user.portal,
    createdAt: now,
    expiresAt: now + config.sessionTtlMs,
    userAgent: String(req.headers['user-agent'] || '').slice(0, 200),
    ip: req.ip || '',
  };
  store.mutate((db) => {
    db.sessions = db.sessions.filter((s) => s.expiresAt > now);
    db.sessions.push(session);
  });
  res.cookie(cookieName[user.portal], token, { ...cookieOptions(), maxAge: config.sessionTtlMs });
  return session;
}

/** Returns the live session for this portal. Expiry is absolute: activity does not extend it. */
export function findSession(req: Request, portal: Portal): Session | undefined {
  const token = readCookie(req, cookieName[portal]);
  if (!token) return undefined;
  const id = digest(token);
  const session = store.db.sessions.find((s) => s.id === id && s.portal === portal);
  if (!session || session.expiresAt <= Date.now()) return undefined;
  return session;
}

export function endSession(req: Request, res: Response, portal: Portal) {
  const session = findSession(req, portal);
  if (session) {
    store.mutate((db) => {
      db.sessions = db.sessions.filter((s) => s.id !== session.id);
    });
  }
  res.clearCookie(cookieName[portal], cookieOptions());
}

/** Used when a password changes, a user is disabled or a tenant is suspended. */
export function revokeSessions(predicate: (s: Session) => boolean) {
  store.mutate((db) => {
    db.sessions = db.sessions.filter((s) => !predicate(s));
  });
}
