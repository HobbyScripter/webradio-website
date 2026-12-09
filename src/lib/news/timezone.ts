/**
 * Europe/Berlin ↔ UTC conversion for scheduled news.
 *
 * Editors enter a German wall-clock time (`<input type="datetime-local">` sends
 * `YYYY-MM-DDTHH:mm`). It is stored as a UTC instant, so summer time (CEST,
 * UTC+2) and winter time (CET, UTC+1) are handled by the time zone database and
 * never by a fixed offset.
 *
 * Two special cases exist in every DST change:
 *
 *   - a **gap** (spring forward, e.g. 31.03.2024 02:30 does not exist),
 *   - an **overlap** (autumn back, e.g. 27.10.2024 02:30 exists twice).
 *
 * A gap is rejected with a message that names the problem: silently moving the
 * publication an hour would hide a typo. An overlap is accepted with the first
 * occurrence (Temporal's `compatible` disambiguation, the same choice a calendar
 * application makes) and flagged, so the caller can mention it.
 */
import 'temporal-polyfill/global';

export const NEWS_TIME_ZONE = 'Europe/Berlin';

/** `YYYY-MM-DDTHH:mm`, the exact value a `datetime-local` input submits. */
const LOCAL_INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export type LocalDateTimeResult =
  | { ok: true; instant: Temporal.Instant; ambiguous: boolean }
  | { ok: false; error: string };

/**
 * Convert a German wall-clock value to an instant.
 *
 * The input must come from a `datetime-local` field. Seconds and milliseconds
 * are always zero; a publication time is planned to the minute.
 */
export function berlinLocalToInstant(value: string): LocalDateTimeResult {
  const match = LOCAL_INPUT_PATTERN.exec(value.trim());
  if (!match) {
    return { ok: false, error: 'Bitte Datum und Uhrzeit im Format JJJJ-MM-TT HH:MM angeben.' };
  }

  const [, year, month, day, hour, minute] = match;
  let plain: Temporal.PlainDateTime;
  try {
    // `reject` (not the default `constrain`): 30 February must not silently
    // become 28 February, and 24:00 must not become 23:59.
    plain = Temporal.PlainDateTime.from(
      {
        year: Number(year),
        month: Number(month),
        day: Number(day),
        hour: Number(hour),
        minute: Number(minute),
      },
      { overflow: 'reject' },
    );
  } catch {
    return { ok: false, error: 'Dieses Datum gibt es nicht. Bitte prüfe den Kalendertag.' };
  }

  try {
    const zoned = plain.toZonedDateTime(NEWS_TIME_ZONE, { disambiguation: 'compatible' });

    // A gap returns a different wall-clock time; the entered time never existed.
    if (!zoned.toPlainDateTime().equals(plain)) {
      return {
        ok: false,
        error:
          'Diese Uhrzeit gibt es am Tag der Zeitumstellung nicht. Bitte wähle eine andere Uhrzeit.',
      };
    }

    const earlier = plain.toZonedDateTime(NEWS_TIME_ZONE, { disambiguation: 'earlier' });
    const later = plain.toZonedDateTime(NEWS_TIME_ZONE, { disambiguation: 'later' });

    return {
      ok: true,
      instant: zoned.toInstant(),
      ambiguous: Temporal.Instant.compare(earlier.toInstant(), later.toInstant()) !== 0,
    };
  } catch {
    return { ok: false, error: 'Die Uhrzeit konnte nicht umgerechnet werden.' };
  }
}

/**
 * Inverse of `berlinLocalToInstant`, for prefilling the edit form. Returns
 * `''` for a missing value so the input stays empty.
 */
export function instantToBerlinLocalInput(
  instant: Temporal.Instant | string | null | undefined,
): string {
  if (!instant) {
    return '';
  }
  try {
    const value = typeof instant === 'string' ? Temporal.Instant.from(instant) : instant;
    const zoned = value.toZonedDateTimeISO(NEWS_TIME_ZONE);
    const pad = (input: number) => String(input).padStart(2, '0');
    return `${String(zoned.year).padStart(4, '0')}-${pad(zoned.month)}-${pad(zoned.day)}T${pad(
      zoned.hour,
    )}:${pad(zoned.minute)}`;
  } catch {
    return '';
  }
}

/** `null` when the value is missing or unreadable; empty string is no value. */
export function parseOptionalBerlinInstant(value: string): LocalDateTimeResult | null {
  if (value.trim() === '') {
    return null;
  }
  return berlinLocalToInstant(value);
}

/** True when the instant is strictly in the future of `now`. */
export function isFutureInstant(instant: Temporal.Instant, now: Temporal.Instant): boolean {
  return Temporal.Instant.compare(instant, now) > 0;
}

/** Read `Temporal.Now.instant()` once per operation, never per field. */
export function nowInstant(): Temporal.Instant {
  return Temporal.Now.instant();
}
