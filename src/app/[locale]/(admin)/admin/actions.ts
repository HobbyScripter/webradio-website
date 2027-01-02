'use server';

/**
 * Server actions for the admin dashboard.
 *
 * Every action resolves the administrator from the live database session and
 * delegates authorization/transactions to the service layer, which re-reads the
 * role and locks the affected rows. Client-side checks are convenience only.
 */
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireAdminSession, requireAnyPermissionSession } from '@/lib/server-auth';
import { AuthError, changeUserRole, logServerError } from '@/lib/auth-service';
import { setRolePermission, setUserPermissionOverride } from '@/lib/permission-service';
import type { PermissionEffect } from '@/lib/permissions';
import { getReauthTokenFromCookies } from '@/lib/reauth';
import { NEWS_ACTION_PERMISSIONS } from '@/lib/news/status';
import { consumeRateLimitSafely } from '@/lib/rate-limit';
import { revalidateCatalogue, revalidateLegalDocument, revalidateNews } from '@/lib/revalidate';
import { decideCatalogEntry } from '@/lib/developer-catalog-service';
import {
  createNews,
  deleteNews,
  setNewsPublished,
  transitionNews,
  updateNews,
} from '@/lib/news-service';
import { deleteNewsMedia, getNewsMedia, updateNewsMedia } from '@/lib/news/media-service';
import { createNewsCategory, updateNewsCategory } from '@/lib/news/categories';
import { assignableRoleSchema, reviewResultSchema, reviewTargetSchema } from '@/lib/validations';
import { decideDeveloperApplication } from '@/lib/developer-application-service';
import {
  dismissReport,
  removeReportedContent,
  suspendReportedAccount,
  warnReportedAccount,
} from '@/lib/report-service';
import { liftSuspension, suspendAccount } from '@/lib/account-suspension';
import { verifyUserEmailManually } from '@/lib/account-suspension';
import { removeCatalogEntry } from '@/lib/catalog-moderation-service';
import {
  createLegalDocumentDraft,
  updateLegalDocumentDraft,
  publishLegalDocument,
  restoreLegalDocumentVersion,
  markPrivacyRelevantChange,
} from '@/lib/legal-document-service';
import { getLegalDetails, isMailDeliveryConfigured, isTranslationConfigured } from '@/lib/legal';
import { renderLegalTemplate } from '@/lib/legal-template';
import { LEGAL_PAGE_LABELS } from '@/lib/legal-labels';
import { sendSystemAnnouncement, type SystemAnnouncementAudience } from '@/lib/notifications/service';
import { NOTIFICATION_PRIORITIES, type NotificationPriority } from '@/lib/notifications/catalog';

function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

/** Absent field (`null`) is different from an empty one (`''`) for dates. */
function readOptionalString(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === 'string' ? value : undefined;
}

/** Editable news fields, shared by create and update. */
function readNewsFields(formData: FormData) {
  return {
    slug: readString(formData, 'slug'),
    title: readString(formData, 'title'),
    summary: readString(formData, 'summary'),
    content: readString(formData, 'content'),
    contentFormat: readString(formData, 'contentFormat') || 'MARKDOWN',
    coverImageId: readString(formData, 'coverImageId'),
    coverImageAlt: readString(formData, 'coverImageAlt'),
    coverImageCaption: readString(formData, 'coverImageCaption'),
    coverAlignment: readString(formData, 'coverAlignment') || 'WIDE',
    categoryId: readString(formData, 'categoryId'),
    authorId: readOptionalString(formData, 'authorId'),
    isFeatured: formData.get('isFeatured') === 'on',
    seoTitle: readString(formData, 'seoTitle'),
    seoDescription: readString(formData, 'seoDescription'),
  };
}

async function meta() {
  const headerBag = await headers();
  return { userAgent: headerBag.get('user-agent') ?? undefined };
}

/**
 * Server-action redirects return a raw path; prefix the locale from the
 * referring admin page so the browser lands on the localized route.
 */
async function localizedTarget(path: string): Promise<string> {
  if (/^\/(de|en|nl|fr|es|it|pl)(\/|$)/.test(path)) return path;
  const headerBag = await headers();
  const referer = headerBag.get('referer') ?? '';
  const match = referer.match(/^https?:\/\/[^/]+\/(de|en|nl|fr|es|it|pl)(\/|$)/);
  return match ? `/${match[1]}${path}` : path;
}

async function enforceLimit(
  scope:
    | 'moderationDecision'
    | 'contentWrite'
    | 'adminUserWrite'
    | 'notificationBroadcast',
  identifier: string,
): Promise<void> {
  const decision = await consumeRateLimitSafely({ scope, identifier });
  if (!decision.allowed) {
    throw new AuthError(
      'Zu viele Aktionen in kurzer Zeit. Bitte warte einen Moment.',
      429,
      'RATE_LIMITED',
    );
  }
}

function failure(path: string, error: unknown, scope: string): string {
  if (error instanceof AuthError) {
    return `${path}?error=${encodeURIComponent(error.message)}`;
  }
  logServerError(scope, error);
  return `${path}?error=${encodeURIComponent('Die Aktion ist fehlgeschlagen. Bitte versuche es erneut.')}`;
}

export async function moderateAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('moderation.decide');
  const targetType = reviewTargetSchema.safeParse(readString(formData, 'targetType'));
  const targetId = readString(formData, 'targetId');
  const decision = reviewResultSchema.safeParse(readString(formData, 'decision'));
  const notes = readString(formData, 'notes').trim();
  const kind = targetType.success ? targetType.data : 'PLUGIN';
  const detailPath = `/admin/moderation/${kind}/${targetId}`;
  let target: string;

  try {
    if (!targetType.success || !decision.success || !targetId) {
      throw new AuthError('Ungültige Moderationsentscheidung.', 400, 'VALIDATION_ERROR');
    }

    await enforceLimit('moderationDecision', admin.id);

    await decideCatalogEntry({
      actorId: admin.id,
      kind: targetType.data,
      entryId: targetId,
      decision: decision.data,
      notes: notes || undefined,
      userAgent: (await meta()).userAgent,
    });

    revalidatePath('/admin/moderation');
    revalidatePath('/admin');
    revalidateCatalogue();
    target = `/admin/moderation?decided=${encodeURIComponent(decision.data)}`;
  } catch (error) {
    target = failure(detailPath, error, 'action:admin:moderate');
  }

  redirect(target);
}

export async function changeRoleAction(formData: FormData): Promise<void> {
  const admin = await requireAnyPermissionSession(['roles.assign', 'roles.revoke']);
  const userId = readString(formData, 'userId');
  const role = assignableRoleSchema.safeParse(readString(formData, 'role'));
  const detailPath = `/admin/users/${userId}`;
  let target: string;

  try {
    if (!role.success || !userId) {
      throw new AuthError('Ungültige Rollenauswahl.', 400, 'VALIDATION_ERROR');
    }

    await enforceLimit('adminUserWrite', admin.id);

    await changeUserRole({
      actorId: admin.id,
      targetUserId: userId,
      newRole: role.data,
      reauth: { sessionId: admin.sessionId, token: await getReauthTokenFromCookies() },
      userAgent: (await meta()).userAgent,
    });

    revalidatePath('/admin/users');
    revalidatePath(detailPath);
    target = `${detailPath}?roleChanged=1`;
  } catch (error) {
    target = failure(detailPath, error, 'action:admin:role');
  }

  redirect(target);
}

export async function createNewsAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('news.create');
  let target: string;

  try {
    await enforceLimit('contentWrite', admin.id);
    const created = await createNews({
      actorId: admin.id,
      raw: {
        ...readNewsFields(formData),
        publish: { publishMode: 'draft' },
      },
      meta: await meta(),
    });
    revalidatePath('/admin/news');
    revalidateNews(created.slug);
    target = `/admin/news/${created.slug}/edit?created=1`;
  } catch (error) {
    target = failure('/admin/news/create', error, 'action:admin:news:create');
  }

  redirect(await localizedTarget(target));
}

export async function updateNewsAction(formData: FormData): Promise<void> {
  // Ownership (`news.edit_own`) and `news.edit_any` are re-checked in the service.
  const admin = await requireAnyPermissionSession(['news.edit_own', 'news.edit_any']);
  const newsId = readString(formData, 'id');
  const slug = readString(formData, 'slug');
  let target: string;

  try {
    await enforceLimit('contentWrite', admin.id);
    const updated = await updateNews({
      actorId: admin.id,
      newsId,
      raw: readNewsFields(formData),
      meta: await meta(),
    });
    revalidatePath('/admin/news');
    revalidateNews(updated.slug);
    if (updated.slug !== slug) {
      revalidateNews(slug);
    }
    target = `/admin/news/${updated.slug}/edit?updated=1`;
  } catch (error) {
    target = failure(`/admin/news/${slug}/edit`, error, 'action:admin:news:update');
  }

  redirect(await localizedTarget(target));
}

/**
 * One editorial action (publish, schedule, cancel, archive, restore).
 * The service validates the transition; this action only reads the form.
 */
export async function transitionNewsAction(formData: FormData): Promise<void> {
  // The action-specific `news.*` permission is re-checked in the service.
  const admin = await requireAnyPermissionSession(
    Array.from(new Set(Object.values(NEWS_ACTION_PERMISSIONS))),
  );
  const newsId = readString(formData, 'id');
  const slug = readString(formData, 'slug');
  const actionName = readString(formData, 'action');
  let target: string;

  try {
    await enforceLimit('contentWrite', admin.id);
    const result = await transitionNews({
      actorId: admin.id,
      newsId,
      raw: {
        action: actionName,
        scheduledPublishAt: readOptionalString(formData, 'scheduledPublishAt'),
        unpublishAt: readOptionalString(formData, 'unpublishAt'),
        reason: readOptionalString(formData, 'reason'),
      },
      meta: await meta(),
    });
    revalidatePath('/admin/news');
    revalidateNews(result.article.slug);
    if (result.article.slug !== slug) {
      revalidateNews(slug);
    }
    target = `/admin/news/${result.article.slug}/edit?action=${encodeURIComponent(actionName)}`;
  } catch (error) {
    target = failure(`/admin/news/${slug}/edit`, error, 'action:admin:news:transition');
  }

  redirect(await localizedTarget(target));
}

/** Backward-compatible boolean toggle used by the list page. */
export async function setNewsPublishedAction(formData: FormData): Promise<void> {
  const admin = await requireAnyPermissionSession(['news.publish', 'news.archive']);
  const newsId = readString(formData, 'id');
  const slug = readString(formData, 'slug');
  const published = readString(formData, 'published') === 'true';
  let target: string;

  try {
    await enforceLimit('contentWrite', admin.id);
    const article = await setNewsPublished({
      actorId: admin.id,
      newsId,
      published,
      meta: await meta(),
    });
    revalidatePath('/admin/news');
    revalidateNews(article.slug);
    target = `/admin/news/${slug}/edit?${published ? 'published' : 'unpublished'}=1`;
  } catch (error) {
    target = failure(`/admin/news/${slug}/edit`, error, 'action:admin:news:publish');
  }

  redirect(await localizedTarget(target));
}

export async function deleteNewsAction(formData: FormData): Promise<void> {
  const admin = await requireAnyPermissionSession(['news.edit_own', 'news.edit_any']);
  let target: string;

  try {
    await deleteNews({
      actorId: admin.id,
      newsId: readString(formData, 'id'),
      meta: await meta(),
    });
    revalidatePath('/admin/news');
    revalidateNews(readString(formData, 'slug'));
    target = '/admin/news?deleted=1';
  } catch (error) {
    target = failure('/admin/news', error, 'action:admin:news:delete');
  }

  redirect(await localizedTarget(target));
}

// ---------------------------------------------------------------------------
// News categories
// ---------------------------------------------------------------------------

function readNewsCategoryFields(formData: FormData) {
  const color = readString(formData, 'color');
  return {
    slug: readString(formData, 'slug'),
    name: readString(formData, 'name'),
    description: readString(formData, 'description'),
    icon: readString(formData, 'icon'),
    color: color || '',
    imageId: readString(formData, 'imageId'),
    seoTitle: readString(formData, 'seoTitle'),
    seoDescription: readString(formData, 'seoDescription'),
    sortOrder: readString(formData, 'sortOrder') || '0',
    isActive: formData.get('isActive') === 'on' || formData.get('isActive') === 'true',
  };
}

export async function createNewsCategoryAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('news.categories.manage');
  let target = '/admin/news/categories?created=1';

  try {
    await enforceLimit('contentWrite', admin.id);
    await createNewsCategory({
      actorId: admin.id,
      raw: readNewsCategoryFields(formData),
      meta: await meta(),
    });
    revalidatePath('/admin/news/categories');
    revalidatePath('/admin/news');
    revalidatePath('/news');
  } catch (error) {
    target = failure('/admin/news/categories', error, 'action:admin:news:categories:create');
  }

  redirect(await localizedTarget(target));
}

export async function updateNewsCategoryAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('news.categories.manage');
  let target = '/admin/news/categories?updated=1';

  try {
    await enforceLimit('contentWrite', admin.id);
    await updateNewsCategory({
      actorId: admin.id,
      categoryId: readString(formData, 'categoryId'),
      raw: readNewsCategoryFields(formData),
      meta: await meta(),
    });
    revalidatePath('/admin/news/categories');
    revalidatePath('/admin/news');
    revalidatePath('/news');
  } catch (error) {
    target = failure('/admin/news/categories', error, 'action:admin:news:categories:update');
  }

  redirect(await localizedTarget(target));
}

// ---------------------------------------------------------------------------
// News media library
// ---------------------------------------------------------------------------

export async function updateNewsMediaAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('news.media.manage');
  let target = '/admin/news/media?updated=1';

  try {
    await enforceLimit('contentWrite', admin.id);
    await updateNewsMedia({
      id: readString(formData, 'mediaId'),
      altText: readString(formData, 'altText'),
      caption: readString(formData, 'caption'),
    });
    revalidatePath('/admin/news/media');
  } catch (error) {
    target = failure('/admin/news/media', error, 'action:admin:news:media:update');
  }

  redirect(target);
}

export async function deleteNewsMediaAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('news.media.manage');
  const mediaId = readString(formData, 'mediaId');
  let target = '/admin/news/media?deleted=1';

  try {
    await enforceLimit('contentWrite', admin.id);
    await getNewsMedia(mediaId);
    await deleteNewsMedia(mediaId);
    revalidatePath('/admin/news/media');
  } catch (error) {
    target = failure('/admin/news/media', error, 'action:admin:news:media:delete');
  }

  redirect(target);
}


// ---------------------------------------------------------------------------
// Developer access applications
// ---------------------------------------------------------------------------

export async function decideDeveloperApplicationAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('developer.manage');
  const applicationId = readString(formData, 'applicationId');
  const decision = readString(formData, 'decision');
  const notes = readString(formData, 'notes').trim();
  let target: string;

  try {
    if (decision !== 'APPROVED' && decision !== 'REJECTED') {
      throw new AuthError('Ungültige Entscheidung.', 400, 'VALIDATION_ERROR');
    }

    await enforceLimit('adminUserWrite', admin.id);

    await decideDeveloperApplication({
      actorId: admin.id,
      applicationId,
      decision,
      notes: notes || undefined,
      reauth: { sessionId: admin.sessionId, token: await getReauthTokenFromCookies() },
      userAgent: (await meta()).userAgent,
    });

    revalidatePath('/admin/developer-applications');
    revalidatePath('/admin/users');
    revalidatePath('/account/developer');
    target = `/admin/developer-applications?decided=${encodeURIComponent(decision)}`;
  } catch (error) {
    target = failure('/admin/developer-applications', error, 'action:admin:developer-application');
  }

  redirect(target);
}

// ---------------------------------------------------------------------------
// Reports, takedowns and account suspensions
// ---------------------------------------------------------------------------

export async function reportDecisionAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('reports.manage');
  const reportId = readString(formData, 'reportId');
  const decision = readString(formData, 'decision');
  const notes = readString(formData, 'notes').trim();
  const days = Number.parseInt(readString(formData, 'suspendDays'), 10);
  let target: string;

  const common = {
    actorId: admin.id,
    reportId,
    notes: notes || undefined,
    userAgent: (await meta()).userAgent,
  };

  try {
    await enforceLimit('moderationDecision', admin.id);

    switch (decision) {
      case 'DISMISS':
        await dismissReport(common);
        break;
      case 'REMOVE':
        await removeReportedContent(common);
        break;
      case 'WARN':
        await warnReportedAccount(common);
        break;
      case 'SUSPEND':
        await suspendReportedAccount({
          ...common,
          until:
            Number.isFinite(days) && days > 0
              ? Temporal.Now.instant().add({ hours: days * 24 })
              : null,
        });
        break;
      default:
        throw new AuthError('Ungültige Entscheidung.', 400, 'VALIDATION_ERROR');
    }

    revalidatePath('/admin/reports');
    revalidateCatalogue();
    target = `/admin/reports?decided=${encodeURIComponent(decision)}`;
  } catch (error) {
    target = failure('/admin/reports', error, 'action:admin:report-decision');
  }

  redirect(target);
}

export async function removeCatalogEntryAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('moderation.decide');
  const kind = reviewTargetSchema.safeParse(readString(formData, 'kind'));
  const entryId = readString(formData, 'entryId');
  const notes = readString(formData, 'notes').trim();
  const detailPath = `/admin/moderation/${kind.success ? kind.data : 'PLUGIN'}/${entryId}`;
  let target: string;

  try {
    if (!kind.success || !entryId) {
      throw new AuthError('Ungültiges Ziel.', 400, 'VALIDATION_ERROR');
    }

    await enforceLimit('moderationDecision', admin.id);
    await removeCatalogEntry({
      actorId: admin.id,
      kind: kind.data,
      entryId,
      notes,
      userAgent: (await meta()).userAgent,
    });

    revalidatePath('/admin/moderation');
    revalidateCatalogue();
    target = '/admin/moderation?removed=1';
  } catch (error) {
    target = failure(detailPath, error, 'action:admin:catalog-remove');
  }

  redirect(target);
}

export async function suspendAccountAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('users.suspend');
  const userId = readString(formData, 'userId');
  const reason = readString(formData, 'reason').trim();
  const days = Number.parseInt(readString(formData, 'days'), 10);
  const detailPath = `/admin/users/${userId}`;
  let target: string;

  try {
    await enforceLimit('adminUserWrite', admin.id);
    await suspendAccount({
      actorId: admin.id,
      targetUserId: userId,
      reason,
      until:
        Number.isFinite(days) && days > 0
          ? Temporal.Now.instant().add({ hours: days * 24 })
          : null,
      userAgent: (await meta()).userAgent,
    });

    revalidatePath('/admin/users');
    revalidatePath(detailPath);
    target = `${detailPath}?suspended=1`;
  } catch (error) {
    target = failure(detailPath, error, 'action:admin:suspend-account');
  }

  redirect(target);
}

export async function liftSuspensionAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('users.suspend');
  const userId = readString(formData, 'userId');
  const reason = readString(formData, 'reason').trim();
  const detailPath = `/admin/users/${userId}`;
  let target: string;

  try {
    await enforceLimit('adminUserWrite', admin.id);
    await liftSuspension({
      actorId: admin.id,
      targetUserId: userId,
      reason,
      userAgent: (await meta()).userAgent,
    });

    revalidatePath('/admin/users');
    revalidatePath(detailPath);
    target = `${detailPath}?lifted=1`;
  } catch (error) {
    target = failure(detailPath, error, 'action:admin:lift-suspension');
  }

  redirect(target);
}

export async function verifyEmailManuallyAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('users.verify_email');
  const userId = readString(formData, 'userId');
  const detailPath = `/admin/users/${userId}`;
  let target: string;

  try {
    await enforceLimit('adminUserWrite', admin.id);
    await verifyUserEmailManually({
      actorId: admin.id,
      targetUserId: userId,
      userAgent: (await meta()).userAgent,
    });

    revalidatePath('/admin/users');
    revalidatePath(detailPath);
    target = `${detailPath}?verified=1`;
  } catch (error) {
    target = failure(detailPath, error, 'action:admin:verify-email');
  }

  redirect(target);
}

// Alias
export const manuallyVerifyEmailAction = verifyEmailManuallyAction;

// ---------------------------------------------------------------------------
// Legal documents
// ---------------------------------------------------------------------------

const LEGAL_TYPES = ['IMPRESSUM', 'DATENSCHUTZ', 'NUTZUNGSBEDINGUNGEN'] as const;
type LegalType = (typeof LEGAL_TYPES)[number];

function parseLegalType(value: string): LegalType {
  if ((LEGAL_TYPES as readonly string[]).includes(value)) return value as LegalType;
  throw new AuthError('Ungültiger Dokumenttyp.', 400, 'VALIDATION_ERROR');
}

export async function saveLegalDraftAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('system.legal.manage');
  const type = parseLegalType(readString(formData, 'type'));
  const documentId = readString(formData, 'documentId').trim();
  const content = readString(formData, 'content');
  const changeDescription = readString(formData, 'changeDescription').trim();
  const requiresConsent = readString(formData, 'requiresConsent') === 'true';
  const title = readString(formData, 'title').trim();
  let target: string;
  try {
    await enforceLimit('contentWrite', admin.id);
    if (documentId) {
      await updateLegalDocumentDraft({
        actorId: admin.id,
        documentId,
        content,
        title: title || null,
        changeDescription: changeDescription || null,
        requiresConsent,
        meta: await meta(),
      });
    } else {
      const created = await createLegalDocumentDraft({
        actorId: admin.id,
        type,
        content,
        title: title || null,
        changeDescription: changeDescription || null,
        requiresConsent,
        meta: await meta(),
      });
      target = `/admin/legal/${type}?draft=${created.id}`;
      revalidatePath(`/admin/legal/${type}`);
      redirect(target);
      return;
    }
    revalidatePath(`/admin/legal/${type}`);
    target = `/admin/legal/${type}?saved=1`;
  } catch (error) {
    target = failure(`/admin/legal/${type}`, error, 'action:admin:legal:save');
  }
  redirect(target);
}

export async function createLegalTemplateDraftAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('system.legal.manage');
  const type = parseLegalType(readString(formData, 'type'));
  let target: string;
  try {
    await enforceLimit('contentWrite', admin.id);
    const details = getLegalDetails();
    if (!details.complete) {
      throw new AuthError(
        `Vorlage nicht erzeugt: Es fehlen ${details.missing.length} Pflichtangaben (${details.missing.join(', ')}).`,
        400,
        'LEGAL_DETAILS_MISSING',
      );
    }

    const created = await createLegalDocumentDraft({
      actorId: admin.id,
      type,
      content: renderLegalTemplate(type, details, {
        mailDeliveryConfigured: isMailDeliveryConfigured(),
        translationConfigured: isTranslationConfigured(),
      }),
      title: LEGAL_PAGE_LABELS[type],
      changeDescription: 'Aus der eingebauten Vorlage erzeugt',
      meta: await meta(),
    });
    revalidatePath(`/admin/legal/${type}`);
    target = `/admin/legal/${type}?draft=${created.id}&template=1`;
  } catch (error) {
    target = failure(`/admin/legal/${type}`, error, 'action:admin:legal:template');
  }
  redirect(target);
}

export async function publishLegalAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('system.legal.manage');
  const type = parseLegalType(readString(formData, 'type'));
  const documentId = readString(formData, 'documentId').trim();
  const content = readString(formData, 'content');
  const changeDescription = readString(formData, 'changeDescription').trim();
  const requiresConsent = readString(formData, 'requiresConsent') === 'true';
  const title = readString(formData, 'title').trim();
  let target: string;
  try {
    await enforceLimit('contentWrite', admin.id);
    if (documentId) {
      await publishLegalDocument({
        actorId: admin.id,
        documentId,
        changeDescription: changeDescription || null,
        requiresConsent,
        title: title || null,
        content,
        meta: await meta(),
      });
    } else {
      await publishLegalDocument({
        actorId: admin.id,
        type,
        content,
        changeDescription: changeDescription || null,
        requiresConsent,
        title: title || null,
        meta: await meta(),
      });
    }
    revalidatePath(`/admin/legal/${type}`);
    revalidateLegalDocument(type);
    target = `/admin/legal/${type}?published=1`;
  } catch (error) {
    target = failure(`/admin/legal/${type}`, error, 'action:admin:legal:publish');
  }
  redirect(target);
}

export async function restoreLegalVersionAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('system.legal.manage');
  const type = parseLegalType(readString(formData, 'type'));
  const versionId = readString(formData, 'versionId');
  let target: string;
  try {
    await enforceLimit('contentWrite', admin.id);
    const restored = await restoreLegalDocumentVersion({
      actorId: admin.id,
      versionId,
      meta: await meta(),
    });
    revalidatePath(`/admin/legal/${type}`);
    target = `/admin/legal/${type}?draft=${restored.id}`;
  } catch (error) {
    target = failure(`/admin/legal/${type}`, error, 'action:admin:legal:restore');
  }
  redirect(target);
}

export async function markPrivacyImpactAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('system.legal.manage');
  const area = readString(formData, 'area').trim();
  const description = readString(formData, 'description').trim();
  let target = '/admin/legal?privacyMarked=1';
  try {
    await enforceLimit('contentWrite', admin.id);
    await markPrivacyRelevantChange({
      actorId: admin.id,
      area: area || 'Allgemein',
      description,
      meta: await meta(),
    });
    revalidatePath('/admin/legal');
  } catch (error) {
    target = failure('/admin/legal', error, 'action:admin:legal:privacy');
  }
  redirect(target);
}


// ---------------------------------------------------------------------------
// Role permission bundles and per-user permission overrides (Phase 2)
// ---------------------------------------------------------------------------

export async function updateRolePermissionAction(formData: FormData): Promise<void> {
  // SYSTEM_ADMIN needs `roles.manage`; ADMIN manages USER/DEVELOPER bundles via
  // `roles.assign`/`roles.revoke` + own permission. The service enforces both.
  const admin = await requireAnyPermissionSession(['roles.manage', 'roles.assign', 'roles.revoke']);
  const role = readString(formData, 'role');
  const permissionKey = readString(formData, 'permissionKey');
  const granted = readString(formData, 'granted') === 'true';
  const reason = readString(formData, 'reason').trim();
  let target: string;

  try {
    if (role !== 'USER' && role !== 'DEVELOPER' && role !== 'ADMIN') {
      throw new AuthError('Ungültige Rolle.', 400, 'VALIDATION_ERROR');
    }

    await enforceLimit('adminUserWrite', admin.id);
    const headerBag = await headers();
    await setRolePermission({
      actorId: admin.id,
      role,
      permissionKey,
      granted,
      reason,
      reauth: { sessionId: admin.sessionId, token: await getReauthTokenFromCookies() },
      ipAddress: headerBag.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      userAgent: headerBag.get('user-agent') ?? null,
    });

    revalidatePath('/admin/roles');
    revalidatePath('/admin');
    target = '/admin/roles?updated=1';
  } catch (error) {
    target = failure('/admin/roles', error, 'action:admin:role-permission');
  }

  redirect(target);
}

export async function setUserPermissionOverrideAction(formData: FormData): Promise<void> {
  const admin = await requireAnyPermissionSession(['roles.assign', 'roles.revoke']);
  const userId = readString(formData, 'userId');
  const permissionKey = readString(formData, 'permissionKey');
  const effect = readString(formData, 'effect');
  const reason = readString(formData, 'reason').trim();
  const expiresRaw = readString(formData, 'expiresAt').trim();
  const detailPath = `/admin/users/${userId}`;
  let target: string;

  try {
    if (!userId) {
      throw new AuthError('Benutzerkonto fehlt.', 400, 'VALIDATION_ERROR');
    }
    if (effect !== 'GRANT' && effect !== 'DENY' && effect !== 'NONE') {
      throw new AuthError('Ungültige Wirkung.', 400, 'VALIDATION_ERROR');
    }

    let expiresAt: Temporal.Instant | null = null;
    if (effect !== 'NONE' && expiresRaw) {
      const parsed = new Date(expiresRaw);
      if (!Number.isFinite(parsed.getTime())) {
        throw new AuthError('Ungültiges Ablaufdatum.', 400, 'VALIDATION_ERROR');
      }
      expiresAt = Temporal.Instant.from(parsed.toISOString());
    }

    await enforceLimit('adminUserWrite', admin.id);
    const headerBag = await headers();
    await setUserPermissionOverride({
      actorId: admin.id,
      targetUserId: userId,
      permissionKey,
      effect: effect as PermissionEffect | 'NONE',
      reason,
      expiresAt,
      reauth: { sessionId: admin.sessionId, token: await getReauthTokenFromCookies() },
      ipAddress: headerBag.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      userAgent: headerBag.get('user-agent') ?? null,
    });

    revalidatePath('/admin/users');
    revalidatePath('/admin/roles');
    revalidatePath(detailPath);
    target = `${detailPath}?permissionChanged=1`;
  } catch (error) {
    target = failure(detailPath, error, 'action:admin:user-permission');
  }

  redirect(target);
}

// ---------------------------------------------------------------------------
// Central system notifications
// ---------------------------------------------------------------------------

export async function sendSystemNotificationAction(formData: FormData): Promise<void> {
  const admin = await requireAdminSession('system.notifications.manage');
  const message = readString(formData, 'message').trim();
  const audienceRaw = readString(formData, 'audience');
  const priorityRaw = readString(formData, 'priority');
  const linkPath = readString(formData, 'linkPath').trim();
  const dedupeKey = readString(formData, 'dedupeKey').trim();
  const path = '/admin/notifications';
  let target: string;

  try {
    await enforceLimit('notificationBroadcast', admin.id);

    if (
      !NOTIFICATION_PRIORITIES.includes(priorityRaw as NotificationPriority)
    ) {
      throw new AuthError('Ungültige Priorität.', 400, 'VALIDATION_ERROR');
    }

    let audience: SystemAnnouncementAudience;
    if (audienceRaw === 'ALL') {
      audience = { type: 'ALL' };
    } else if (audienceRaw.startsWith('ROLE:')) {
      const role = audienceRaw.slice('ROLE:'.length);
      if (!['USER', 'DEVELOPER', 'ADMIN', 'SYSTEM_ADMIN'].includes(role)) {
        throw new AuthError('Ungültige Empfängergruppe.', 400, 'VALIDATION_ERROR');
      }
      audience = {
        type: 'ROLE',
        role: role as 'USER' | 'DEVELOPER' | 'ADMIN' | 'SYSTEM_ADMIN',
      };
    } else {
      throw new AuthError('Ungültige Empfängergruppe.', 400, 'VALIDATION_ERROR');
    }

    const result = await sendSystemAnnouncement({
      actorId: admin.id,
      message,
      audience,
      priority: priorityRaw as NotificationPriority,
      linkPath: linkPath || null,
      dedupeKey: dedupeKey || null,
    });

    revalidatePath('/admin/notifications');
    target = `/admin/notifications?sent=1&recipients=${result.recipients}&created=${result.created}`;
  } catch (error) {
    target = failure(path, error, 'action:admin:notifications:send');
  }

  redirect(await localizedTarget(target));
}
