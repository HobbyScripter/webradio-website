/**
 * Station directory service — Prisma 8 (contract-first ORM).
 *
 * Rules enforced here, not in the UI:
 *   - only `PUBLISHED` stations are read by public queries,
 *   - a submission may be anonymous, but then needs a contact address,
 *   - every moderation decision appends a history row and never deletes one,
 *   - withdrawing hides a station immediately but keeps its history,
 *   - lifting a suspension closes the suspension row instead of deleting it.
 */
import 'temporal-polyfill/global';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import type { Models } from '../../../prisma/contract.d';
import {
  MODERATION_ACTIONS,
  PUBLIC_STATUS,
  instantToIso,
  toAdminStation,
  toPublicStation,
  toUserSubmission,
  type AdminStation,
  type ModerationAction,
  type PublicStation,
  type StationRow,
  type StationStatus,
  type SubmissionRow,
  type UserSubmission,
  type MessageRow,
} from './policy';
import { NotificationService, resolveSubmissionRecipient } from './notification-service';
import { notifySafely } from '@/lib/notifications/service';
import { StreamSecurityService } from './stream-security';

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().max(max).optional(),
  );

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().url().optional(),
);

const optionalEmail = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().email().optional(),
);

export const radioStationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: optionalText(500),
  country: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/)
    .transform((value) => value.toUpperCase()),
  language: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/)
      .transform((value) => value.toLowerCase())
      .optional(),
  ),
  genre: optionalText(50),
  streamUrl: optionalUrl,
  streamFormat: optionalText(50),
  websiteUrl: optionalUrl,
  publicEmail: optionalEmail,
  socialMedia: optionalUrl,
  contactEmail: optionalEmail,
  contactName: optionalText(100),
  submittedAsSelf: z.boolean().optional().default(false),
  type: z.enum(['PIRATE', 'COMMUNITY', 'INTERNET', 'UNKNOWN']).optional(),
});

export type RadioStationInput = z.infer<typeof radioStationSchema>;

/** Rejection surfaced to the UI with a user-readable German message. */
export class StationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StationValidationError';
  }
}

export class StationNotFoundError extends Error {
  constructor() {
    super('Sender nicht gefunden.');
    this.name = 'StationNotFoundError';
  }
}

export class StationForbiddenError extends Error {
  constructor() {
    super('Dieser Sender gehört nicht zu deinem Konto.');
    this.name = 'StationForbiddenError';
  }
}

type SubmissionWithMessages = SubmissionRow & { messages?: MessageRow[] };

export class RadioStationService {
  // ---------------------------------------------------------------- submissions

  /**
   * Create a station and its submission record.
   *
   * `options.userId` is always taken from the validated session by the caller,
   * never from the request body. Without a user id the submission is anonymous
   * and a contact address is mandatory, so the moderation can always answer.
   */
  static async createStation(
    data: unknown,
    options: { userId?: string | null; locale?: string | null } = {},
  ): Promise<{ station: StationRow; submission: SubmissionRow }> {
    const validated = radioStationSchema.parse(data);

    if (!options.userId && !validated.contactEmail) {
      throw new StationValidationError(
        'Für eine Einreichung ohne Benutzerkonto wird eine Kontakt-E-Mail-Adresse benötigt.',
      );
    }

    if (validated.streamUrl) {
      const validation = StreamSecurityService.validateStreamUrl(validated.streamUrl);
      if (!validation.valid) {
        throw new StationValidationError(validation.error ?? 'Ungültige Stream-Adresse');
      }
    }
    if (validated.websiteUrl) {
      const validation = StreamSecurityService.validateOutboundUrl(validated.websiteUrl);
      if (!validation.valid) {
        throw new StationValidationError(validation.error ?? 'Ungültige Website-Adresse');
      }
    }

    const slug = await this.uniqueSlug(validated.name);

    const station = await db.orm.public.RadioStation.create({
      name: validated.name,
      slug,
      description: validated.description ?? null,
      country: validated.country,
      language: validated.language ?? null,
      genre: validated.genre ?? null,
      streamUrl: validated.streamUrl ?? null,
      streamFormat: validated.streamFormat ?? null,
      websiteUrl: validated.websiteUrl ?? null,
      publicEmail: validated.publicEmail ?? null,
      socialMedia: validated.socialMedia ?? null,
      submittedBy: options.userId ?? null,
      submittedAsSelf: validated.submittedAsSelf,
      status: 'SUBMITTED',
      type: validated.type ?? 'UNKNOWN',
    });

    const submission = await db.orm.public.RadioStationSubmission.create({
      stationId: station.id,
      userId: options.userId ?? null,
      contactEmail: validated.contactEmail ?? null,
      contactName: validated.contactName ?? null,
      locale: options.locale ?? null,
      submittedAsSelf: validated.submittedAsSelf,
      status: 'SUBMITTED',
    });

    // A failed notification must never lose the submission.
    try {
      const recipient = await resolveSubmissionRecipient({
        userId: options.userId,
        contactEmail: validated.contactEmail,
        contactName: validated.contactName,
        locale: options.locale,
      });
      if (recipient) {
        await NotificationService.sendSubmissionNotification({
          stationName: station.name,
          recipient,
        });
      }
    } catch (error) {
      console.error(
        '[radio-stations] submission notification failed',
        error instanceof Error ? error.name : 'unknown',
      );
    }

    return { station, submission };
  }

  // ------------------------------------------------------------------- public

  static async getPublicStations(filters?: {
    country?: string;
    language?: string;
    genre?: string;
    type?: string;
    q?: string;
  }): Promise<PublicStation[]> {
    const where: {
      status: typeof PUBLIC_STATUS;
      country?: string;
      language?: string;
      genre?: string;
      type?: Models.public_RadioStation['type'];
    } = { status: PUBLIC_STATUS };

    if (filters?.country) {
      where.country = filters.country.toUpperCase();
    }
    if (filters?.language) {
      where.language = filters.language.toLowerCase();
    }
    if (filters?.genre) {
      where.genre = filters.genre;
    }
    if (filters?.type) {
      where.type = filters.type as Models.public_RadioStation['type'];
    }

    const rows = await db.orm.public.RadioStation.where(where)
      .orderBy((station) => station.name.asc())
      .all();

    const query = filters?.q?.trim().toLowerCase();
    const visible = query
      ? rows.filter((row) =>
          [row.name, row.description, row.genre]
            .filter((value): value is string => typeof value === 'string')
            .some((value) => value.toLowerCase().includes(query)),
        )
      : rows;

    return visible.map(toPublicStation);
  }

  /** Published station by slug; withdrawn, rejected and suspended rows are hidden. */
  static async getStationBySlug(slug: string): Promise<PublicStation | null> {
    const row = await db.orm.public.RadioStation.first({ slug, status: PUBLIC_STATUS });
    return row ? toPublicStation(row) : null;
  }

  static async searchStations(query: string): Promise<PublicStation[]> {
    return this.getPublicStations({ q: query });
  }

  // --------------------------------------------------------------- user area

  static async getUserStations(userId: string): Promise<StationRow[]> {
    return db.orm.public.RadioStation.where({ submittedBy: userId })
      .orderBy((station) => station.createdAt.desc())
      .all();
  }

  /** Stations plus their submission thread for the account page. */
  static async getUserOverview(
    userId: string,
  ): Promise<Array<{ station: StationRow; submission: UserSubmission | null }>> {
    const stations = await this.getUserStations(userId);
    const submissions = (await db.orm.public.RadioStationSubmission.where({ userId }).all()) as
      unknown as SubmissionRow[];
    const messages = (await db.orm.public.RadioStationMessage.all()) as unknown as MessageRow[];

    const messagesBySubmission = new Map<string, MessageRow[]>();
    for (const message of messages) {
      const list = messagesBySubmission.get(message.submissionId) ?? [];
      list.push(message);
      messagesBySubmission.set(message.submissionId, list);
    }

    const byStation = new Map<string, SubmissionWithMessages>();
    for (const submission of submissions) {
      const withMessages: SubmissionWithMessages = {
        ...submission,
        messages: messagesBySubmission.get(submission.id) ?? [],
      };
      const existing = byStation.get(submission.stationId);
      if (
        !existing ||
        Temporal.Instant.compare(submission.createdAt, existing.createdAt) > 0
      ) {
        byStation.set(submission.stationId, withMessages);
      }
    }

    return stations.map((station) => {
      const submission = byStation.get(station.id);
      return {
        station,
        submission: submission ? toUserSubmission(submission) : null,
      };
    });
  }

  /**
   * Withdraw a station. Ownership is checked against the session id; the row is
   * never deleted, so earlier decisions stay traceable.
   */
  static async withdrawStation(stationId: string, userId: string): Promise<StationRow> {
    const station = await db.orm.public.RadioStation.first({ id: stationId });
    if (!station) {
      throw new StationNotFoundError();
    }
    if (station.submittedBy !== userId) {
      throw new StationForbiddenError();
    }

    const updated = await db.orm.public.RadioStation.where({ id: stationId }).update({
      status: 'WITHDRAWN',
    });
    if (!updated) {
      throw new StationNotFoundError();
    }

    await db.orm.public.RadioStationModeration.create({
      stationId,
      action: 'WITHDRAWN',
      reason: 'Vom Betreiber zurückgezogen',
      internalNote: null,
      performedBy: userId,
    });

    const submissions = await db.orm.public.RadioStationSubmission.where({ stationId }).all();
    for (const submission of submissions) {
      await db.orm.public.RadioStationSubmission.where({ id: submission.id }).update({
        status: 'WITHDRAWN',
      });
    }

    return updated;
  }

  // ---------------------------------------------------------------- moderation

  /**
   * Apply one moderation decision.
   *
   * A decision always writes a moderation row first (history is append-only),
   * then updates the station and the latest submission, and finally notifies the
   * submitter. Suspensions additionally create a suspension row; lifting one
   * closes it with `liftedAt`/`liftedBy`.
   */
  static async moderateStation(input: {
    stationId: string;
    action: ModerationAction;
    reason?: string;
    internalNote?: string | null;
    message?: string;
    suspendedUntil?: Temporal.Instant | null;
    performedBy: string;
  }): Promise<StationRow> {
    const action = input.action;
    if (!MODERATION_ACTIONS.includes(action)) {
      throw new StationValidationError('Unbekannte Moderationsaktion.');
    }
    if ((action === 'REJECT' || action === 'SUSPEND') && !input.reason?.trim()) {
      throw new StationValidationError('Für diese Entscheidung wird ein öffentlicher Grund benötigt.');
    }
    if (action === 'REQUEST_INFORMATION' && !input.message?.trim()) {
      throw new StationValidationError('Bitte gib die Rückfrage ein.');
    }

    const station = await db.orm.public.RadioStation.first({ id: input.stationId });
    if (!station) {
      throw new StationNotFoundError();
    }

    const now = Temporal.Now.instant();
    const reason = input.reason?.trim() || this.defaultReason(action);

    const moderationRow = await db.orm.public.RadioStationModeration.create({
      stationId: station.id,
      action,
      reason,
      internalNote: input.internalNote?.trim() || null,
      performedBy: input.performedBy,
    });

    const submissions = await db.orm.public.RadioStationSubmission.where({
      stationId: station.id,
    })
      .orderBy((submission) => submission.createdAt.desc())
      .all();
    const latestSubmission = submissions[0] ?? null;

    if (action === 'SUSPEND') {
      await db.orm.public.RadioStationSuspension.create({
        stationId: station.id,
        reason,
        internalNote: input.internalNote?.trim() || null,
        suspendedAt: now,
        suspendedUntil: input.suspendedUntil ?? null,
      });
    }

    if (action === 'LIFT_SUSPENSION') {
      const suspensions = await db.orm.public.RadioStationSuspension.where({
        stationId: station.id,
      })
        .orderBy((entry) => entry.suspendedAt.desc())
        .all();
      const open = suspensions.find((entry) => entry.liftedAt === null);
      if (open) {
        await db.orm.public.RadioStationSuspension.where({ id: open.id }).update({
          liftedAt: now,
          liftedBy: input.performedBy,
        });
      }
    }

    const status = this.statusForAction(action);
    const stationChanges: {
      status: StationStatus;
      publishedAt?: Temporal.Instant | null;
      suspendedAt?: Temporal.Instant | null;
      suspendedUntil?: Temporal.Instant | null;
    } = { status };

    if (status === 'PUBLISHED') {
      stationChanges.publishedAt = station.publishedAt ?? now;
      stationChanges.suspendedAt = null;
      stationChanges.suspendedUntil = null;
    }
    if (action === 'SUSPEND') {
      stationChanges.suspendedAt = now;
      stationChanges.suspendedUntil = input.suspendedUntil ?? null;
    }

    const updated = await db.orm.public.RadioStation.where({ id: station.id }).update(
      stationChanges,
    );
    if (!updated) {
      throw new StationNotFoundError();
    }

    for (const submission of submissions) {
      await db.orm.public.RadioStationSubmission.where({ id: submission.id }).update({
        status,
        ...(action === 'REJECT' ? { rejectionReason: reason } : {}),
      });
    }

    if (action === 'REQUEST_INFORMATION' && latestSubmission) {
      await db.orm.public.RadioStationMessage.create({
        submissionId: latestSubmission.id,
        sender: 'MODERATOR',
        userId: input.performedBy,
        message: input.message!.trim(),
      });
    }

    await this.notifyDecision({
      action,
      station: updated,
      latestSubmission,
      reason,
      message: input.message?.trim(),
      suspendedUntil: input.suspendedUntil ?? null,
      moderationId: moderationRow.id,
    });

    return updated;
  }

  /** Full, append-only history of a station (moderation only). */
  static async getStationHistory(stationId: string): Promise<AdminStation | null> {
    const station = await db.orm.public.RadioStation.first({ id: stationId });
    if (!station) {
      return null;
    }

    const [submissions, moderation, suspensions] = await Promise.all([
      db.orm.public.RadioStationSubmission.where({ stationId }).all(),
      db.orm.public.RadioStationModeration.where({ stationId }).all(),
      db.orm.public.RadioStationSuspension.where({ stationId }).all(),
    ]);

    return toAdminStation(station, { submissions, moderation, suspensions });
  }

  static async getAdminStations(status?: string): Promise<AdminStation[]> {
    const stations = status
      ? await db.orm.public.RadioStation.where({ status: status as StationStatus }).all()
      : await db.orm.public.RadioStation.all();

    const sorted = stations
      .slice()
      .sort((a, b) => Temporal.Instant.compare(b.createdAt, a.createdAt));

    const related = await Promise.all(
      sorted.map(async (station) => {
        const [submissions, moderation, suspensions] = await Promise.all([
          db.orm.public.RadioStationSubmission.where({ stationId: station.id }).all(),
          db.orm.public.RadioStationModeration.where({ stationId: station.id }).all(),
          db.orm.public.RadioStationSuspension.where({ stationId: station.id }).all(),
        ]);
        return { submissions, moderation, suspensions };
      }),
    );

    return sorted.map((station, index) => toAdminStation(station, related[index]!));
  }

  // ----------------------------------------------------------------- internals

  private static statusForAction(action: ModerationAction): StationStatus {
    switch (action) {
      case 'APPROVE':
      case 'LIFT_SUSPENSION':
      case 'RESTORE':
        return 'PUBLISHED';
      case 'REJECT':
        return 'REJECTED';
      case 'SUSPEND':
        return 'SUSPENDED';
      case 'REQUEST_INFORMATION':
        return 'NEEDS_INFORMATION';
      case 'ARCHIVE':
        return 'ARCHIVED';
      default:
        return 'PENDING_REVIEW';
    }
  }

  private static defaultReason(action: ModerationAction): string {
    switch (action) {
      case 'APPROVE':
        return 'Freigegeben';
      case 'RESTORE':
        return 'Wieder veröffentlicht';
      case 'LIFT_SUSPENSION':
        return 'Sperre aufgehoben';
      case 'REQUEST_INFORMATION':
        return 'Weitere Informationen benötigt';
      case 'ARCHIVE':
        return 'Archiviert';
      default:
        return 'Entscheidung der Moderation';
    }
  }

  private static async notifyDecision(input: {
    action: ModerationAction;
    station: StationRow;
    latestSubmission: SubmissionRow | null;
    reason: string;
    message?: string;
    suspendedUntil: Temporal.Instant | null;
    moderationId: string;
  }): Promise<void> {
    try {
      const recipient = await resolveSubmissionRecipient({
        userId: input.latestSubmission?.userId ?? input.station.submittedBy,
        contactEmail: input.latestSubmission?.contactEmail,
        contactName: input.latestSubmission?.contactName,
        locale: input.latestSubmission?.locale,
      });
      if (!recipient) {
        return;
      }

      switch (input.action) {
        case 'REJECT':
          await NotificationService.sendRejectionNotification({
            stationName: input.station.name,
            reason: input.reason,
            recipient,
          });
          break;
        case 'SUSPEND':
          await NotificationService.sendSuspensionNotification({
            stationName: input.station.name,
            reason: input.reason,
            suspendedUntil: input.suspendedUntil,
            recipient,
          });
          break;
        case 'LIFT_SUSPENSION':
          await NotificationService.sendSuspensionLiftedNotification({
            stationName: input.station.name,
            recipient,
          });
          break;
        case 'REQUEST_INFORMATION':
          await NotificationService.sendModerationMessage({
            stationName: input.station.name,
            message: input.message ?? input.reason,
            recipient,
          });
          break;
        default:
          await NotificationService.sendStatusChangeNotification({
            stationName: input.station.name,
            status: input.station.status,
            recipient,
          });
      }
    } catch (error) {
      console.error(
        '[radio-stations] moderation notification failed',
        error instanceof Error ? error.name : 'unknown',
      );
    }

    const linkedUserId = input.latestSubmission?.userId ?? input.station.submittedBy;
    if (linkedUserId) {
      const dedupeKey = `radio:moderation:${input.moderationId}`;
      const linkPath = '/account/radio-stations';
      const stationName = input.station.name;
      switch (input.action) {
        case 'APPROVE':
        case 'RESTORE':
          await notifySafely({
            userId: linkedUserId,
            templateKey: 'radio.approved',
            params: { station: stationName },
            linkPath,
            dedupeKey,
          }, 'radio-stations.in-app.notify');
          break;
        case 'REJECT':
          await notifySafely({
            userId: linkedUserId,
            templateKey: 'radio.rejected',
            params: { station: stationName, reason: input.reason },
            linkPath,
            dedupeKey,
          }, 'radio-stations.in-app.notify');
          break;
        case 'SUSPEND':
          await notifySafely({
            userId: linkedUserId,
            templateKey: 'radio.suspended',
            params: { station: stationName, reason: input.reason },
            linkPath,
            dedupeKey,
          }, 'radio-stations.in-app.notify');
          break;
        case 'LIFT_SUSPENSION':
          await notifySafely({
            userId: linkedUserId,
            templateKey: 'radio.suspension_lifted',
            params: { station: stationName },
            linkPath,
            dedupeKey,
          }, 'radio-stations.in-app.notify');
          break;
        case 'REQUEST_INFORMATION':
          await notifySafely({
            userId: linkedUserId,
            templateKey: 'radio.info_requested',
            params: { station: stationName, message: input.message ?? input.reason },
            linkPath,
            dedupeKey,
          }, 'radio-stations.in-app.notify');
          break;
        default:
          await notifySafely({
            userId: linkedUserId,
            templateKey: 'radio.status_changed',
            params: { station: stationName, status: input.station.status },
            linkPath,
            dedupeKey,
          }, 'radio-stations.in-app.notify');
      }
    }
  }

  static generateSlug(name: string): string {
    const slug = name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .substring(0, 50)
      .replace(/-$/, '');
    return slug || 'sender';
  }

  private static async uniqueSlug(name: string): Promise<string> {
    const base = this.generateSlug(name);
    let candidate = base;
    let suffix = 2;

    while (await db.orm.public.RadioStation.first({ slug: candidate })) {
      const trimmed = base.slice(0, 44).replace(/-$/, '');
      candidate = `${trimmed}-${suffix}`;
      suffix += 1;
      if (suffix > 99) {
        candidate = `${trimmed}-${randomUUID().slice(0, 8)}`;
        break;
      }
    }

    return candidate;
  }
}

export { MODERATION_ACTIONS, instantToIso };
export type { AdminStation, ModerationAction, PublicStation, StationStatus, UserSubmission };
