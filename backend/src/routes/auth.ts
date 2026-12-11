import { Router, type Request } from 'express';
import { config } from '../config';
import { badRequest, HttpError, unauthorized } from '../core/errors';
import { store } from '../core/store';
import type { Portal, User } from '../core/types';
import { endSession, findSession, revokeSessions, startSession } from '../auth/sessions';
import { assertStrongPassword, hashPassword, verifyPassword } from '../auth/passwords';
import { rateLimit, requireSession } from '../auth/guard';
import { permissionsOf, roleName } from '../rbac/permissions';
import { audit } from '../services/audit';

export const authRoutes = Router();

const portalOf = (value: unknown): Portal => (value === 'platform' ? 'platform' : 'workspace');
// Compared against when the email is unknown, so both paths take the same time.
const DUMMY_HASH = hashPassword('not-a-real-password-1');

function sessionPayload(user: User, expiresAt: number) {
  const tenant = store.db.tenants.find((t) => t.id === user.tenantId);
  return {
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone ?? '', roleName: roleName(user.roleId) },
    tenant: tenant
      ? { id: tenant.id, name: tenant.name, vertical: tenant.vertical, plan: tenant.plan, status: tenant.status, currency: tenant.currency }
      : null,
    permissions: permissionsOf(user.roleId),
    expiresAt,
    serverTime: Date.now(),
  };
}

authRoutes.post('/login', rateLimit(config.loginRateLimit, 60_000), (req, res) => {
  const { email, password } = req.body ?? {};
  const portal = portalOf(req.body?.portal);
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    throw badRequest('Enter your email and password.');
  }
  const user = store.db.users.find((u) => u.email === email.trim().toLowerCase() && u.portal === portal);
  const now = Date.now();
  if (user?.lockedUntil && user.lockedUntil > now) {
    const minutes = Math.ceil((user.lockedUntil - now) / 60_000);
    throw new HttpError(429, `Too many wrong passwords. Try again in ${minutes} minute(s).`);
  }
  const correct = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !correct) {
    if (user) {
      store.mutate(() => {
        user.failedLogins += 1;
        if (user.failedLogins >= config.maxFailedLogins) {
          user.lockedUntil = now + config.lockoutMs;
          user.failedLogins = 0;
          audit(user, 'locked', 'account', 'Too many wrong passwords');
        }
      });
    }
    throw unauthorized('Email or password is incorrect.');
  }
  if (user.status !== 'active') throw unauthorized('This account is disabled. Ask your administrator.');
  const tenant = store.db.tenants.find((t) => t.id === user.tenantId);
  if (portal === 'workspace' && (!tenant || tenant.status === 'suspended')) {
    throw unauthorized('This company account is suspended. Contact support.');
  }

  // Replace any session this browser already holds.
  endSession(req, res, portal);
  const session = startSession(req, res, user);
  store.mutate(() => {
    user.failedLogins = 0;
    user.lockedUntil = undefined;
    user.lastLoginAt = new Date().toISOString();
    audit(user, 'signed in', 'session');
  });
  res.json(sessionPayload(user, session.expiresAt));
});

authRoutes.get('/session', (req: Request, res) => {
  const portal = portalOf(req.query.portal);
  const session = findSession(req, portal);
  const user = session && store.db.users.find((u) => u.id === session.userId && u.status === 'active');
  const tenant = user && store.db.tenants.find((t) => t.id === user.tenantId);
  if (!session || !user || tenant?.status === 'suspended') throw unauthorized('Not signed in.');
  res.json(sessionPayload(user, session.expiresAt));
});

authRoutes.post('/logout', (req, res) => {
  endSession(req, res, portalOf(req.body?.portal));
  res.json({ ok: true });
});

authRoutes.post('/password', rateLimit(10, 60_000), (req, res, next) => {
  requireSession(portalOf(req.body?.portal))(req, res, next);
}, (req, res) => {
  const { current, password } = req.body ?? {};
  const { user, session } = req.auth!;
  if (typeof current !== 'string' || !verifyPassword(current, user.passwordHash)) {
    throw badRequest('Current password is incorrect.', { current: 'Current password is incorrect.' });
  }
  assertStrongPassword(password);
  store.mutate(() => {
    user.passwordHash = hashPassword(password);
    audit(user, 'changed password', 'account');
  });
  // Sign out every other device.
  revokeSessions((s) => s.userId === user.id && s.id !== session.id);
  res.json({ ok: true });
});
