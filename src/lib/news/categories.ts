/**
 * Dynamic news categories.
 *
 * Categories are data, not code: administrators create, edit, sort and
 * deactivate them at runtime. The German source texts live in `NewsCategory`
 * (`name`, `description`, `seoTitle`, `seoDescription`); translations use the
 * existing `ContentTranslation` store (`entityType NewsCategory`) and the
 * existing translation engine.
 *
 * Optional presentation fields: an allowlisted icon name, a hex colour and an
 * optional category image from the existing news media library. Deactivating a
 * category hides it from filters and category URLs but never hides or deletes
 * the articles assigned to it.
 */
import { db } from '../db';
import { AuthError, ForbiddenError, NotFoundError } from '../auth-service';
import { RuleError } from '../rule-error';
import { newsCategorySchema } from '../validations';
import { getEffectivePermissionsWithOrm } from '../permission-service';
import { hasPermissionKey } from '../permissions';
import type { Role } from '../validations';
import { newsMediaUrl } from './media-service';

export type NewsCategoryRecord = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  imageId: string | null;
  imageUrl: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type CategoryRequestMeta = { ipAddress?: string | null; userAgent?: string | null };

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type CategoryRow = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  imageId: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: Temporal.Instant;
  updatedAt: Temporal.Instant;
};

export class NewsCategoryConflictError extends AuthError {
  constructor(message = 'Dieser Kategorie-Slug ist bereits vergeben.', code = 'SLUG_EXISTS') {
    super(message, 409, code);
    this.name = 'NewsCategoryConflictError';
  }
}

function toRecord(row: CategoryRow): NewsCategoryRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? null,
    icon: row.icon ?? null,
    color: row.color ?? null,
    imageId: row.imageId ?? null,
    imageUrl: row.imageId ? newsMediaUrl(row.imageId) : null,
    seoTitle: row.seoTitle ?? null,
    seoDescription: row.seoDescription ?? null,
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
  };
}

function parseOrThrow<T>(
  result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } },
): T {
  if (!result.success) {
    throw new AuthError(
      result.error.issues.map((issue) => issue.message).join(' '),
      400,
      'VALIDATION_ERROR',
    );
  }
  return result.data;
}

async function requireCategoryManager(tx: Transaction, actorId: string): Promise<void> {
  const actor = await tx.orm.public.User.first({ id: actorId });
  if (!actor) {
    throw new NotFoundError('Benutzerkonto nicht gefunden.');
  }
  const effective = await getEffectivePermissionsWithOrm(tx.orm, {
    id: actor.id,
    role: actor.role as Role,
  });
  if (!hasPermissionKey(effective, 'news.categories.manage')) {
    throw new ForbiddenError(
      'Für die Kategorieverwaltung ist die Berechtigung „news.categories.manage“ erforderlich.',
    );
  }
}

async function assertCategoryImage(tx: Transaction, imageId: string | null | undefined): Promise<void> {
  if (!imageId) return;
  const media = await tx.orm.public.NewsMedia.first({ id: imageId });
  if (!media) {
    throw new AuthError('Das gewählte Kategoriebild wurde nicht gefunden.', 400, 'VALIDATION_ERROR');
  }
}

async function writeAudit(
  tx: Transaction,
  actorId: string,
  action: string,
  details: unknown,
  meta?: CategoryRequestMeta,
): Promise<void> {
  await tx.orm.public.AuditLog.create({
    userId: actorId,
    action,
    details: details ? JSON.stringify(details) : null,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
  });
}

export async function listNewsCategories(): Promise<NewsCategoryRecord[]> {
  const rows = (await db.orm.public.NewsCategory.orderBy([
    (category) => category.sortOrder.asc(),
    (category) => category.name.asc(),
  ]).all()) as CategoryRow[];
  return rows.map(toRecord);
}

export async function listActiveNewsCategories(): Promise<NewsCategoryRecord[]> {
  const rows = (await db.orm.public.NewsCategory.where({ isActive: true })
    .orderBy([
      (category) => category.sortOrder.asc(),
      (category) => category.name.asc(),
    ])
    .all()) as CategoryRow[];
  return rows.map(toRecord);
}

export async function getNewsCategoryBySlug(slug: string): Promise<NewsCategoryRecord | null> {
  const row = (await db.orm.public.NewsCategory.first({ slug })) as CategoryRow | null;
  return row ? toRecord(row) : null;
}

export async function createNewsCategory(input: {
  actorId: string;
  raw: unknown;
  meta?: CategoryRequestMeta;
}): Promise<NewsCategoryRecord> {
  const data = parseOrThrow(newsCategorySchema.safeParse(input.raw));
  return db.transaction(async (tx) => {
    await requireCategoryManager(tx, input.actorId);
    const duplicate = await tx.orm.public.NewsCategory.first({ slug: data.slug });
    if (duplicate) {
      throw new NewsCategoryConflictError();
    }
    await assertCategoryImage(tx, data.imageId);
    const created = (await tx.orm.public.NewsCategory.create({
      slug: data.slug,
      name: data.name,
      description: data.description ?? null,
      icon: data.icon ?? null,
      color: data.color ?? null,
      imageId: data.imageId ?? null,
      seoTitle: data.seoTitle ?? null,
      seoDescription: data.seoDescription ?? null,
      isActive: data.isActive,
      sortOrder: data.sortOrder,
    })) as CategoryRow;
    await writeAudit(
      tx,
      input.actorId,
      'NEWS_CATEGORY_CREATED',
      {
        categoryId: created.id,
        slug: created.slug,
        name: created.name,
        description: created.description,
        icon: created.icon,
        color: created.color,
        imageId: created.imageId,
        seoTitle: created.seoTitle,
        seoDescription: created.seoDescription,
        isActive: created.isActive,
        sortOrder: created.sortOrder,
      },
      input.meta,
    );
    return toRecord(created);
  });
}

export async function updateNewsCategory(input: {
  actorId: string;
  categoryId: string;
  raw: unknown;
  meta?: CategoryRequestMeta;
}): Promise<NewsCategoryRecord> {
  const data = parseOrThrow(newsCategorySchema.safeParse(input.raw));
  return db.transaction(async (tx) => {
    await requireCategoryManager(tx, input.actorId);
    const existing = (await tx.orm.public.NewsCategory.where({ id: input.categoryId })
      .forUpdate()
      .first()) as CategoryRow | null;
    if (!existing) {
      throw new NotFoundError('Kategorie nicht gefunden.');
    }
    if (data.slug !== existing.slug) {
      const duplicate = await tx.orm.public.NewsCategory.first({ slug: data.slug });
      if (duplicate && duplicate.id !== existing.id) {
        throw new NewsCategoryConflictError();
      }
      // Slugs are part of public category URLs; changing one while articles use
      // it would break existing links silently. Require deactivation first.
      const used = await tx.orm.public.News.where({ categoryId: existing.id }).select('id').all();
      if (used.length > 0) {
        throw new RuleError(
          'Der Slug einer verwendeten Kategorie kann nicht geändert werden. Lege eine neue Kategorie an oder deaktiviere diese.',
        );
      }
    }

    // Optional fields omitted by older API clients keep their current value.
    const next = {
      slug: data.slug,
      name: data.name,
      description: data.description === undefined ? existing.description : data.description,
      icon: data.icon === undefined ? existing.icon : data.icon,
      color: data.color === undefined ? existing.color : data.color,
      imageId: data.imageId === undefined ? existing.imageId : data.imageId,
      seoTitle: data.seoTitle === undefined ? existing.seoTitle : data.seoTitle,
      seoDescription:
        data.seoDescription === undefined ? existing.seoDescription : data.seoDescription,
      isActive: data.isActive,
      sortOrder: data.sortOrder,
    };
    if (next.imageId !== existing.imageId) {
      await assertCategoryImage(tx, next.imageId);
    }

    await tx.orm.public.NewsCategory.where({ id: existing.id }).update(next);
    const updated = (await tx.orm.public.NewsCategory.first({ id: existing.id })) as CategoryRow | null;
    if (!updated) {
      throw new NotFoundError('Kategorie nicht gefunden.');
    }
    await writeAudit(
      tx,
      input.actorId,
      'NEWS_CATEGORY_UPDATED',
      {
        categoryId: existing.id,
        slug: updated.slug,
        changed: {
          name: existing.name !== updated.name,
          slug: existing.slug !== updated.slug,
          description: existing.description !== updated.description,
          icon: existing.icon !== updated.icon,
          color: existing.color !== updated.color,
          imageId: existing.imageId !== updated.imageId,
          seoTitle: existing.seoTitle !== updated.seoTitle,
          seoDescription: existing.seoDescription !== updated.seoDescription,
          isActive: existing.isActive !== updated.isActive,
          sortOrder: existing.sortOrder !== updated.sortOrder,
        },
      },
      input.meta,
    );
    return toRecord(updated);
  });
}
