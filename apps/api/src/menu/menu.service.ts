import { Injectable } from '@nestjs/common';
import type { MenuProduct, MenuResponse } from '@kfe/shared';
import { PrismaService } from '../prisma/prisma.service.js';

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
  sortOrder: true,
  variants: {
    orderBy: { sortOrder: 'asc' },
    select: {
      id: true,
      name: true,
      pricePaise: true,
      mrpPaise: true,
      stockQty: true,
      lowStockThreshold: true,
      isAvailable: true,
      isDefault: true,
    },
  },
} as const;

type ProductRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  images: string[];
  isVeg: boolean;
  isBestseller: boolean;
  status: MenuProduct['status'];
  taxRateBps: number;
  variants: MenuProduct['variants'];
};

const toProduct = (p: ProductRow): MenuProduct => ({
  id: p.id,
  name: p.name,
  slug: p.slug,
  description: p.description,
  images: p.images,
  isVeg: p.isVeg,
  isBestseller: p.isBestseller,
  status: p.status,
  taxRateBps: p.taxRateBps,
  variants: p.variants,
});

@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  /** Categories in display order, each with its products and sizes. */
  async getMenu(storeId: string, opts: { includeHidden: boolean }): Promise<MenuResponse> {
    const productWhere = opts.includeHidden ? {} : { status: 'active' as const };

    const [categories, uncategorized] = await Promise.all([
      this.prisma.db.category.findMany({
        where: { storeId, ...(opts.includeHidden ? {} : { isVisible: true }) },
        orderBy: { sortOrder: 'asc' },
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
        orderBy: { sortOrder: 'asc' },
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
        products: c.products.map((pc) => toProduct(pc.product)),
      })),
      uncategorized: uncategorized.map(toProduct),
    };
  }
}
