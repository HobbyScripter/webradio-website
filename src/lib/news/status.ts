/**
 * News lifecycle (Phase 3 editorial workflow):
 *
 *   DRAFT -> IN_REVIEW -> APPROVED -> SCHEDULED/PUBLISHED -> ARCHIVED
 *
 * Two separate rules exist on purpose:
 *
 *   1. **Status** records the editorial state. It changes only through the
 *      allowlist in `NEWS_TRANSITIONS` and the service layer, which also checks
 *      the permission named in `NEWS_ACTION_PERMISSIONS`.
 *   2. **Visibility** is derived from status **and** timestamps. A due
 *      `SCHEDULED` article is visible even when the cron run that flips it to
 *      `PUBLISHED` has not happened yet, and a `PUBLISHED` article disappears
 *      when `unpublishAt` has passed, even when the archival run is late.
 *
 * Existing rows keep their persisted status. Legacy `DRAFT` rows simply need
 * to pass the review before they can be published.
 */
import { RuleError } from '../rule-error';
import type { PermissionKey } from '../permissions';

export const NEWS_STATUSES = [
  'DRAFT',
  'IN_REVIEW',
  'APPROVED',
  'SCHEDULED',
  'PUBLISHED',
  'ARCHIVED',
] as const;
export type NewsStatusValue = (typeof NEWS_STATUSES)[number];

export const NEWS_CONTENT_FORMATS = ['PLAIN', 'MARKDOWN'] as const;
export type NewsContentFormatValue = (typeof NEWS_CONTENT_FORMATS)[number];

export const NEWS_COVER_ALIGNMENTS = ['WIDE', 'SQUARE', 'PORTRAIT', 'FULL'] as const;
export type NewsCoverAlignmentValue = (typeof NEWS_COVER_ALIGNMENTS)[number];

/** Editorial action; the concrete command names the target status. */
export type NewsAction =
  | 'submit'
  | 'withdraw'
  | 'approve'
  | 'request_changes'
  | 'publish'
  | 'schedule'
  | 'cancel_schedule'
  | 'archive'
  | 'restore';

export const NEWS_ACTIONS: readonly NewsAction[] = [
  'submit',
  'withdraw',
  'approve',
  'request_changes',
  'publish',
  'schedule',
  'cancel_schedule',
  'archive',
  'restore',
];

type Transition = {
  from: readonly NewsStatusValue[];
  to: NewsStatusValue;
  label: string;
};

export const NEWS_TRANSITIONS: Record<NewsAction, Transition> = {
  // Author submits a draft to the review queue.
  submit: {
    from: ['DRAFT'],
    to: 'IN_REVIEW',
    label: 'Zur Prüfung einreichen',
  },
  // Author or reviewer takes a submission back to draft editing.
  withdraw: {
    from: ['IN_REVIEW'],
    to: 'DRAFT',
    label: 'Zurückziehen',
  },
  // Reviewer approves the article; publication is a separate, separate right.
  approve: {
    from: ['IN_REVIEW'],
    to: 'APPROVED',
    label: 'Freigeben',
  },
  // Reviewer requests changes or withdraws an approval with a mandatory reason.
  request_changes: {
    from: ['IN_REVIEW', 'APPROVED'],
    to: 'DRAFT',
    label: 'Änderungen anfordern',
  },
  // Immediate publication of an approved (or already scheduled) article.
  publish: {
    from: ['APPROVED', 'SCHEDULED'],
    to: 'PUBLISHED',
    label: 'Sofort veröffentlichen',
  },
  // Plan a future publication of an approved article; a scheduled plan can move.
  schedule: {
    from: ['APPROVED', 'SCHEDULED'],
    to: 'SCHEDULED',
    label: 'Veröffentlichung planen',
  },
  // Drop a planned publication; the approved article remains approved.
  cancel_schedule: {
    from: ['SCHEDULED'],
    to: 'APPROVED',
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

/** Permission required for each workflow action. */
export const NEWS_ACTION_PERMISSIONS: Record<NewsAction, PermissionKey> = {
  submit: 'news.submit',
  withdraw: 'news.submit',
  approve: 'news.review',
  request_changes: 'news.review',
  publish: 'news.publish',
  schedule: 'news.publish',
  cancel_schedule: 'news.publish',
  archive: 'news.archive',
  restore: 'news.publish',
};

/** True when `action` may start from `status`. */
export function canTransition(status: NewsStatusValue, action: NewsAction): boolean {
  return NEWS_TRANSITIONS[action].from.includes(status);
}

/** Human-readable status for the admin panel. */
export const NEWS_STATUS_LABELS: Record<NewsStatusValue, string> = {
  DRAFT: 'Entwurf',
  IN_REVIEW: 'In Prüfung',
  APPROVED: 'Freigegeben',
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
 * Only `SCHEDULED` and `PUBLISHED` can ever be visible; drafts, articles in
 * review, approved-but-unpublished articles and archived articles are hidden.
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
  if (fields.status === 'IN_REVIEW') {
    return 'In Prüfung: nicht öffentlich sichtbar.';
  }
  if (fields.status === 'APPROVED') {
    return 'Freigegeben, aber noch nicht veröffentlicht.';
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
