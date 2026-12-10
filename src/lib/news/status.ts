/**
 * News lifecycle: statuses, allowed transitions and public visibility.
 *
 * Two separate rules exist on purpose:
 *
 *   1. **Status** (`DRAFT`, `SCHEDULED`, `PUBLISHED`, `ARCHIVED`) records the
 *      editorial decision. Only the service layer changes it, through the
 *      allowlist in `NEWS_TRANSITIONS`.
 *   2. **Visibility** is derived from status **and** the timestamps. A due
 *      `SCHEDULED` article is visible even when the cron run that flips it to
 *      `PUBLISHED` has not happened yet, and a `PUBLISHED` article disappears
 *      when `unpublishAt` has passed, even when the archival run is late.
 *
 * The pure functions here are unit-tested; they contain no database access.
 */
import { RuleError } from '../rule-error';

export const NEWS_STATUSES = ['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'] as const;
export type NewsStatusValue = (typeof NEWS_STATUSES)[number];

export const NEWS_CONTENT_FORMATS = ['PLAIN', 'MARKDOWN'] as const;
export type NewsContentFormatValue = (typeof NEWS_CONTENT_FORMATS)[number];

export const NEWS_COVER_ALIGNMENTS = ['WIDE', 'SQUARE', 'PORTRAIT', 'FULL'] as const;
export type NewsCoverAlignmentValue = (typeof NEWS_COVER_ALIGNMENTS)[number];

/** Editorial action; the concrete command names the target status. */
export type NewsAction =
  | 'publish'
  | 'schedule'
  | 'cancel_schedule'
  | 'archive'
  | 'restore';

type Transition = {
  from: readonly NewsStatusValue[];
  to: NewsStatusValue;
  label: string;
};

export const NEWS_TRANSITIONS: Record<NewsAction, Transition> = {
  // Immediate publication. Allowed from a draft, an existing scheduled plan
  // ("vorziehen") and an archived article ("kontrolliert wieder veröffentlichen").
  publish: {
    from: ['DRAFT', 'SCHEDULED', 'ARCHIVED'],
    to: 'PUBLISHED',
    label: 'Sofort veröffentlichen',
  },
  // Plan a future publication. A scheduled article can be moved ("verschieben").
  schedule: {
    from: ['DRAFT', 'SCHEDULED'],
    to: 'SCHEDULED',
    label: 'Veröffentlichung planen',
  },
  // Drop a planned publication. The article stays as a draft; nothing is lost.
  cancel_schedule: {
    from: ['SCHEDULED'],
    to: 'DRAFT',
    label: 'Veröffentlichung abbrechen',
  },
  // Remove a published article from the public window without deleting it.
  archive: {
    from: ['PUBLISHED'],
    to: 'ARCHIVED',
    label: 'Archivieren',
  },
  // Bring an archived article back into the public window.
  restore: {
    from: ['ARCHIVED'],
    to: 'PUBLISHED',
    label: 'Wieder veröffentlichen',
  },
};

/** True when `action` may start from `status`. */
export function canTransition(status: NewsStatusValue, action: NewsAction): boolean {
  return NEWS_TRANSITIONS[action].from.includes(status);
}

/** Human-readable status for the admin panel. */
export const NEWS_STATUS_LABELS: Record<NewsStatusValue, string> = {
  DRAFT: 'Entwurf',
  SCHEDULED: 'Geplant',
  PUBLISHED: 'Veröffentlicht',
  ARCHIVED: 'Archiviert',
};

/**
 * `isPublished` is a mirror of `status IN (SCHEDULED, PUBLISHED)`. It stays in
 * the contract because older readers filter on it; every write goes through
 * this function so the two can not drift apart.
 */
export function mirrorIsPublished(status: NewsStatusValue): boolean {
  return status === 'SCHEDULED' || status === 'PUBLISHED';
}

/**
 * The instant at which an article starts being public, or null for a draft.
 * `SCHEDULED` uses the plan, `PUBLISHED` uses the recorded first publication.
 * An archived or expired article keeps `publishedAt` as history.
 */
export type VisibilityFields = {
  status: NewsStatusValue;
  publishedAt: Temporal.Instant | null;
  scheduledPublishAt: Temporal.Instant | null;
  unpublishAt: Temporal.Instant | null;
};

export function publicStartInstant(fields: VisibilityFields): Temporal.Instant | null {
  if (fields.status === 'SCHEDULED') {
    return fields.scheduledPublishAt;
  }
  if (fields.status === 'PUBLISHED') {
    return fields.publishedAt ?? fields.scheduledPublishAt;
  }
  return null;
}

/**
 * The public rule, independent of `isPublished`.
 *
 * A scheduled-but-due article is visible; a published article whose end has
 * passed is not. Both cases are handled by the time comparison, so a late cron
 * run can only correct the stored status, never the visible result.
 */
export function isPubliclyVisibleAt(fields: VisibilityFields, now: Temporal.Instant): boolean {
  if (fields.status !== 'SCHEDULED' && fields.status !== 'PUBLISHED') {
    return false;
  }

  const start = publicStartInstant(fields);
  if (!start) {
    return false;
  }
  if (Temporal.Instant.compare(start, now) > 0) {
    return false;
  }
  if (fields.unpublishAt && Temporal.Instant.compare(fields.unpublishAt, now) <= 0) {
    return false;
  }
  return true;
}

/**
 * Why an article is not publicly visible, for the admin panel. Returns null when
 * it is visible.
 */
export function visibilityHint(
  fields: VisibilityFields,
  now: Temporal.Instant,
): string | null {
  if (fields.status === 'DRAFT') {
    return 'Entwurf: nicht öffentlich sichtbar.';
  }
  if (fields.status === 'ARCHIVED') {
    return 'Archiviert: nicht öffentlich sichtbar.';
  }
  if (isPubliclyVisibleAt(fields, now)) {
    return null;
  }
  if (fields.unpublishAt && Temporal.Instant.compare(fields.unpublishAt, now) <= 0) {
    return 'Der Veröffentlichungszeitraum ist abgelaufen.';
  }
  return 'Der Veröffentlichungszeitpunkt liegt in der Zukunft.';
}

/** Used by the transition guards to build a stable, operator-readable error. */
export function transitionError(status: NewsStatusValue, action: NewsAction): RuleError {
  return new RuleError(
    `Aktion „${NEWS_TRANSITIONS[action].label}“ ist im Status „${NEWS_STATUS_LABELS[status]}“ nicht erlaubt.`,
  );
}
