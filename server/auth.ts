import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { PermissionKey, PublicUser } from '../src/shared/types.ts';
import { hasPermission } from '../src/shared/permissions.ts';
import { readDb, withDbLock } from './db.ts';

export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS).toISOString();

  await withDbLock(async (db) => {
    const nowIso = now.toISOString();
    db.sessions = db.sessions.filter((s) => s.expiresAt > nowIso);
    db.sessions.push({
      tokenHash,
      userId,
      createdAt: nowIso,
      expiresAt,
    });
  });

  return token;
}

export async function revokeSession(token: string): Promise<void> {
  const tokenHash = hashSessionToken(token);
  await withDbLock(async (db) => {
    db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
  });
}

export function toPublicUser(user: {
  id: string;
  name: string;
  email: string;
  phone?: string;
  defaultAddress?: string;
  role: PublicUser['role'];
  permissions: PermissionKey[];
  preferredLanguage: PublicUser['preferredLanguage'];
  active: boolean;
  createdAt: string;
}): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    defaultAddress: user.defaultAddress,
    role: user.role,
    permissions: user.permissions,
    preferredLanguage: user.preferredLanguage,
    active: user.active,
    createdAt: user.createdAt,
  };
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

export interface AuthedRequest extends Request {
  authUser?: PublicUser;
  authToken?: string;
}

export async function attachOptionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      next();
      return;
    }
    const tokenHash = hashSessionToken(token);
    const db = await readDb();
    const nowIso = new Date().toISOString();
    const session = db.sessions.find((s) => s.tokenHash === tokenHash && s.expiresAt > nowIso);
    if (!session) {
      next();
      return;
    }
    const user = db.users.find((u) => u.id === session.userId && u.active);
    if (user) {
      req.authUser = toPublicUser(user);
      req.authToken = token;
    }
    next();
  } catch {
    next();
  }
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  await attachOptionalAuth(req, res, () => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    next();
  });
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!hasPermission(req.authUser, permission)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

export function requireStaff(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role === 'customer') {
    res.status(403).json({ error: 'Staff access required.' });
    return;
  }
  next();
}
