import crypto from 'node:crypto';
import type { AuthSessionState } from '../shared/types.js';
import { getAppSettings, getDb, getMetaSetting, saveAppSettings, setMetaSetting } from './db.js';
import { emitLog } from './logger.js';

const INITIAL_OPERATOR_ID = 'Heaven';
const INITIAL_SALT = '4409426684a8d35cc20c19a86fffa025';
const INITIAL_SCRYPT_HASH =
  '1f6fbd77fe0954c2bb34bd2631c2009dd11e87919a651562efa29603cacc34ea2b2091b21695e560f76539490e38f55cac707f7eb8c0f30a85499aa722b8adeb';

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function ensureInitialOperator(): void {
  const db = getDb();
  const envId = process.env.KXNLY_OPERATOR_ID?.trim();
  const envPassword = process.env.KXNLY_OPERATOR_PASSWORD;

  if (envId && envPassword && envPassword.length > 0) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(envPassword, salt);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (username, password_hash, salt, role, created_at, updated_at)
       VALUES (?, ?, ?, 'operator', ?, ?)
       ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash, salt = excluded.salt, updated_at = excluded.updated_at`
    ).run(envId, hash, salt, now, now);
    return;
  }

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (countRow.cnt === 0) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (username, password_hash, salt, role, created_at, updated_at)
       VALUES (?, ?, ?, 'operator', ?, ?)`
    ).run(INITIAL_OPERATOR_ID, INITIAL_SCRYPT_HASH, INITIAL_SALT, now, now);
  }
}

export function authenticateOperator(
  usernameInput: string,
  passwordInput: string,
  rememberLogin: boolean
): { ok: true; token: string; session: AuthSessionState } | { ok: false; error: string } {
  ensureInitialOperator();
  const db = getDb();
  const username = usernameInput.trim();
  if (!username || !passwordInput) {
    return { ok: false, error: 'Operator ID and password are required.' };
  }

  const user = db
    .prepare('SELECT username, password_hash, salt FROM users WHERE username = ?')
    .get(username) as { username: string; password_hash: string; salt: string } | undefined;

  if (!user) {
    emitLog('warning', 'Auth', `Rejected sign-in attempt for unrecognized ID "${username}".`);
    return { ok: false, error: 'Invalid Operator ID or password.' };
  }

  const computed = hashPassword(passwordInput, user.salt);
  if (!safeEqualHex(computed, user.password_hash)) {
    emitLog('warning', 'Auth', `Failed authentication attempt for operator "${username}".`);
    return { ok: false, error: 'Invalid Operator ID or password.' };
  }

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const ttlMs = rememberLogin ? 7 * 24 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  db.prepare(
    'INSERT INTO sessions (token_hash, username, remember, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(tokenHash, user.username, rememberLogin ? 1 : 0, expiresAt, now.toISOString());

  saveAppSettings({ rememberLogin });
  setMetaSetting('remembered_username', rememberLogin ? user.username : '');

  emitLog('success', 'Auth', `Operator "${user.username}" authenticated via scrypt session.`);

  const settings = getAppSettings();
  return {
    ok: true,
    token,
    session: {
      authenticated: true,
      username: user.username,
      rememberedUsername: rememberLogin ? user.username : null,
      rememberLogin,
      requireAuthOnStartup: settings.requireAuthOnStartup,
      expiresAt,
      token,
    },
  };
}

export function validateSessionToken(token: string | null | undefined): {
  valid: boolean;
  username: string | null;
  remember: boolean;
  expiresAt: string | null;
} {
  if (!token || typeof token !== 'string' || token.length < 32) {
    return { valid: false, username: null, remember: false, expiresAt: null };
  }
  const db = getDb();
  const tokenHash = hashToken(token);
  const row = db
    .prepare('SELECT username, remember, expires_at FROM sessions WHERE token_hash = ?')
    .get(tokenHash) as { username: string; remember: number; expires_at: string } | undefined;

  if (!row) {
    return { valid: false, username: null, remember: false, expiresAt: null };
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return { valid: false, username: null, remember: false, expiresAt: null };
  }
  return {
    valid: true,
    username: row.username,
    remember: row.remember === 1,
    expiresAt: row.expires_at,
  };
}

export function revokeSessionToken(token: string | null | undefined): void {
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
}

export function getPublicSessionBootstrap(token: string | null | undefined): AuthSessionState {
  ensureInitialOperator();
  const settings = getAppSettings();
  const rememberedRaw = getMetaSetting('remembered_username');
  const rememberedUsername =
    settings.rememberLogin && rememberedRaw && rememberedRaw.length > 0 ? rememberedRaw : null;

  const validated = validateSessionToken(token);
  if (validated.valid) {
    return {
      authenticated: true,
      username: validated.username,
      rememberedUsername,
      rememberLogin: settings.rememberLogin,
      requireAuthOnStartup: settings.requireAuthOnStartup,
      expiresAt: validated.expiresAt,
      token: token ?? undefined,
    };
  }

  return {
    authenticated: false,
    username: null,
    rememberedUsername,
    rememberLogin: settings.rememberLogin,
    requireAuthOnStartup: settings.requireAuthOnStartup,
    expiresAt: null,
  };
}

export function updateOperatorPassword(
  username: string,
  currentPassword: string,
  newPassword: string
): { ok: true } | { ok: false; error: string } {
  if (!newPassword || newPassword.length < 4) {
    return { ok: false, error: 'New password must be at least 4 characters.' };
  }
  const db = getDb();
  const user = db
    .prepare('SELECT username, password_hash, salt FROM users WHERE username = ?')
    .get(username) as { username: string; password_hash: string; salt: string } | undefined;

  if (!user) {
    return { ok: false, error: 'Operator account not found.' };
  }

  const currentHash = hashPassword(currentPassword, user.salt);
  if (!safeEqualHex(currentHash, user.password_hash)) {
    return { ok: false, error: 'Current password verification failed.' };
  }

  const nextSalt = crypto.randomBytes(16).toString('hex');
  const nextHash = hashPassword(newPassword, nextSalt);
  db.prepare('UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE username = ?').run(
    nextHash,
    nextSalt,
    new Date().toISOString(),
    username
  );

  emitLog('success', 'Auth', `Password rotated for operator "${username}".`);
  return { ok: true };
}
