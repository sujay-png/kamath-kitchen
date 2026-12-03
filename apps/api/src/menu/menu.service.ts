import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CategoryInput,
  CategoryPatch,
  MenuCategory,
  MenuProduct,
  MenuResponse,
  MenuVariant,
  VariantPatch,
} from '@kfe/shared';
import type { DishInputSchema } from '@kfe/shared';
import type { z } from 'zod';
import { PrismaService } from '../prisma/prisma.service.js';
import { MenuPhotos } from './menu-photos.js';

type DishData = z.output<typeof DishInputSchema>;

const variantSelect = {
  id: true,
  name: true,
  pricePaise: true,
  mrpPaise: true,
  stockQty: true,
  lowStockThreshold: true,
  isAvailable: true,
  isDefault: true,
} as const;

const productSelect = {
  id: true,
  name: true,
  slug: true,
  description: true,
  images: true,
  isVeg: true,
  isBestseller: true,
  status: true,
  taxRateBps: true,
  hsnCode: true,
  categories: { select: { categoryId: true } },
  variants: { orderBy: { sortOrder: 'asc' }, select: variantSelect },
} as const;

type ProductRow = Omit<MenuProduct, 'categoryIds'> & { categories: { categoryId: string }[] };

const toProduct = ({ categories, ...p }: ProductRow): MenuProduct => ({
  ...p,
  categoryIds: categories.map((c) => c.categoryId),
});

/** URL-safe slug: "Cheppi Kheeri (1 kg)" → "cheppi-kheeri-1-kg" */
export const slugify = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, ' ')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'item';

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: MenuPhotos,
  ) {}

  // ── Read ────────────────────────────────────────────

  async getMenu(storeId: string, opts: { includeHidden: boolean }): Promise<MenuResponse> {
    const productWhere = opts.includeHidden
      ? { status: { not: 'archived' as const } }
      : { status: 'active' as const };

    const [categories, uncategorized] = await Promise.all([
      this.prisma.db.category.findMany({
        where: { storeId, ...(opts.includeHidden ? {} : { isVisible: true }) },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: {
          id: true,
          name: true,
          slug: true,
          isVisible: true,
          availableFromMin: true,
          availableToMin: true,
          products: {
            where: { product: productWhere },
            orderBy: [{ sortOrder: 'asc' }],
            select: { product: { select: productSelect } },
          },
        },
      }),
      this.prisma.db.product.findMany({
        where: { storeId, categories: { none: {} }, ...productWhere },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: productSelect,
      }),
    ]);

    return {
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        isVisible: c.isVisible,
        availableFromMin: c.availableFromMin,
        availableToMin: c.availableToMin,
        products: c.products.map((pc) => toProduct(pc.product as ProductRow)),
      })),
      uncategorized: uncategorized.map((p) => toProduct(p as ProductRow)),
    };
  }

  // ── Dishes ──────────────────────────────────────────

  async createDish(storeId: string, input: DishData): Promise<MenuProduct> {
    await this.assertCategories(storeId, input.categoryIds);
    this.photos.assertOwn(storeId, input.images);
    const slug = await this.uniqueSlug(storeId, input.name);
    const product = await this.prisma.db.$transaction(async (tx) => {
      const last = await tx.product.aggregate({ where: { storeId }, _max: { sortOrder: true } });
      return tx.product.create({
        data: {
          storeId,
          slug,
          name: input.name,
          description: input.description ?? null,
          isVeg: input.isVeg,
          isBestseller: input.isBestseller,
          status: input.status,
          taxRateBps: input.taxRateBps,
          hsnCode: input.hsnCode ?? null,
          images: input.images ?? [],
          sortOrder: (last._max.sortOrder ?? 0) + 1,
          categories: { create: input.categoryIds.map((categoryId) => ({ categoryId })) },
          variants: {
            create: input.variants.map((v, i) => ({
              name: v.name,
              pricePaise: v.pricePaise,
              mrpPaise: v.mrpPaise ?? null,
              stockQty: v.stockQty ?? null,
              lowStockThreshold: v.lowStockThreshold ?? 5,
              isAvailable: v.isAvailable ?? true,
              isDefault: i === 0,
              sortOrder: i + 1,
            })),
          },
        },
        select: productSelect,
      });
    });
    return toProduct(product as ProductRow);
  }

  async updateDish(storeId: string, id: string, input: DishData): Promise<MenuProduct> {
    const existing = await this.prisma.db.product.findFirst({
      where: { id, storeId },
      select: { id: true, name: true, images: true, variants: { select: { id: true } } },
    });
    if (!existing)
      throw new NotFoundException({ code: 'dish_not_found', message: 'Dish not found.' });
    await this.assertCategories(storeId, input.categoryIds);
    // Photos already on the dish stay allowed (imported ones live under the same prefix).
    this.photos.assertOwn(
      storeId,
      input.images?.filter((u) => !existing.images.includes(u)),
    );

    const known = new Set(existing.variants.map((v) => v.id));
    const unknown = input.variants.find((v) => v.id && !known.has(v.id));
    if (unknown) {
      throw new BadRequestException({
        code: 'variant_mismatch',
        message: 'A size does not belong to this dish.',
      });
    }
    const keep = new Set(input.variants.flatMap((v) => (v.id ? [v.id] : [])));
    const slug =
      existing.name === input.name ? undefined : await this.uniqueSlug(storeId, input.name, id);

    const product = await this.prisma.db.$transaction(async (tx) => {
      // Sizes removed in the form. Past orders keep their own name/price snapshot.
      await tx.variant.deleteMany({ where: { productId: id, id: { notIn: [...keep] } } });
      // Free up names first so renames between existing sizes don't collide.
      for (const v of input.variants) {
        if (v.id) await tx.variant.update({ where: { id: v.id }, data: { name: `__tmp_${v.id}` } });
      }
      for (const [i, v] of input.variants.entries()) {
        const data = {
          name: v.name,
          pricePaise: v.pricePaise,
          mrpPaise: v.mrpPaise ?? null,
          stockQty: v.stockQty ?? null,
          lowStockThreshold: v.lowStockThreshold ?? 5,
          isAvailable: v.isAvailable ?? true,
          isDefault: i === 0,
          sortOrder: i + 1,
        };
        if (v.id) await tx.variant.update({ where: { id: v.id }, data });
        else await tx.variant.create({ data: { ...data, productId: id } });
      }
      await tx.productCategory.deleteMany({ where: { productId: id } });
      if (input.categoryIds.length) {
        await tx.productCategory.createMany({
          data: input.categoryIds.map((categoryId) => ({ productId: id, categoryId })),
        });
      }
      return tx.product.update({
        where: { id },
        data: {
          ...(slug ? { slug } : {}),
          name: input.name,
          description: input.description ?? null,
          isVeg: input.isVeg,
          isBestseller: input.isBestseller,
          status: input.status,
          taxRateBps: input.taxRateBps,
          hsnCode: input.hsnCode ?? null,
          ...(input.images ? { images: input.images } : {}),
        },
        select: productSelect,
      });
    });
    if (input.images) {
      const dropped = existing.images.filter((u) => !input.images!.includes(u));
      if (dropped.length) void this.photos.remove(storeId, dropped);
    }
    return toProduct(product as ProductRow);
  }

  /** Quick edits from the menu list: sold-out switch, stock count, price. */
  async patchVariant(storeId: string, id: string, patch: VariantPatch): Promise<MenuVariant> {
    const found = await this.prisma.db.variant.findFirst({
      where: { id, product: { storeId } },
      select: { id: true },
    });
    if (!found) throw new NotFoundException({ code: 'size_not_found', message: 'Size not found.' });
    return this.prisma.db.variant.update({
      where: { id },
      data: {
        ...(patch.isAvailable !== undefined ? { isAvailable: patch.isAvailable } : {}),
        ...(patch.stockQty !== undefined ? { stockQty: patch.stockQty } : {}),
        ...(patch.pricePaise !== undefined ? { pricePaise: patch.pricePaise } : {}),
      },
      select: variantSelect,
    });
  }

  // ── Categories ──────────────────────────────────────

  async createCategory(storeId: string, input: CategoryInput): Promise<MenuCategory> {
    const slug = await this.uniqueCategorySlug(storeId, input.name);
    const last = await this.prisma.db.category.aggregate({
      where: { storeId },
      _max: { sortOrder: true },
    });
    const c = await this.prisma.db.category.create({
      data: {
        storeId,
        slug,
        name: input.name,
        isVisible: input.isVisible ?? true,
        availableFromMin: input.availableFromMin ?? null,
        availableToMin: input.availableToMin ?? null,
        sortOrder: (last._max.sortOrder ?? 0) + 1,
      },
    });
    return { ...this.categoryDto(c), products: [] };
  }

  async updateCategory(
    storeId: string,
    id: string,
    patch: CategoryPatch,
  ): Promise<Omit<MenuCategory, 'products'>> {
    const found = await this.prisma.db.category.findFirst({
      where: { id, storeId },
      select: { id: true },
    });
    if (!found)
      throw new NotFoundException({ code: 'category_not_found', message: 'Category not found.' });
    const c = await this.prisma.db.category.update({
      where: { id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.isVisible !== undefined ? { isVisible: patch.isVisible } : {}),
        ...(patch.availableFromMin !== undefined
          ? { availableFromMin: patch.availableFromMin }
          : {}),
        ...(patch.availableToMin !== undefined ? { availableToMin: patch.availableToMin } : {}),
      },
    });
    return this.categoryDto(c);
  }

  async reorderCategories(storeId: string, ids: string[]): Promise<void> {
    const owned = await this.prisma.db.category.count({ where: { storeId, id: { in: ids } } });
    if (owned !== new Set(ids).size) {
      throw new BadRequestException({
        code: 'category_mismatch',
        message: 'Unknown category in the list.',
      });
    }
    await this.prisma.db.$transaction(
      ids.map((id, i) =>
        this.prisma.db.category.update({ where: { id }, data: { sortOrder: i + 1 } }),
      ),
    );
  }

  // ── Helpers ─────────────────────────────────────────

  private categoryDto(c: {
    id: string;
    name: string;
    slug: string;
    isVisible: boolean;
    availableFromMin: number | null;
    availableToMin: number | null;
  }) {
    return {
      id: c.id,
      name: c.name,
      slug: c.slug,
      isVisible: c.isVisible,
      availableFromMin: c.availableFromMin,
      availableToMin: c.availableToMin,
    };
  }

  private async assertCategories(storeId: string, ids: string[]): Promise<void> {
    if (!ids.length) return;
    const n = await this.prisma.db.category.count({ where: { storeId, id: { in: ids } } });
    if (n !== new Set(ids).size) {
      throw new BadRequestException({
        code: 'category_mismatch',
        message: 'Pick categories from this store.',
      });
    }
  }

  private async uniqueSlug(storeId: string, name: string, exceptId?: string): Promise<string> {
    const base = slugify(name);
    const taken = await this.prisma.db.product.findMany({
      where: {
        storeId,
        slug: { startsWith: base },
        ...(exceptId ? { id: { not: exceptId } } : {}),
      },
      select: { slug: true },
    });
    return nextFree(base, new Set(taken.map((t) => t.slug)));
  }

  private async uniqueCategorySlug(storeId: string, name: string): Promise<string> {
    const base = slugify(name);
    const taken = await this.prisma.db.category.findMany({
      where: { storeId, slug: { startsWith: base } },
      select: { slug: true },
    });
    return nextFree(base, new Set(taken.map((t) => t.slug)));
  }
}

function nextFree(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) if (!taken.has(`${base}-${i}`)) return `${base}-${i}`;
}
