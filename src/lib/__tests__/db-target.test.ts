import { describe, it, expect } from '@jest/globals';
import {
  parseDatabaseTarget,
  shortFingerprint,
  verifyDatabaseTarget,
} from '../db-target';

const URL_A = 'postgresql://preview_user:secret@db.prisma.io:5432/webradio_preview?sslmode=require';
const URL_B = 'postgresql://prod_user:secret@db.prisma.io:5432/postgres?sslmode=require';

describe('database target', () => {
  it('reads host and database without exposing the user in the public fields', () => {
    const target = parseDatabaseTarget(URL_A);
    expect(target.hostname).toBe('db.prisma.io');
    expect(target.database).toBe('webradio_preview');
    expect(target.username).toBe('preview_user');
  });

  it('gives different fingerprints for different databases or users', () => {
    const a = parseDatabaseTarget(URL_A);
    const b = parseDatabaseTarget(URL_B);
    expect(a.fingerprint).not.toBe(b.fingerprint);
    expect(a.fingerprint).toHaveLength(64);
    expect(shortFingerprint(a.fingerprint)).toHaveLength(32);
  });

  it('accepts the expected target', () => {
    const target = parseDatabaseTarget(URL_A);
    expect(verifyDatabaseTarget(target, { fingerprint: target.fingerprint })).toEqual({
      ok: true,
    });
  });

  it('rejects a different fingerprint, host or database name', () => {
    const target = parseDatabaseTarget(URL_A);
    const other = parseDatabaseTarget(URL_B);
    expect(verifyDatabaseTarget(target, { fingerprint: other.fingerprint })).toEqual({
      ok: false,
      mismatches: ['Fingerabdruck'],
    });
    expect(
      verifyDatabaseTarget(target, {
        fingerprint: target.fingerprint,
        hostname: 'pooled.db.prisma.io',
      }),
    ).toEqual({ ok: false, mismatches: ['Host'] });
    expect(
      verifyDatabaseTarget(target, {
        fingerprint: target.fingerprint,
        database: 'postgres',
      }),
    ).toEqual({ ok: false, mismatches: ['Datenbankname'] });
  });

  it('rejects a value that is not a PostgreSQL URL', () => {
    expect(() => parseDatabaseTarget('https://example.com/db')).toThrow();
    expect(() => parseDatabaseTarget('postgresql://user:pass@db.prisma.io:5432/')).toThrow();
  });
});
