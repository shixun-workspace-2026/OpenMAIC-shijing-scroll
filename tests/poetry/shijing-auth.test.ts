import { describe, expect, it } from 'vitest';
import {
  clearSessionCookieHeader,
  hashPassword,
  hashSessionToken,
  loginCredentialsSchema,
  normalizeUsername,
  ownerIdForUser,
  readCookieFromHeaders,
  registerCredentialsSchema,
  sessionCookieHeader,
  SHIJING_SESSION_COOKIE,
  shijingSessionAuthMethod,
  verifyPassword,
} from '@/lib/server/shijing-auth';

describe('shijing account auth helpers and OwnerAuthMethod', () => {
  it('hashes and verifies passwords with unique random salts', () => {
    const h1 = hashPassword('spring-dawn-2026');
    const h2 = hashPassword('spring-dawn-2026');
    expect(h1).not.toBe(h2);
    expect(verifyPassword('spring-dawn-2026', h1)).toBe(true);
    expect(verifyPassword('spring-dawn-2026', h2)).toBe(true);
    expect(verifyPassword('wrong-password', h1)).toBe(false);
    expect(verifyPassword('spring-dawn-2026', 'malformed')).toBe(false);
  });

  it('validates registration and login payloads cleanly', () => {
    expect(
      registerCredentialsSchema.safeParse({
        username: '青衫客_01',
        password: 'password123',
        displayName: '青衫客',
      }).success,
    ).toBe(true);

    expect(
      registerCredentialsSchema.safeParse({
        username: 'a',
        password: 'password123',
      }).success,
    ).toBe(false);

    expect(
      registerCredentialsSchema.safeParse({
        username: 'bad user!',
        password: 'password123',
      }).success,
    ).toBe(false);

    expect(
      registerCredentialsSchema.safeParse({
        username: 'scholar',
        password: '123',
      }).success,
    ).toBe(false);

    expect(
      loginCredentialsSchema.safeParse({ username: 'scholar', password: 'secret' }).success,
    ).toBe(true);
    expect(normalizeUsername('  LiBai  ')).toBe('libai');
  });

  it('formats HttpOnly session cookies and resolves owner descriptions', async () => {
    const token = 'a'.repeat(64);
    const cookieHeader = sessionCookieHeader(token);
    expect(cookieHeader).toContain(`${SHIJING_SESSION_COOKIE}=${token}`);
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Lax');

    const cleared = clearSessionCookieHeader();
    expect(cleared).toContain(`${SHIJING_SESSION_COOKIE}=;`);
    expect(cleared).toContain('Max-Age=0');

    const headers = new Headers({ cookie: `other=1; ${SHIJING_SESSION_COOKIE}=${token}` });
    expect(readCookieFromHeaders(headers, SHIJING_SESSION_COOKIE)).toBe(token);
    expect(hashSessionToken(token)).toHaveLength(64);

    // Without session cookie, falls back cleanly to anonymous guest mode
    const noCookieResult = await shijingSessionAuthMethod.authenticate({
      headers: new Headers(),
    });
    expect(noCookieResult).toEqual({ status: 'not-applicable' });

    // Recognizes user:<id> owners for OpenMAIC's claim/ownership subsystem
    const desc = shijingSessionAuthMethod.describeStoredOwner?.(ownerIdForUser('u123'));
    expect(desc?.kind).toBe('user');
    expect(desc?.roles?.has('course:publish')).toBe(true);
    expect(shijingSessionAuthMethod.describeStoredOwner?.('anon:1234')).toBeUndefined();
  });
});
