/**
 * Policies and DTOs for the station directory.
 *
 * Public responses are built from an explicit allow-list instead of returning a
 * database row: internal moderation notes, submitter ids and suspension details
 * can therefore never leak through a new column added to the model.
 */
import type { Models } from '../../../prisma/contract.d';

/**
 * Scalar row shapes.
 *
 * `Models.public_RadioStation` describes a row *including* its relations, but a
 * query without `include` returns only the scalar columns. These explicit
 * shapes keep the DTO layer honest and independent of relation loading.
 */
export type StationStatus = Models.public_RadioStation['status'];
export type StationType = Models.public_RadioStation['type'];

export type StationRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  country: string;
  language: string | null;
  genre: string | null;
  streamUrl: string | null;
  streamFormat: string | null;
  websiteUrl: string | null;
  publicEmail: string | null;
  socialMedia: string | null;
  logoUrl: string | null;
  status: StationStatus;
  type: StationType;
  isVerifiedPartner: boolean;
  partnerStatus: string;
  submittedBy: string | null;
  submittedAsSelf: boolean;
  publishedAt: Temporal.Instant | null;
  suspendedAt: Temporal.Instant | null;
  suspendedUntil: Temporal.Instant | null;
  lastStreamCheck: Temporal.Instant | null;
  streamIsReachable: boolean | null;
  createdAt: Temporal.Instant;
  updatedAt: Temporal.Instant;
};

export type SubmissionRow = {
  id: string;
  stationId: string;
  userId: string | null;
  contactEmail: string | null;
  contactName: string | null;
  locale: string | null;
  submittedAsSelf: boolean;
  status: StationStatus;
  rejectionReason: string | null;
  moderationNote: string | null;
  createdAt: Temporal.Instant;
  updatedAt: Temporal.Instant;
};

export type ModerationRow = {
  id: string;
  stationId: string;
  action: string;
  reason: string;
  internalNote: string | null;
  performedBy: string;
  createdAt: Temporal.Instant;
};

export type SuspensionRow = {
  id: string;
  stationId: string;
  reason: string;
  internalNote: string | null;
  suspendedAt: Temporal.Instant;
  suspendedUntil: Temporal.Instant | null;
  liftedAt: Temporal.Instant | null;
  liftedBy: string | null;
  createdAt: Temporal.Instant;
};

export type MessageRow = {
  id: string;
  submissionId: string;
  sender: string;
  userId: string | null;
  message: string;
  createdAt: Temporal.Instant;
};

/** Only a published station is part of the public directory. */
export const PUBLIC_STATUS: StationStatus = 'PUBLISHED';

export function isPubliclyVisible(status: StationStatus): boolean {
  return status === PUBLIC_STATUS;
}

export const MODERATION_ACTIONS = [
  'APPROVE',
  'REJECT',
  'SUSPEND',
  'LIFT_SUSPENSION',
  'REQUEST_INFORMATION',
  'ARCHIVE',
  'RESTORE',
] as const;

export type ModerationAction = (typeof MODERATION_ACTIONS)[number];

/** Actions that end in a public listing. */
export function publishesStation(action: ModerationAction): boolean {
  return action === 'APPROVE' || action === 'LIFT_SUSPENSION' || action === 'RESTORE';
}

/** A public rejection or suspension must carry a reason for the submitter. */
export function requiresPublicReason(action: ModerationAction): boolean {
  return action === 'REJECT' || action === 'SUSPEND';
}

export function instantToIso(value: Temporal.Instant | null | undefined): string | null {
  return value ? value.toString() : null;
}

/** Fields a visitor may see. Nothing else leaves the server. */
export type PublicStation = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  country: string;
  language: string | null;
  genre: string | null;
  streamUrl: string | null;
  streamFormat: string | null;
  websiteUrl: string | null;
  publicEmail: string | null;
  socialMedia: string | null;
  logoUrl: string | null;
  type: StationType;
  isVerifiedPartner: boolean;
  submittedAsSelf: boolean;
  publishedAt: string | null;
};

export function toPublicStation(row: StationRow): PublicStation {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    country: row.country,
    language: row.language,
    genre: row.genre,
    streamUrl: row.streamUrl,
    streamFormat: row.streamFormat,
    websiteUrl: row.websiteUrl,
    publicEmail: row.publicEmail,
    socialMedia: row.socialMedia,
    logoUrl: row.logoUrl,
    type: row.type,
    isVerifiedPartner: row.isVerifiedPartner,
    submittedAsSelf: row.submittedAsSelf,
    publishedAt: instantToIso(row.publishedAt),
  };
}

/** Submitter-facing view of a submission — never the internal moderation note. */
export type UserSubmission = {
  id: string;
  stationId: string;
  status: StationStatus;
  rejectionReason: string | null;
  submittedAsSelf: boolean;
  createdAt: string | null;
  messages: Array<{
    id: string;
    sender: string;
    message: string;
    createdAt: string | null;
  }>;
};

export function toUserSubmission(
  row: SubmissionRow & { messages?: MessageRow[] },
): UserSubmission {
  return {
    id: row.id,
    stationId: row.stationId,
    status: row.status,
    rejectionReason: row.rejectionReason,
    submittedAsSelf: row.submittedAsSelf,
    createdAt: instantToIso(row.createdAt),
    messages: (row.messages ?? [])
      .slice()
      .sort((a, b) => Temporal.Instant.compare(a.createdAt, b.createdAt))
      .map((message) => ({
        id: message.id,
        sender: message.sender,
        message: message.message,
        createdAt: instantToIso(message.createdAt),
      })),
  };
}

/** Account view of a station plus its own submission thread. */
export type UserStation = {
  id: string;
  name: string;
  slug: string;
  country: string;
  status: StationStatus;
  submittedAsSelf: boolean;
  createdAt: string | null;
  publishedAt: string | null;
  suspendedUntil: string | null;
  rejectionReason: string | null;
  submission: UserSubmission | null;
};

export function toUserStation(row: StationRow, submission: UserSubmission | null): UserStation {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    country: row.country,
    status: row.status,
    submittedAsSelf: row.submittedAsSelf,
    createdAt: instantToIso(row.createdAt),
    publishedAt: instantToIso(row.publishedAt),
    suspendedUntil: instantToIso(row.suspendedUntil),
    rejectionReason: submission?.rejectionReason ?? null,
    submission,
  };
}

/** Admin view: includes the internal note and the full history. */
export type AdminStation = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  country: string;
  language: string | null;
  genre: string | null;
  streamUrl: string | null;
  websiteUrl: string | null;
  publicEmail: string | null;
  status: StationStatus;
  type: StationType;
  partnerStatus: string;
  isVerifiedPartner: boolean;
  submittedAsSelf: boolean;
  submittedBy: string | null;
  publishedAt: string | null;
  suspendedAt: string | null;
  suspendedUntil: string | null;
  createdAt: string | null;
  submissions: Array<{
    id: string;
    contactEmail: string | null;
    contactName: string | null;
    status: StationStatus;
    rejectionReason: string | null;
    createdAt: string | null;
  }>;
  moderation: Array<{
    id: string;
    action: string;
    reason: string;
    internalNote: string | null;
    performedBy: string;
    createdAt: string | null;
  }>;
  suspensions: Array<{
    id: string;
    reason: string;
    internalNote: string | null;
    suspendedAt: string | null;
    suspendedUntil: string | null;
    liftedAt: string | null;
    liftedBy: string | null;
  }>;
};

export function toAdminStation(
  row: StationRow,
  related: {
    submissions?: SubmissionRow[];
    moderation?: ModerationRow[];
    suspensions?: SuspensionRow[];
  } = {},
): AdminStation {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    country: row.country,
    language: row.language,
    genre: row.genre,
    streamUrl: row.streamUrl,
    websiteUrl: row.websiteUrl,
    publicEmail: row.publicEmail,
    status: row.status,
    type: row.type,
    partnerStatus: row.partnerStatus,
    isVerifiedPartner: row.isVerifiedPartner,
    submittedAsSelf: row.submittedAsSelf,
    submittedBy: row.submittedBy,
    publishedAt: instantToIso(row.publishedAt),
    suspendedAt: instantToIso(row.suspendedAt),
    suspendedUntil: instantToIso(row.suspendedUntil),
    createdAt: instantToIso(row.createdAt),
    submissions: (related.submissions ?? [])
      .slice()
      .sort((a, b) => Temporal.Instant.compare(b.createdAt, a.createdAt))
      .map((submission) => ({
        id: submission.id,
        contactEmail: submission.contactEmail,
        contactName: submission.contactName,
        status: submission.status,
        rejectionReason: submission.rejectionReason,
        createdAt: instantToIso(submission.createdAt),
      })),
    moderation: (related.moderation ?? [])
      .slice()
      .sort((a, b) => Temporal.Instant.compare(b.createdAt, a.createdAt))
      .map((entry) => ({
        id: entry.id,
        action: entry.action,
        reason: entry.reason,
        internalNote: entry.internalNote,
        performedBy: entry.performedBy,
        createdAt: instantToIso(entry.createdAt),
      })),
    suspensions: (related.suspensions ?? [])
      .slice()
      .sort((a, b) => Temporal.Instant.compare(b.suspendedAt, a.suspendedAt))
      .map((entry) => ({
        id: entry.id,
        reason: entry.reason,
        internalNote: entry.internalNote,
        suspendedAt: instantToIso(entry.suspendedAt),
        suspendedUntil: instantToIso(entry.suspendedUntil),
        liftedAt: instantToIso(entry.liftedAt),
        liftedBy: entry.liftedBy,
      })),
  };
}

export function statusLabelKey(status: StationStatus): string {
  return `radioStation.status.${status}`;
}
