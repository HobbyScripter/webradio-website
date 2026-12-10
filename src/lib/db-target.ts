/**
 * Database target verification.
 *
 * A migration must only run against the database that was intended. Host and
 * database name are visible in the connection URL, but they are not always
 * unique: Prisma Postgres uses `postgres` as the database name and the same
 * host for every database in a workspace. The credential user differs per
 * database, so the fingerprint covers host, database name and user name.
 *
 * Only the fingerprint and the two public fields are ever printed. The URL,
 * the password and the user are never returned from a log path.
 */
import { createHash } from 'node:crypto';

export type DatabaseTarget = {
  hostname: string;
  database: string;
  /** Not printed anywhere; only used for the fingerprint. */
  username: string;
  fingerprint: string;
};

export type TargetExpectation = {
  fingerprint: string;
  hostname?: string;
  database?: string;
};

export function parseDatabaseTarget(url: string): DatabaseTarget {
  const parsed = new URL(url);
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('Die Verbindung ist keine PostgreSQL-URL.');
  }
  const database = parsed.pathname.replace(/^\/+/, '');
  if (parsed.hostname === '' || database === '') {
    throw new Error('Die Verbindung nennt keinen Host oder keine Datenbank.');
  }
  const username = decodeURIComponent(parsed.username);

  return {
    hostname: parsed.hostname,
    database,
    username,
    fingerprint: createHash('sha256')
      .update(`${parsed.hostname}\n${database}\n${username}`)
      .digest('hex'),
  };
}

/** Short form for logs and for the Vercel environment variable. */
export function shortFingerprint(fingerprint: string): string {
  return fingerprint.slice(0, 32);
}

export function verifyDatabaseTarget(
  target: DatabaseTarget,
  expectation: TargetExpectation,
): { ok: true } | { ok: false; mismatches: string[] } {
  const mismatches: string[] = [];
  if (expectation.fingerprint !== target.fingerprint) {
    mismatches.push('Fingerabdruck');
  }
  if (expectation.hostname !== undefined && expectation.hostname !== target.hostname) {
    mismatches.push('Host');
  }
  if (expectation.database !== undefined && expectation.database !== target.database) {
    mismatches.push('Datenbankname');
  }
  return mismatches.length === 0 ? { ok: true } : { ok: false, mismatches };
}
