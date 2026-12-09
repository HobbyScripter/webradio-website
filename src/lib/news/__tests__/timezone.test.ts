/**
 * @jest-environment node
 *
 * Europe/Berlin conversion for scheduled news. The two DST edge cases are the
 * reason this module exists: a fixed offset would publish an hour early or late
 * twice a year.
 */
import {
  berlinLocalToInstant,
  instantToBerlinLocalInput,
  isFutureInstant,
  parseOptionalBerlinInstant,
} from '../timezone';

function iso(value: string): string {
  const result = berlinLocalToInstant(value);
  if (!result.ok) {
    throw new Error(`unexpected error: ${result.error}`);
  }
  return result.instant.toString();
}

describe('berlinLocalToInstant', () => {
  it('converts a summer time (CEST) value to UTC', () => {
    expect(iso('2026-07-01T18:00')).toBe('2026-07-01T16:00:00Z');
  });

  it('converts a winter time (CET) value to UTC', () => {
    expect(iso('2026-01-15T18:00')).toBe('2026-01-15T17:00:00Z');
  });

  it('handles the New Year article window across the year change', () => {
    expect(iso('2026-12-31T18:00')).toBe('2026-12-31T17:00:00Z');
    expect(iso('2027-01-08T23:59')).toBe('2027-01-08T22:59:00Z');
  });

  it('rejects a wall-clock time that does not exist (spring forward)', () => {
    const result = berlinLocalToInstant('2026-03-29T02:30');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Zeitumstellung/);
    }
  });

  it('accepts the repeated hour in autumn and flags it as ambiguous', () => {
    const result = berlinLocalToInstant('2026-10-25T02:30');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ambiguous).toBe(true);
      // First occurrence: still CEST (UTC+2).
      expect(result.instant.toString()).toBe('2026-10-25T00:30:00Z');
    }
  });

  it('does not flag a normal time as ambiguous', () => {
    const result = berlinLocalToInstant('2026-07-01T18:00');
    expect(result.ok && result.ambiguous).toBe(false);
  });

  it('rejects a malformed value', () => {
    expect(berlinLocalToInstant('31.12.2026 18:00').ok).toBe(false);
    expect(berlinLocalToInstant('2026-12-31').ok).toBe(false);
    expect(berlinLocalToInstant('').ok).toBe(false);
  });

  it('rejects a calendar day that does not exist', () => {
    expect(berlinLocalToInstant('2026-02-30T10:00').ok).toBe(false);
  });

  it('rejects an out-of-range clock time', () => {
    expect(berlinLocalToInstant('2026-07-01T24:00').ok).toBe(false);
  });
});

describe('instantToBerlinLocalInput', () => {
  it('round-trips a summer value', () => {
    const result = berlinLocalToInstant('2026-07-01T18:00');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(instantToBerlinLocalInput(result.instant)).toBe('2026-07-01T18:00');
    }
  });

  it('round-trips a winter value', () => {
    const result = berlinLocalToInstant('2026-01-15T18:00');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(instantToBerlinLocalInput(result.instant)).toBe('2026-01-15T18:00');
    }
  });

  it('accepts an ISO string and returns an empty value for null', () => {
    expect(instantToBerlinLocalInput('2026-07-01T16:00:00Z')).toBe('2026-07-01T18:00');
    expect(instantToBerlinLocalInput(null)).toBe('');
    expect(instantToBerlinLocalInput(undefined)).toBe('');
    expect(instantToBerlinLocalInput('not-a-date')).toBe('');
  });
});

describe('parseOptionalBerlinInstant', () => {
  it('treats an empty string as "no value"', () => {
    expect(parseOptionalBerlinInstant('')).toBeNull();
    expect(parseOptionalBerlinInstant('   ')).toBeNull();
  });

  it('parses a value', () => {
    const result = parseOptionalBerlinInstant('2026-12-31T18:00');
    expect(result?.ok).toBe(true);
  });
});

describe('isFutureInstant', () => {
  it('compares instants', () => {
    const now = Temporal.Instant.from('2026-12-09T12:00:00Z');
    expect(isFutureInstant(Temporal.Instant.from('2026-12-09T12:00:01Z'), now)).toBe(true);
    expect(isFutureInstant(now, now)).toBe(false);
    expect(isFutureInstant(Temporal.Instant.from('2026-12-09T11:59:59Z'), now)).toBe(false);
  });
});
