/**
 * Zod Validation Schemas
 *
 * Centralised schema definitions for all API endpoints and form validation.
 * These schemas serve as the single source of truth for input validation.
 *
 * Every API route MUST validate its input through one of these schemas
 * before touching the database. See docs/SECURITY.md.
 */
import { z } from 'zod';
import { WEBRADIO_PRODUCT } from './product';
import { NEWS_CATEGORY_COLOR_PATTERN, NEWS_CATEGORY_ICONS } from './news/category-meta';
import { validatePassword } from './password-policy';
import {
  GitHubRepositoryError,
  normalizeGitHubSourceUrl,
  parseGitHubRepositoryInput,
} from './github-repository';

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

export const emailSchema = z
  .string()
  .email('Please enter a valid email address')
  .toLowerCase()
  .trim();

// One shared rule set for registration, password reset and password changes.
// The messages come from the policy module so client and server cannot drift.
export const passwordSchema = z.string().superRefine((value, ctx) => {
  for (const message of validatePassword(value)) {
    ctx.addIssue({ code: 'custom', message });
  }
});

export const slugSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens');

// Only web URLs. `z.url()` alone also accepts schemes such as `javascript:` or
// `data:`, which must never end up in an href rendered by the site.
export const urlSchema = z.url({ message: 'Nur HTTP(S)-URLs sind erlaubt.' }).refine(
  (value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  },
  { message: 'Nur HTTP(S)-URLs sind erlaubt.' },
);

// ---------------------------------------------------------------------------
// Auth schemas
// ---------------------------------------------------------------------------

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    name: z.string().min(1, 'Name is required').max(100).trim().optional(),
    acceptedTerms: z.boolean().refine((val) => val === true, {
      message: 'Nutzungsbedingungen müssen akzeptiert werden',
    }),
    acceptedPrivacy: z.boolean().refine((val) => val === true, {
      message: 'Datenschutzerklärung muss akzeptiert werden',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

/** 32 random bytes, base64url encoded. */
export const authTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, 'Invalid token format');

export const passwordResetRequestSchema = z.object({
  email: emailSchema,
});

export const passwordResetConfirmSchema = z
  .object({
    token: authTokenSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

export const emailVerificationSchema = z.object({
  token: authTokenSchema,
});

// ---------------------------------------------------------------------------
// Developer Profile schemas
// ---------------------------------------------------------------------------

export const developerProfileSchema = z.object({
  displayName: z.string().min(1, 'Display name is required').max(100).trim(),
  bio: z.string().max(1000).trim().optional(),
  githubUrl: urlSchema.optional(),
  websiteUrl: urlSchema.optional(),
});

/** Optional URL that tolerates the empty string an HTML form submits. */
export const optionalUrlSchema = z.union([urlSchema, z.literal('')]).optional();

// GitHub source URLs. Non-GitHub hosts are passed through unchanged (they are
// treated as ordinary, already validated upload URLs). GitHub hosts are
// reduced to a canonical repository or release URL, so a pasted branch link or
// tracking parameters never reach the database and a crafted link can not
// point at an arbitrary path or host.
function githubSourceHost(value: string): string | null {
  try {
    const host = new URL(value).hostname.toLowerCase();
    return host;
  } catch {
    return null;
  }
}

export const gitHubSourceUrlSchema = urlSchema
  .refine((value) => {
    const host = githubSourceHost(value);
    if (host === null) {
      return false;
    }
    // Only the canonical host is treated as GitHub. Subdomains and
    // look-alike domains are rejected instead of being passed through as
    // ordinary file URLs.
    if (host !== 'github.com') {
      return !host.includes('github.com');
    }

    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password || parsed.port) {
      return false;
    }
    // Query strings and fragments are dropped by the transform below.
    return normalizeGitHubSourceUrl(value) !== null;
  }, { message: 'Ungueltige GitHub-URL.' })
  .transform((value) =>
    githubSourceHost(value) === 'github.com'
      ? normalizeGitHubSourceUrl(value) ?? value
      : value,
  );

export const gitHubUrlSchema = gitHubSourceUrlSchema;
export const githubUrlSchema = gitHubSourceUrlSchema;
export const githubSourceUrlSchema = gitHubSourceUrlSchema;
export const gitHubRepositoryUrlSchema = urlSchema.refine((value) => {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host.includes('github.com')) return false;
    if (host !== 'github.com') return true;
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
    if (parsed.search || parsed.hash) return false;
    return /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/?$/.test(parsed.pathname);
  } catch {
    return false;
  }
}, { message: 'Ungueltige GitHub-Repository-URL.' });
export const gitHubReleaseUrlSchema = urlSchema.refine((value) => {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'github.com' && host.includes('github.com')) return false;
    if (host !== 'github.com') return true;
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
    if (parsed.search || parsed.hash) return false;
    return /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/releases(?:\/tag\/[^/\s]+|\/latest)?\/?$/.test(parsed.pathname);
  } catch {
    return false;
  }
}, { message: 'Ungueltige GitHub-Release-URL.' });

/**
 * Optional GitHub repository link (`OWNER/REPOSITORY`). Stored in canonical
 * form, so a pasted branch or release URL never reaches the database and the
 * release lookup for a new version does not have to normalise it again.
 */
export const githubRepositoryUrlSchema = z
  .string()
  .trim()
  .max(300, 'Die GitHub-URL ist zu lang.')
  .transform((value, ctx) => {
    if (value === '') {
      return '';
    }
    try {
      return parseGitHubRepositoryInput(value).repositoryUrl;
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        message:
          error instanceof GitHubRepositoryError
            ? error.message
            : 'Ungültige GitHub-Repository-URL.',
      });
      return z.NEVER;
    }
  });

// ---------------------------------------------------------------------------
// Developer access applications
// ---------------------------------------------------------------------------

export const developerApplicationSchema = z.object({
  motivation: z
    .string()
    .trim()
    .min(50, 'Die Begründung muss mindestens 50 Zeichen lang sein.')
    .max(2000, 'Die Begründung darf höchstens 2000 Zeichen lang sein.'),
  portfolioUrl: optionalUrlSchema,
});

// ---------------------------------------------------------------------------
// Abuse reports
// ---------------------------------------------------------------------------

export const reportTargetTypeSchema = z.enum([
  'PLUGIN',
  'THEME',
  'PLUGIN_VERSION',
  'THEME_VERSION',
]);

export const reportReasonSchema = z.enum([
  'ILLEGAL',
  'MALWARE',
  'COPYRIGHT',
  'SPAM',
  'MISLEADING',
  'OTHER',
]);

export const reportCreateSchema = z
  .object({
    targetType: reportTargetTypeSchema,
    targetId: z.string().min(1, 'Ziel-ID fehlt.').max(64),
    reason: reportReasonSchema,
    details: z.string().max(2000, 'Der Meldungstext darf höchstens 2000 Zeichen lang sein.').trim().optional(),
  })
  // "Sonstiges" without an explanation is not actionable.
  .refine(
    (value) =>
      value.reason !== 'OTHER' || (value.details?.trim().length ?? 0) >= 10,
    {
      message: 'Bitte beschreibe den Grund mit mindestens 10 Zeichen.',
      path: ['details'],
    },
  );

/**
 * Account suspension. `until` is an ISO timestamp; omitting it means permanent.
 * The reason is required by the contract and by the audit requirement.
 */
export const suspensionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, 'Die Begründung muss mindestens 10 Zeichen lang sein.')
    .max(500, 'Die Begründung darf höchstens 500 Zeichen lang sein.'),
  until: z.string().datetime({ offset: true }).optional(),
});

// ---------------------------------------------------------------------------
// Plugin schemas
// ---------------------------------------------------------------------------

// `product` is a literal, not a free string. Submission endpoints must pass
// this schema; the database has the same one-value enum as a second barrier.
export const productSchema = z.literal(WEBRADIO_PRODUCT).default(WEBRADIO_PRODUCT);

export const pluginCreateSchema = z.object({
  slug: slugSchema,
  name: z.string().min(1, 'Plugin name is required').max(100).trim(),
  description: z.string().min(10, 'Description must be at least 10 characters').max(2000).trim(),
  // Optional canonical repository link, used to prefill new versions.
  repositoryUrl: githubRepositoryUrlSchema.optional(),
  product: productSchema,
  // `true` persists a draft (owner-only). Omitting it submits for review,
  // which keeps the previous API behaviour for existing callers.
  saveAsDraft: z.boolean().optional(),
});

export const themeCreateSchema = z.object({
  slug: slugSchema,
  name: z.string().min(1, 'Theme name is required').max(100).trim(),
  description: z.string().min(10, 'Description must be at least 10 characters').max(2000).trim(),
  product: productSchema,
  saveAsDraft: z.boolean().optional(),
});

export const pluginVersionSchema = z.object({
  version: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'Version must follow semver format (e.g., 1.0.0)'),
  description: z.string().max(1000).trim().optional(),
  fileUrl: gitHubSourceUrlSchema,
  fileSize: z.number().int().positive(),
  checksum: z.string().min(1),
  minWebradioVersion: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
  maxWebradioVersion: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional(),
});

// ---------------------------------------------------------------------------
// Theme schemas
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Release schemas
// ---------------------------------------------------------------------------

export const releaseCreateSchema = z.object({
  version: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'Version must follow semver format'),
  title: z.string().min(1, 'Release title is required').max(200).trim(),
  description: z.string().min(1, 'Release description is required').max(5000).trim(),
  product: productSchema,
  downloadUrl: urlSchema.optional(),
  fileSize: z.number().int().positive().optional(),
  checksum: z.string().optional(),
});

// ---------------------------------------------------------------------------
// News schemas
// ---------------------------------------------------------------------------

export const newsContentFormatSchema = z.enum(['PLAIN', 'MARKDOWN']);
export const newsCoverAlignmentSchema = z.enum(['WIDE', 'SQUARE', 'PORTRAIT', 'FULL']);
export const newsPublishModeSchema = z.enum(['draft', 'now', 'schedule']);

/** Id of a row in `NewsMedia`. Never a URL or a storage key. */
export const newsMediaIdSchema = z
  .string()
  .trim()
  .max(64)
  .regex(/^[A-Za-z0-9-]{8,64}$/, 'Ungültige Bildreferenz.');

const optionalEntityIdSchema = z
  .union([
    z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9-]+$/, 'Ungültige Referenz.'),
    z.literal(''),
  ])
  .optional();

const newsBaseSchema = z.object({
  slug: slugSchema,
  title: z.string().min(1, 'Title is required').max(200).trim(),
  content: z
    .string()
    .min(10, 'Content must be at least 10 characters')
    .max(120_000, 'Der Inhalt ist zu lang.')
    .trim(),
  summary: z.string().max(500).trim().optional(),
  // New articles use the restricted Markdown subset. Existing rows keep
  // PLAIN until an administrator switches them over explicitly.
  contentFormat: newsContentFormatSchema.default('MARKDOWN'),
  coverImageId: z.union([newsMediaIdSchema, z.literal('')]).optional(),
  coverImageAlt: z.string().max(300).trim().optional(),
  coverImageCaption: z.string().max(300).trim().optional(),
  coverAlignment: newsCoverAlignmentSchema.default('WIDE'),
  // Phase 3 editorial metadata.
  categoryId: optionalEntityIdSchema,
  authorId: optionalEntityIdSchema,
  isFeatured: z.boolean().optional(),
  seoTitle: z.string().max(200).trim().optional(),
  seoDescription: z.string().max(500).trim().optional(),
});

/**
 * Publication intent for a new article. Times are German wall-clock values
 * (`YYYY-MM-DDTHH:mm`) and are converted to UTC by the service, so the browser
 * can never choose the offset.
 */
export const newsPublishIntentSchema = z.object({
  publishMode: newsPublishModeSchema.default('draft'),
  scheduledPublishAt: z.string().max(32).optional(),
  unpublishAt: z.string().max(32).optional(),
});

export const newsCreateSchema = newsBaseSchema.extend({
  publish: newsPublishIntentSchema.default({ publishMode: 'draft' }),
});

// Updates may change content without touching the publication state; publishing
// is a separate, audited transition.
export const newsUpdateSchema = newsBaseSchema;

/** One editorial action. Anything outside the allowlist is rejected here. */
export const newsPublicationSchema = z.object({
  action: z.enum([
    'submit',
    'withdraw',
    'approve',
    'request_changes',
    'publish',
    'schedule',
    'cancel_schedule',
    'archive',
    'restore',
  ]),
  scheduledPublishAt: z.string().max(32).optional(),
  unpublishAt: z.string().max(32).optional(),
  reason: z.string().trim().max(500).optional(),
});

const optionalTrimmedText = (max: number, message: string) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.union([z.string().trim().max(max, message), z.null()]).optional(),
  );

export const newsCategorySchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(1, 'Name ist erforderlich.').max(100, 'Name ist zu lang.'),
  description: optionalTrimmedText(500, 'Beschreibung ist zu lang.'),
  icon: z.preprocess(
    (value) => (value === '' ? null : value),
    z.union([z.enum(NEWS_CATEGORY_ICONS), z.null()]).optional(),
  ),
  color: z.preprocess(
    (value) => (value === '' ? null : value),
    z
      .union([
        z
          .string()
          .trim()
          .regex(NEWS_CATEGORY_COLOR_PATTERN, 'Farbe muss ein Hex-Wert wie #8b5cf6 sein.'),
        z.null(),
      ])
      .optional(),
  ),
  imageId: optionalTrimmedText(64, 'Bild-ID ist zu lang.'),
  seoTitle: optionalTrimmedText(120, 'SEO-Titel ist zu lang.'),
  seoDescription: optionalTrimmedText(300, 'SEO-Beschreibung ist zu lang.'),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export type NewsPublicationInput = z.infer<typeof newsPublicationSchema>;

// ---------------------------------------------------------------------------
// Roadmap schemas
// ---------------------------------------------------------------------------

export const roadmapItemSchema = z.object({
  title: z.string().min(1, 'Title is required').max(200).trim(),
  description: z.string().min(1, 'Description is required').max(2000).trim(),
  status: z.enum(['PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).default('PLANNED'),
  priority: z.number().int().min(0).max(100).default(0),
  targetDate: z.string().datetime().optional(),
});

// ---------------------------------------------------------------------------
// Role & Review schemas
// ---------------------------------------------------------------------------

// Roles that can be read from the database, including the operator-only
// SYSTEM_ADMIN level.
export const roleSchema = z.enum(['USER', 'DEVELOPER', 'ADMIN', 'SYSTEM_ADMIN']);

// Roles that may be assigned through the application. SYSTEM_ADMIN is
// intentionally absent: it is only reachable through the audited CLI
// bootstrap/recovery path, never through registration or an admin endpoint.
export const assignableRoleSchema = z.enum(['USER', 'DEVELOPER', 'ADMIN']);

export const reviewTargetSchema = z.enum(['PLUGIN', 'THEME']);

export const reviewResultSchema = z.enum(['APPROVED', 'REJECTED', 'CHANGES_REQUESTED']);

// Catalog moderation states of a plugin or theme.
export const pluginStatusSchema = z.enum([
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'REJECTED',
  'CHANGES_REQUESTED',
  'ARCHIVED',
  // Administrative takedown: terminal and never resubmittable.
  'REMOVED',
]);

export const themeStatusSchema = pluginStatusSchema;

// Moderation decisions. A rejection or a change request must explain itself;
// the refinement is re-checked in the service layer as well.
export const moderationDecisionSchema = z
  .object({
    targetType: reviewTargetSchema,
    targetId: z.string().min(1, 'Target ID is required'),
    decision: reviewResultSchema,
    notes: z.string().max(2000).trim().optional(),
  })
  .refine(
    (value) =>
      value.decision === 'APPROVED' || (value.notes?.trim().length ?? 0) >= 10,
    {
      message: 'Begründung erforderlich (mindestens 10 Zeichen).',
      path: ['notes'],
    },
  );

export const publicationReviewSchema = z.object({
  targetType: reviewTargetSchema,
  targetId: z.string().min(1, 'Target ID is required'),
  status: reviewResultSchema,
  notes: z.string().max(2000).optional(),
});

// ---------------------------------------------------------------------------
// Type exports
// ---------------------------------------------------------------------------

export type Role = z.infer<typeof roleSchema>;
export type AssignableRole = z.infer<typeof assignableRoleSchema>;
export type PublicationReviewInput = z.infer<typeof publicationReviewSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type EmailVerificationInput = z.infer<typeof emailVerificationSchema>;
export type DeveloperProfileInput = z.infer<typeof developerProfileSchema>;
export type DeveloperApplicationInput = z.infer<typeof developerApplicationSchema>;
export type ReportCreateInput = z.infer<typeof reportCreateSchema>;
export type ReportTargetTypeInput = z.infer<typeof reportTargetTypeSchema>;
export type ReportReasonInput = z.infer<typeof reportReasonSchema>;
export type SuspensionInput = z.infer<typeof suspensionSchema>;
export type PluginCreateInput = z.infer<typeof pluginCreateSchema>;
export type ModerationDecisionInput = z.infer<typeof moderationDecisionSchema>;
export type CatalogStatus = z.infer<typeof pluginStatusSchema>;
export type PluginVersionInput = z.infer<typeof pluginVersionSchema>;
export type ThemeCreateInput = z.infer<typeof themeCreateSchema>;
export type ReleaseCreateInput = z.infer<typeof releaseCreateSchema>;
export type NewsCreateInput = z.infer<typeof newsCreateSchema>;
export type RoadmapItemInput = z.infer<typeof roadmapItemSchema>;
