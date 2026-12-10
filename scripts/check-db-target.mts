#!/usr/bin/env node
/**
 * Verifies the database a migration would touch.
 *
 *   node scripts/check-db-target.mts              check against the environment
 *   node scripts/check-db-target.mts --fingerprint  print target and fingerprint
 *
 * Expected values (set them for the environment, never as secrets):
 *   DB_EXPECT_FINGERPRINT   required; from `--fingerprint` of the intended DB
 *   DB_EXPECT_HOST          optional; e.g. db.prisma.io
 *   DB_EXPECT_DATABASE      optional; e.g. webradio-preview
 *
 * Exit codes: 0 match, 1 mismatch or missing expectation, 2 no connection.
 * The URL, the user and the password are never printed.
 */
import 'dotenv/config';
import { DatabaseConfigError, resolveCliDatabaseUrl } from '../src/lib/db-connection.ts';
import {
  parseDatabaseTarget,
  shortFingerprint,
  verifyDatabaseTarget,
} from '../src/lib/db-target.ts';

const args = new Set(process.argv.slice(2));

function fail(message: string, code = 1): never {
  console.error(`✖ ${message}`);
  process.exit(code);
}

let connection;
try {
  connection = resolveCliDatabaseUrl();
} catch (error) {
  if (error instanceof DatabaseConfigError) {
    fail(error.message, 2);
  }
  throw error;
}

let target;
try {
  target = parseDatabaseTarget(connection.url);
} catch (error) {
  fail(error instanceof Error ? error.message : 'Die Zielverbindung ist ungültig.', 2);
}

console.error(`→ Ziel: ${target.hostname} / ${target.database} (${connection.source})`);

if (args.has('--export')) {
  // Shell-friendly for CI: `node scripts/check-db-target.mts --export >> $GITHUB_ENV`
  console.log(`DB_EXPECT_FINGERPRINT=${target.fingerprint}`);
  console.log(`DB_EXPECT_HOST=${target.hostname}`);
  process.exit(0);
}

if (args.has('--fingerprint')) {
  console.log(
    JSON.stringify(
      {
        hostname: target.hostname,
        database: target.database,
        fingerprint: target.fingerprint,
        shortFingerprint: shortFingerprint(target.fingerprint),
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

const expectedFingerprint = process.env['DB_EXPECT_FINGERPRINT']?.trim() ?? '';
if (expectedFingerprint === '') {
  fail(
    'DB_EXPECT_FINGERPRINT fehlt. Vor einer Migration das Ziel mit ' +
      '`node scripts/check-db-target.mts --fingerprint` ermitteln und den Wert ' +
      'in der Umgebung setzen.',
  );
}

const result = verifyDatabaseTarget(target, {
  fingerprint: expectedFingerprint,
  ...(process.env['DB_EXPECT_HOST']?.trim()
    ? { hostname: process.env['DB_EXPECT_HOST'].trim() }
    : {}),
  ...(process.env['DB_EXPECT_DATABASE']?.trim()
    ? { database: process.env['DB_EXPECT_DATABASE'].trim() }
    : {}),
});

if (!result.ok) {
  fail(
    `Das Ziel passt nicht zur Erwartung (${result.mismatches.join(', ')}). ` +
      'Es wurde nichts migriert.',
  );
}

console.error('✔ Ziel stimmt mit der Erwartung überein.');
