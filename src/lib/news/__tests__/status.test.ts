/**
 * @jest-environment node
 *
 * Status transitions and the public visibility rule. These are the two places
 * where a mistake would either hide a published article or leak a draft.
 */
import {
  NEWS_TRANSITIONS,
  canTransition,
  isPubliclyVisibleAt,
  mirrorIsPublished,
  publicStartInstant,
  transitionError,
  visibilityHint,
  type NewsStatusValue,
} from '../status';

const NOW = Temporal.Instant.from('2026-12-09T12:00:00Z');

function fields(overrides: {
  status: NewsStatusValue;
  publishedAt?: string | null;
  scheduledPublishAt?: string | null;
  unpublishAt?: string | null;
}) {
  return {
    status: overrides.status,
    publishedAt: overrides.publishedAt ? Temporal.Instant.from(overrides.publishedAt) : null,
    scheduledPublishAt: overrides.scheduledPublishAt
      ? Temporal.Instant.from(overrides.scheduledPublishAt)
      : null,
    unpublishAt: overrides.unpublishAt ? Temporal.Instant.from(overrides.unpublishAt) : null,
  };
}

describe('transition allowlist', () => {
  it('walks the editorial workflow DRAFT → IN_REVIEW → APPROVED → PUBLISHED → ARCHIVED', () => {
    expect(canTransition('DRAFT', 'submit')).toBe(true);
    expect(canTransition('IN_REVIEW', 'approve')).toBe(true);
    expect(canTransition('APPROVED', 'publish')).toBe(true);
    expect(canTransition('PUBLISHED', 'archive')).toBe(true);

    expect(NEWS_TRANSITIONS.submit.to).toBe('IN_REVIEW');
    expect(NEWS_TRANSITIONS.approve.to).toBe('APPROVED');
    expect(NEWS_TRANSITIONS.publish.to).toBe('PUBLISHED');
    expect(NEWS_TRANSITIONS.archive.to).toBe('ARCHIVED');
  });

  it('never publishes an unapproved draft, in-review or approved article directly', () => {
    expect(canTransition('DRAFT', 'publish')).toBe(false);
    expect(canTransition('IN_REVIEW', 'publish')).toBe(false);
    expect(canTransition('APPROVED', 'publish')).toBe(true);
    expect(canTransition('SCHEDULED', 'publish')).toBe(true);
  });

  it('supports withdrawal and requesting changes with a return to draft', () => {
    expect(canTransition('IN_REVIEW', 'withdraw')).toBe(true);
    expect(canTransition('DRAFT', 'withdraw')).toBe(false);
    expect(canTransition('IN_REVIEW', 'request_changes')).toBe(true);
    expect(canTransition('APPROVED', 'request_changes')).toBe(true);
    expect(canTransition('PUBLISHED', 'request_changes')).toBe(false);
    expect(canTransition('SCHEDULED', 'request_changes')).toBe(false);
    expect(NEWS_TRANSITIONS.request_changes.to).toBe('DRAFT');
  });

  it('submits and approves only from the right review states', () => {
    expect(canTransition('DRAFT', 'submit')).toBe(true);
    expect(canTransition('APPROVED', 'submit')).toBe(false);
    expect(canTransition('PUBLISHED', 'submit')).toBe(false);
    expect(canTransition('IN_REVIEW', 'approve')).toBe(true);
    expect(canTransition('DRAFT', 'approve')).toBe(false);
    expect(canTransition('APPROVED', 'approve')).toBe(false);
  });

  it('does not publish an already published article again', () => {
    expect(canTransition('PUBLISHED', 'publish')).toBe(false);
  });

  it('schedules only an approved article or an existing plan', () => {
    expect(canTransition('APPROVED', 'schedule')).toBe(true);
    expect(canTransition('SCHEDULED', 'schedule')).toBe(true);
    expect(canTransition('DRAFT', 'schedule')).toBe(false);
    expect(canTransition('IN_REVIEW', 'schedule')).toBe(false);
    expect(canTransition('PUBLISHED', 'schedule')).toBe(false);
    expect(canTransition('ARCHIVED', 'schedule')).toBe(false);
  });

  it('cancels only a plan and returns to APPROVED', () => {
    expect(canTransition('SCHEDULED', 'cancel_schedule')).toBe(true);
    expect(canTransition('DRAFT', 'cancel_schedule')).toBe(false);
    expect(canTransition('PUBLISHED', 'cancel_schedule')).toBe(false);
    expect(NEWS_TRANSITIONS.cancel_schedule.to).toBe('APPROVED');
  });

  it('archives only a published article', () => {
    expect(canTransition('PUBLISHED', 'archive')).toBe(true);
    expect(canTransition('DRAFT', 'archive')).toBe(false);
    expect(canTransition('SCHEDULED', 'archive')).toBe(false);
    expect(canTransition('ARCHIVED', 'archive')).toBe(false);
  });

  it('restores only an archived article', () => {
    expect(canTransition('ARCHIVED', 'restore')).toBe(true);
    expect(canTransition('PUBLISHED', 'restore')).toBe(false);
  });

  it('never targets DRAFT from a publish action', () => {
    expect(NEWS_TRANSITIONS.publish.to).toBe('PUBLISHED');
    expect(NEWS_TRANSITIONS.request_changes.to).toBe('DRAFT');
  });

  it('rejects every action that the allowlist does not cover', () => {
    const actions = [
      'submit',
      'withdraw',
      'approve',
      'request_changes',
      'publish',
      'schedule',
      'cancel_schedule',
      'archive',
      'restore',
    ] as const;
    const statuses: NewsStatusValue[] = [
      'DRAFT',
      'IN_REVIEW',
      'APPROVED',
      'SCHEDULED',
      'PUBLISHED',
      'ARCHIVED',
    ];

    for (const status of statuses) {
      for (const action of actions) {
        const allowed = NEWS_TRANSITIONS[action].from.includes(status);
        expect(canTransition(status, action)).toBe(allowed);
      }
    }

    // The rejected combinations the editor must not offer.
    expect(canTransition('PUBLISHED', 'schedule')).toBe(false);
    expect(canTransition('ARCHIVED', 'schedule')).toBe(false);
    expect(canTransition('PUBLISHED', 'cancel_schedule')).toBe(false);
    expect(canTransition('DRAFT', 'publish')).toBe(false);
    expect(canTransition('IN_REVIEW', 'publish')).toBe(false);
  });

  it('builds an operator-readable rejection', () => {
    const error = transitionError('PUBLISHED', 'schedule');
    expect(error.message).toContain('Veröffentlichung planen');
    expect(error.message).toContain('Veröffentlicht');
  });
});

describe('mirrorIsPublished', () => {
  it('is true only for the two publication statuses', () => {
    expect(mirrorIsPublished('SCHEDULED')).toBe(true);
    expect(mirrorIsPublished('PUBLISHED')).toBe(true);
    expect(mirrorIsPublished('DRAFT')).toBe(false);
    expect(mirrorIsPublished('IN_REVIEW')).toBe(false);
    expect(mirrorIsPublished('APPROVED')).toBe(false);
    expect(mirrorIsPublished('ARCHIVED')).toBe(false);
  });
});

describe('new workflow statuses are never public', () => {
  it('hides IN_REVIEW and APPROVED even with publication timestamps', () => {
    for (const status of ['IN_REVIEW', 'APPROVED'] as const) {
      expect(
        isPubliclyVisibleAt(
          fields({
            status,
            publishedAt: '2026-12-01T10:00:00Z',
            scheduledPublishAt: '2026-12-01T10:00:00Z',
          }),
          NOW,
        ),
      ).toBe(false);
    }
    expect(visibilityHint(fields({ status: 'IN_REVIEW' }), NOW)).toContain('Prüfung');
    expect(visibilityHint(fields({ status: 'APPROVED' }), NOW)).toContain('Freigegeben');
  });
});

describe('publicStartInstant', () => {
  it('uses the plan for a scheduled article and the history for a published one', () => {
    expect(
      publicStartInstant(
        fields({ status: 'SCHEDULED', scheduledPublishAt: '2026-12-31T17:00:00Z' }),
      )?.toString(),
    ).toBe('2026-12-31T17:00:00Z');
    expect(
      publicStartInstant(fields({ status: 'PUBLISHED', publishedAt: '2026-01-01T10:00:00Z' }))
        ?.toString(),
    ).toBe('2026-01-01T10:00:00Z');
  });

  it('is null for a draft and an archived article', () => {
    expect(publicStartInstant(fields({ status: 'DRAFT' }))).toBeNull();
    expect(
      publicStartInstant(fields({ status: 'ARCHIVED', publishedAt: '2026-01-01T10:00:00Z' })),
    ).toBeNull();
  });
});

describe('isPubliclyVisibleAt', () => {
  it('shows a published article whose start has passed', () => {
    expect(
      isPubliclyVisibleAt(
        fields({ status: 'PUBLISHED', publishedAt: '2026-12-01T10:00:00Z' }),
        NOW,
      ),
    ).toBe(true);
  });

  it('hides a published article whose start is in the future', () => {
    expect(
      isPubliclyVisibleAt(
        fields({ status: 'PUBLISHED', publishedAt: '2026-12-10T10:00:00Z' }),
        NOW,
      ),
    ).toBe(false);
  });

  it('shows a due scheduled article even before the status job ran', () => {
    expect(
      isPubliclyVisibleAt(
        fields({ status: 'SCHEDULED', scheduledPublishAt: '2026-12-09T11:59:00Z' }),
        NOW,
      ),
    ).toBe(true);
  });

  it('hides a scheduled article before its time', () => {
    expect(
      isPubliclyVisibleAt(
        fields({ status: 'SCHEDULED', scheduledPublishAt: '2026-12-09T12:01:00Z' }),
        NOW,
      ),
    ).toBe(false);
  });

  it('hides an article whose end has passed, even when the status is still PUBLISHED', () => {
    expect(
      isPubliclyVisibleAt(
        fields({
          status: 'PUBLISHED',
          publishedAt: '2026-12-01T10:00:00Z',
          unpublishAt: '2026-12-09T11:00:00Z',
        }),
        NOW,
      ),
    ).toBe(false);
  });

  it('shows an article whose end is still in the future', () => {
    expect(
      isPubliclyVisibleAt(
        fields({
          status: 'PUBLISHED',
          publishedAt: '2026-12-01T10:00:00Z',
          unpublishAt: '2026-12-09T13:00:00Z',
        }),
        NOW,
      ),
    ).toBe(true);
  });

  it('hides drafts and archived articles regardless of dates', () => {
    expect(
      isPubliclyVisibleAt(
        fields({ status: 'DRAFT', publishedAt: '2026-12-01T10:00:00Z' }),
        NOW,
      ),
    ).toBe(false);
    expect(
      isPubliclyVisibleAt(
        fields({ status: 'ARCHIVED', publishedAt: '2026-12-01T10:00:00Z' }),
        NOW,
      ),
    ).toBe(false);
  });

  it('hides a scheduled article without a plan', () => {
    expect(isPubliclyVisibleAt(fields({ status: 'SCHEDULED' }), NOW)).toBe(false);
  });
});

describe('visibilityHint', () => {
  it('explains each invisible state', () => {
    expect(visibilityHint(fields({ status: 'DRAFT' }), NOW)).toContain('Entwurf');
    expect(visibilityHint(fields({ status: 'ARCHIVED' }), NOW)).toContain('Archiviert');
    expect(
      visibilityHint(
        fields({ status: 'SCHEDULED', scheduledPublishAt: '2026-12-10T10:00:00Z' }),
        NOW,
      ),
    ).toContain('Zukunft');
    expect(
      visibilityHint(
        fields({
          status: 'PUBLISHED',
          publishedAt: '2026-12-01T10:00:00Z',
          unpublishAt: '2026-12-02T10:00:00Z',
        }),
        NOW,
      ),
    ).toContain('abgelaufen');
  });

  it('is null for a visible article', () => {
    expect(
      visibilityHint(fields({ status: 'PUBLISHED', publishedAt: '2026-12-01T10:00:00Z' }), NOW),
    ).toBeNull();
  });
});
