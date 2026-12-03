/**
 * Legacy (Shoopy) menu + customer import — P1-19, spec §13.
 *
 *   node packages/db/scripts/import-legacy.ts plan   [--in data/legacy/shoopy-products.csv]
 *       → data/legacy/review.csv  (one row per dish size; duplicates merged, notes say why)
 *   node packages/db/scripts/import-legacy.ts apply  --env apps/api/.env --project <ref>
 *       → replaces the sample menu with review.csv (rows with keep=no skipped) + imports customers.csv
 *   node packages/db/scripts/import-legacy.ts photos --env apps/api/.env --project <ref>
 *       → copies Shoopy photos into Supabase Storage (bucket "menu") and saves them on the dishes
 *
 * apply replaces the sample menu: matching dishes lose the sample descriptions, bestseller marks
 * and category hours (Shoopy has none). Run it before staff start editing the menu here.
 * The client can edit review.csv in Excel (dish name, size, price, keep) before `apply`.
 * `--project` must match the database in the env file, so live is never hit by accident.
 * Client data lives in /data (git-ignored): never commit it.
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const STORE_SLUG = 'kamath-food-express';
const DEFAULT_HSN = '996331'; // restaurant service, as in the seed
const MAX_PHOTOS = 4;
const BUCKET = 'menu';

// ---------- CSV ----------

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (c !== '\r') field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

function readRecords(file: string): Record<string, string>[] {
  const [head, ...rows] = parseCsv(fs.readFileSync(file, 'utf8'));
  return rows.map((r) => Object.fromEntries(head.map((k, i) => [k.trim(), (r[i] ?? '').trim()])));
}

function csvCell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------- names, sizes ----------

const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** "DAALI TOVE" → "Daali Tove"; words without vowels (BFT) stay upper case. */
export function titleCase(s: string): string {
  return clean(s)
    .replace(/\s*,\s*/g, ', ')
    .toLowerCase()
    .replace(/[a-z0-9]+/g, (w) =>
      /^[^aeiouy]+$/.test(w) && /[a-z]/.test(w) && w.length > 1
        ? w.toUpperCase()
        : w[0].toUpperCase() + w.slice(1),
    );
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const GRAM = '(?:G|GM|GMS|GRM|GRMS|GRAM|GRAMS)';

/** "500gm" / "1000GRM" / "1 kg" → "500 g" / "1 kg"; Half/Full/Small/Big kept; unknown → null. */
export function normaliseSize(raw: string): string | null {
  const s = clean(raw).toUpperCase();
  if (!s) return null;
  let m = new RegExp(`^(\\d+(?:\\.\\d+)?)\\s*${GRAM}$`).exec(s);
  if (m) {
    const g = Number(m[1]);
    return g >= 1000 && g % 1000 === 0 ? `${g / 1000} kg` : `${g} g`;
  }
  m = /^(\d+(?:\.\d+)?)\s*(?:KG|KGS)$/.exec(s);
  if (m) return `${Number(m[1])} kg`;
  m = /^(\d+)\s*(?:PC|PCS|PIECES?)$/.exec(s);
  if (m) return `${m[1]} pcs`;
  if (/^(HALF|FULL|SMALL|BIG|REGULAR)$/.test(s)) return titleCase(s);
  m = new RegExp(`^(SMALL|BIG)\\s+(\\d+)\\s*${GRAM}$`).exec(s);
  if (m) return `${titleCase(m[1])} (${m[2]} g)`;
  return null;
}

/** Splits a size written into the name: "GUJJE KABAB HALF" → ["GUJJE KABAB", "Half"]. */
export function splitNameSize(name: string): { base: string; size: string | null } {
  const n = clean(name).toUpperCase();
  const patterns = [
    new RegExp(`^(.*?)\\s*-?\\s*((?:SMALL|BIG)\\s+\\d+\\s*${GRAM})$`),
    new RegExp(`^(.*?)\\s*-?\\s*(\\d+(?:\\.\\d+)?\\s*(?:${GRAM}|KG|KGS))$`),
    /^(.*?)\s*-?\s*(\d+\s*(?:PC|PCS|PIECES?))$/,
    /^(.*?)\s+(HALF|FULL|SMALL|BIG)$/,
  ];
  for (const re of patterns) {
    const m = re.exec(n);
    if (m && m[1].trim().length >= 3) return { base: m[1].trim(), size: normaliseSize(m[2]) };
  }
  return { base: n, size: null };
}

/** Sort sizes small → large: Regular, Small, Half, grams/kg/pcs by amount, Full, Big. */
export function sizeRank(size: string): number {
  const s = size.toLowerCase();
  if (s === 'regular') return 0;
  if (s.startsWith('small')) return 1;
  if (s === 'half') return 2;
  const m = /^(\d+(?:\.\d+)?) (g|kg|pcs)$/.exec(s);
  if (m) return 10 + Number(m[1]) * (m[2] === 'kg' ? 1000 : 1);
  if (s === 'full') return 100000;
  if (s.startsWith('big')) return 100001;
  return 50000;
}

const rupeesToPaise = (s: string) => Math.round(Number(s || '0') * 100);

function levenshtein(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[a.length][b.length];
}

// ---------- plan ----------

type Src = {
  sku: string;
  shoopyId: string;
  base: string;
  size: string | null;
  sizeFromName: boolean;
  rawSize: string;
  pricePaise: number;
  mrpPaise: number;
  online: boolean;
  cat: string;
  sub: string;
  cat2: string;
  sub2: string;
  images: string[];
  order: number;
};

export type ReviewRow = {
  keep: 'yes' | 'no';
  dish: string;
  size: string;
  price_rs: string;
  mrp_rs: string;
  online: 'yes' | 'no';
  category: string;
  subcategory: string;
  also_in: string;
  photos: string;
  shoopy_skus: string;
  notes: string;
};

export const REVIEW_COLUMNS: (keyof ReviewRow)[] = [
  'keep',
  'dish',
  'size',
  'price_rs',
  'mrp_rs',
  'online',
  'category',
  'subcategory',
  'also_in',
  'photos',
  'shoopy_skus',
  'notes',
];

const rs = (p: number) => (p / 100).toFixed(2);

export function planFromShoopy(records: Record<string, string>[]): {
  rows: ReviewRow[];
  summary: string[];
} {
  const srcs: Src[] = records.map((r, i) => {
    const { base, size } = splitNameSize(r['Name']);
    const rawSize = r['weight-1060636'] || r['Size'] || '';
    const images = Object.keys(r)
      .filter((k) => /^Image\d+$/.test(k))
      .map((k) => r[k])
      .filter(Boolean);
    return {
      sku: r['SKU'],
      shoopyId: r['Product Id'],
      base,
      size: size ?? normaliseSize(rawSize),
      sizeFromName: size !== null,
      rawSize,
      pricePaise: rupeesToPaise(r['Sale Price']),
      mrpPaise: rupeesToPaise(r['MRP']),
      online: r['Show Online'] === 'true',
      cat: r['Category 1'],
      sub: r['Sub Category 1'],
      cat2: r['Category 2'],
      sub2: r['Sub Category 2'],
      images,
      order: i,
    };
  });

  // Rows per Shoopy product id, to spot single-size products carrying a stray weight.
  const perShoopyId = new Map<string, number>();
  for (const s of srcs) perShoopyId.set(s.shoopyId, (perShoopyId.get(s.shoopyId) ?? 0) + 1);

  const groups = new Map<string, Src[]>();
  for (const s of srcs) {
    const g = groups.get(s.base) ?? [];
    g.push(s);
    groups.set(s.base, g);
  }

  const rows: ReviewRow[] = [];
  const counts = { dishes: 0, sizes: 0, dropped: 0, conflicts: 0, hidden: 0, strayWeight: 0 };

  for (const [base, list] of groups) {
    const notesFor = new Map<Src, string[]>();
    const note = (s: Src, n: string) => notesFor.set(s, [...(notesFor.get(s) ?? []), n]);

    // A lone Shoopy product (one row, no size in its name) whose weight is the dish's only size:
    // Shoopy often left a random weight on these (Paneer Ghee Roast "250gm" at the plate price).
    if (
      list.length === 1 &&
      !list[0].sizeFromName &&
      list[0].size &&
      perShoopyId.get(list[0].shoopyId) === 1
    ) {
      note(list[0], `Shoopy had size "${list[0].rawSize}" on a one-size dish; saved as Regular`);
      list[0].size = 'Regular';
      counts.strayWeight++;
    }

    // Prefer online rows, then Shoopy's own order.
    const ordered = [...list].sort(
      (a, b) => Number(b.online) - Number(a.online) || a.order - b.order,
    );
    const labelled = new Map<string, Src>();
    const unlabelled: Src[] = [];
    const dropped: { s: Src; why: string }[] = [];

    for (const s of ordered) {
      if (!s.size) {
        unlabelled.push(s);
        continue;
      }
      const have = labelled.get(s.size);
      if (!have) labelled.set(s.size, s);
      else if (have.pricePaise === s.pricePaise)
        dropped.push({ s, why: `duplicate of ${have.sku} (same size and price)` });
      else {
        dropped.push({
          s,
          why: `same size as ${have.sku} but ₹${rs(s.pricePaise)} (kept ₹${rs(have.pricePaise)})`,
        });
        counts.conflicts++;
      }
    }
    // Several rows with no size name (Saaru: "Gms" at ₹25/50/75/100). When prices run 1:2:3:4,
    // they follow the store's usual 250 g → 1 kg ladder; otherwise name them by price.
    const fresh = unlabelled
      .filter((s) => ![...labelled.values()].some((l) => l.pricePaise === s.pricePaise))
      .sort((a, b) => a.pricePaise - b.pricePaise);
    if (fresh.length > 1 && !labelled.size) {
      const ladder =
        fresh.length === 4 && fresh.every((s, i) => s.pricePaise === fresh[0].pricePaise * (i + 1));
      fresh.forEach((s, i) => {
        s.size = ladder
          ? ['250 g', '500 g', '750 g', '1 kg'][i]
          : `Option ₹${rs(s.pricePaise).replace(/\.00$/, '')}`;
        note(
          s,
          ladder
            ? 'Shoopy had no size name; guessed from price — please confirm'
            : 'Shoopy had no size name — please name this size',
        );
        labelled.set(s.size, s);
      });
      unlabelled.splice(0, unlabelled.length, ...unlabelled.filter((s) => !fresh.includes(s)));
    }
    for (const s of unlabelled) {
      const samePrice = [...labelled.values()].find((l) => l.pricePaise === s.pricePaise);
      if (samePrice)
        dropped.push({
          s,
          why: `size "${s.rawSize || 'none'}" at ₹${rs(s.pricePaise)} = ${samePrice.size} (${samePrice.sku})`,
        });
      else if (!labelled.has('Regular')) {
        if (s.rawSize) note(s, `Shoopy size "${s.rawSize}" unclear; saved as Regular`);
        s.size = 'Regular';
        labelled.set('Regular', s);
      } else {
        dropped.push({ s, why: `no size, and ${labelled.get('Regular')!.sku} is already Regular` });
        counts.conflicts++;
      }
    }

    const kept = [...labelled.values()].sort((a, b) => sizeRank(a.size!) - sizeRank(b.size!));
    const lead = kept.find((k) => k.online) ?? kept[0];
    const dish = titleCase(base);
    const online = kept.some((k) => k.online);
    const photos = [...new Set(ordered.flatMap((s) => s.images))].slice(0, MAX_PHOTOS);
    const alsoIn = [
      ...new Set(
        list
          .filter((s) => s.cat2)
          .map((s) =>
            [titleCase(s.cat2), s.sub2 ? titleCase(s.sub2) : ''].filter(Boolean).join(' > '),
          ),
      ),
    ];
    const cats = new Set(list.map((s) => `${s.cat}|${s.sub}`));
    if (cats.size > 1)
      note(lead, `Shoopy had it in ${cats.size} categories; used ${lead.cat} > ${lead.sub || '—'}`);

    counts.dishes++;
    if (!online) counts.hidden++;
    for (const k of kept) {
      counts.sizes++;
      const n = notesFor.get(k) ?? [];
      if (!k.online && online) n.push('hidden online in Shoopy');
      rows.push({
        keep: 'yes',
        dish,
        size: k.size!,
        price_rs: rs(k.pricePaise),
        mrp_rs: k.mrpPaise > k.pricePaise ? rs(k.mrpPaise) : '',
        online: online ? 'yes' : 'no',
        category: titleCase(lead.cat || 'Other'),
        subcategory: lead.sub ? titleCase(lead.sub) : '',
        also_in: alsoIn.join('; '),
        photos: k === kept[0] ? photos.join(' ') : '',
        shoopy_skus: k.sku,
        notes: n.join('; '),
      });
    }
    for (const { s, why } of dropped) {
      counts.dropped++;
      rows.push({
        keep: 'no',
        dish,
        size: s.size ?? s.rawSize,
        price_rs: rs(s.pricePaise),
        mrp_rs: '',
        online: s.online ? 'yes' : 'no',
        category: titleCase(s.cat || 'Other'),
        subcategory: s.sub ? titleCase(s.sub) : '',
        also_in: '',
        photos: '',
        shoopy_skus: s.sku,
        notes: `merged: ${why}`,
      });
    }
  }

  // Near-identical names (typos) the client should look at.
  const names = [...groups.keys()];
  const similar: string[] = [];
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i].replace(/\s/g, '');
      const b = names[j].replace(/\s/g, '');
      if (Math.min(a.length, b.length) >= 6 && levenshtein(a, b) <= 2)
        similar.push(`${titleCase(names[i])} ↔ ${titleCase(names[j])}`);
    }
  const similarSet = new Set(similar.flatMap((p) => p.split(' ↔ ')));
  for (const r of rows)
    if (r.keep === 'yes' && similarSet.has(r.dish)) {
      const pair = similar.find((p) => p.split(' ↔ ').includes(r.dish))!;
      if (!r.notes.includes('similar name'))
        r.notes = [r.notes, `similar name: ${pair}`].filter(Boolean).join('; ');
    }

  rows.sort(
    (a, b) =>
      a.category.localeCompare(b.category) ||
      a.subcategory.localeCompare(b.subcategory) ||
      a.dish.localeCompare(b.dish) ||
      (a.keep === b.keep ? sizeRank(a.size) - sizeRank(b.size) : a.keep === 'yes' ? -1 : 1),
  );

  const summary = [
    `Shoopy rows: ${records.length}`,
    `Dishes: ${counts.dishes} (${counts.hidden} hidden online in Shoopy), sizes: ${counts.sizes}`,
    `Merged away: ${counts.dropped} rows (${counts.conflicts} with a different price — check "keep=no" rows)`,
    `One-size dishes that had a stray Shoopy weight: ${counts.strayWeight}`,
    `Similar names to check: ${similar.length}${similar.length ? '\n  ' + similar.join('\n  ') : ''}`,
  ];
  return { rows, summary };
}

function writeReview(file: string, rows: ReviewRow[]) {
  const lines = [
    REVIEW_COLUMNS.join(','),
    ...rows.map((r) => REVIEW_COLUMNS.map((c) => csvCell(r[c])).join(',')),
  ];
  fs.writeFileSync(file, '﻿' + lines.join('\r\n') + '\r\n');
}

// ---------- apply ----------

function readEnv(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

function projectRef(databaseUrl: string): string {
  const u = new URL(databaseUrl);
  return /^postgres\.(\w+)$/.exec(decodeURIComponent(u.username))?.[1] ?? u.hostname;
}

function connect(args: Map<string, string>) {
  const envFile = args.get('env');
  const project = args.get('project');
  if (!envFile || !project) throw new Error('Pass --env <file> and --project <supabase ref>.');
  const env = readEnv(envFile);
  if (!env.DATABASE_URL) throw new Error(`${envFile} has no DATABASE_URL`);
  const ref = projectRef(env.DATABASE_URL);
  if (ref !== project) throw new Error(`${envFile} points at ${ref}, not ${project}. Stopping.`);
  return { env, client: new pg.Client({ connectionString: env.DATABASE_URL }), ref };
}

export type DishPlan = {
  name: string;
  slug: string;
  online: boolean;
  category: [string, string];
  alsoIn: [string, string][];
  photos: string[];
  sizes: { name: string; pricePaise: number; mrpPaise: number | null; sku: string }[];
};

export function dishesFromReview(rows: ReviewRow[]): DishPlan[] {
  const byName = new Map<string, DishPlan>();
  const slugs = new Set<string>();
  for (const r of rows) {
    if (r.keep.toLowerCase() === 'no' || !r.dish) continue;
    const name = clean(r.dish);
    let d = byName.get(name.toLowerCase());
    if (!d) {
      let slug = slugify(name) || 'dish';
      for (let i = 2; slugs.has(slug); i++) slug = `${slugify(name)}-${i}`;
      slugs.add(slug);
      d = {
        name,
        slug,
        online: r.online.toLowerCase() !== 'no',
        category: [clean(r.category) || 'Other', clean(r.subcategory)],
        alsoIn: r.also_in
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => {
            const [c, sub] = s.split('>').map((x) => x.trim());
            return [c, sub ?? ''] as [string, string];
          }),
        photos: r.photos.split(/\s+/).filter(Boolean),
        sizes: [],
      };
      byName.set(name.toLowerCase(), d);
    } else if (r.photos && !d.photos.length) d.photos = r.photos.split(/\s+/).filter(Boolean);
    const size = clean(r.size) || 'Regular';
    if (d.sizes.some((s) => s.name.toLowerCase() === size.toLowerCase()))
      throw new Error(`review.csv: "${name}" has size "${size}" twice — set keep=no on one row`);
    const price = rupeesToPaise(r.price_rs);
    if (!Number.isFinite(price) || price <= 0)
      throw new Error(`review.csv: "${name} ${size}" has no valid price`);
    const mrp = r.mrp_rs ? rupeesToPaise(r.mrp_rs) : null;
    d.sizes.push({
      name: size,
      pricePaise: price,
      mrpPaise: mrp && mrp > price ? mrp : null,
      sku: r.shoopy_skus,
    });
  }
  for (const d of byName.values()) d.sizes.sort((a, b) => sizeRank(a.name) - sizeRank(b.name));
  return [...byName.values()];
}

export function phoneE164(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  return null;
}

async function apply(args: Map<string, string>) {
  const reviewFile = args.get('review') ?? 'data/legacy/review.csv';
  const customersFile = args.get('customers') ?? 'data/legacy/customers.csv';
  const dishes = dishesFromReview(readRecords(reviewFile) as unknown as ReviewRow[]);
  const { client, ref } = connect(args);
  await client.connect();
  try {
    await client.query('BEGIN');
    const store = (await client.query('SELECT id FROM stores WHERE slug = $1', [STORE_SLUG]))
      .rows[0];
    if (!store) throw new Error(`store ${STORE_SLUG} not found`);
    const storeId: string = store.id;

    // Categories: top level + sub category as its child.
    const catIds = new Map<string, string>(); // "parentId|name" → id
    const catSlugs = new Map<string, string>(); // id → slug
    let catSort = 0;
    async function category(name: string, parent: string | null): Promise<string> {
      const key = `${parent ?? ''}|${name.toLowerCase()}`;
      const known = catIds.get(key);
      if (known) return known;
      const slug = parent ? `${catSlugs.get(parent)}-${slugify(name)}` : slugify(name);
      const row = await client.query(
        `INSERT INTO categories (store_id, parent_id, name, slug, sort_order, is_visible, updated_at)
         VALUES ($1, $2, $3, $4, $5, true, now())
         ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name, parent_id = EXCLUDED.parent_id,
           sort_order = EXCLUDED.sort_order, is_visible = true,
           available_from_min = NULL, available_to_min = NULL, updated_at = now()
         RETURNING id`,
        [storeId, parent, name, slug, ++catSort],
      );
      catIds.set(key, row.rows[0].id);
      catSlugs.set(row.rows[0].id, slug);
      return row.rows[0].id;
    }
    // The admin menu has one level of categories (D-25): Shoopy's sub category when it has one
    // ("Palya / Upkari"), otherwise its top level ("Breakfast").
    const categoryPath = ([top, sub]: [string, string]) => category(sub || top, null);

    const keepProductIds: string[] = [];
    let sort = 0;
    // Dishes A–Z (client request); categories are put A–Z below.
    const byName = (a: string, b: string) =>
      a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true });
    dishes.sort((a, b) => byName(a.name, b.name));
    for (const d of dishes) {
      const p = await client.query(
        `INSERT INTO products (store_id, name, slug, status, hsn_code, tax_rate_bps, sort_order, updated_at)
         VALUES ($1, $2, $3, $4, $5, 500, $6, now())
         ON CONFLICT (store_id, slug) DO UPDATE SET name = EXCLUDED.name, status = EXCLUDED.status,
           sort_order = EXCLUDED.sort_order, description = NULL, is_bestseller = false,
           hsn_code = COALESCE(products.hsn_code, EXCLUDED.hsn_code), updated_at = now()
         RETURNING id`,
        [storeId, d.name, d.slug, d.online ? 'active' : 'hidden', DEFAULT_HSN, ++sort],
      );
      const productId: string = p.rows[0].id;
      keepProductIds.push(productId);

      await client.query('DELETE FROM product_categories WHERE product_id = $1', [productId]);
      const catList = [await categoryPath(d.category)];
      for (const c of d.alsoIn) catList.push(await categoryPath(c));
      for (const c of new Set(catList))
        await client.query(
          'INSERT INTO product_categories (product_id, category_id, sort_order) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
          [productId, c, sort],
        );

      const sizeNames = d.sizes.map((s) => s.name);
      // Sizes no longer in the sheet: delete when never ordered, otherwise mark unavailable.
      await client.query(
        `DELETE FROM variants v WHERE v.product_id = $1 AND NOT (v.name = ANY($2))
           AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.variant_id = v.id)`,
        [productId, sizeNames],
      );
      await client.query(
        'UPDATE variants SET is_available = false, updated_at = now() WHERE product_id = $1 AND NOT (name = ANY($2))',
        [productId, sizeNames],
      );
      for (const [i, s] of d.sizes.entries())
        await client.query(
          `INSERT INTO variants (product_id, name, sku, price_paise, mrp_paise, stock_qty, is_available, is_default, sort_order, updated_at)
           VALUES ($1, $2, $3, $4, $5, NULL, true, $6, $7, now())
           ON CONFLICT (product_id, name) DO UPDATE SET sku = EXCLUDED.sku, price_paise = EXCLUDED.price_paise,
             mrp_paise = EXCLUDED.mrp_paise, stock_qty = NULL, is_available = true, is_default = EXCLUDED.is_default,
             sort_order = EXCLUDED.sort_order, updated_at = now()`,
          [productId, s.name, s.sku || null, s.pricePaise, s.mrpPaise, i === 0, i + 1],
        );
    }

    // Sample-menu dishes not in the sheet: delete if never ordered, else archive.
    const gone = await client.query(
      `DELETE FROM products p WHERE p.store_id = $1 AND NOT (p.id = ANY($2::uuid[]))
         AND NOT EXISTS (SELECT 1 FROM order_items oi JOIN variants v ON v.id = oi.variant_id WHERE v.product_id = p.id)
       RETURNING name`,
      [storeId, keepProductIds],
    );
    const archived = await client.query(
      `UPDATE products SET status = 'archived', updated_at = now()
       WHERE store_id = $1 AND NOT (id = ANY($2::uuid[])) AND status <> 'archived' RETURNING name`,
      [storeId, keepProductIds],
    );
    const catNames = await client.query<{ id: string; name: string }>(
      'SELECT id, name FROM categories WHERE id = ANY($1::uuid[])',
      [[...catIds.values()]],
    );
    for (const [i, c] of catNames.rows.sort((a, b) => byName(a.name, b.name)).entries())
      await client.query('UPDATE categories SET sort_order = $2 WHERE id = $1', [c.id, i + 1]);

    // Empty categories not in the sheet (children first, then their emptied parents).
    const emptyCats = { rowCount: 0 };
    for (let removed = -1; removed !== 0;) {
      const r = await client.query(
        `DELETE FROM categories c WHERE c.store_id = $1 AND NOT (c.id = ANY($2::uuid[]))
           AND NOT EXISTS (SELECT 1 FROM product_categories pc WHERE pc.category_id = c.id)
           AND NOT EXISTS (SELECT 1 FROM categories k WHERE k.parent_id = c.id)`,
        [storeId, [...catIds.values()]],
      );
      removed = r.rowCount ?? 0;
      emptyCats.rowCount += removed;
    }

    // Customers (phone is the key; existing customers keep their own details).
    let customers = 0;
    if (fs.existsSync(customersFile)) {
      for (const c of readRecords(customersFile)) {
        const phone = phoneE164(c.phone ?? '');
        if (!phone) continue;
        const note =
          c.shoopy_due_rs && Number(c.shoopy_due_rs) > 0
            ? `Shoopy showed ₹${c.shoopy_due_rs} due (Dec 2026 import)`
            : null;
        const r = await client.query(
          `INSERT INTO customers (store_id, name, phone, notes, source, created_at, updated_at)
           VALUES ($1, $2, $3, $4, 'imported', COALESCE($5::timestamptz, now()), now())
           ON CONFLICT (store_id, phone) DO NOTHING RETURNING id`,
          [storeId, titleCase(c.name ?? ''), phone, note, c.added || null],
        );
        customers += r.rowCount ?? 0;
      }
    }

    await client.query('COMMIT');
    const sizes = dishes.reduce((n, d) => n + d.sizes.length, 0);
    console.log(
      `Imported into ${ref}: ${dishes.length} dishes, ${sizes} sizes, ${catIds.size} categories, ${customers} new customers.`,
    );
    console.log(
      `Removed sample dishes: ${gone.rowCount} · archived (had orders): ${archived.rowCount} · empty categories removed: ${emptyCats.rowCount}`,
    );
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    await client.end();
  }
}

// ---------- photos ----------

/** Image type from the first bytes (JPEG, PNG, WebP), or null. */
export function imageType(b: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

async function photos(args: Map<string, string>) {
  const dishes = dishesFromReview(
    readRecords(args.get('review') ?? 'data/legacy/review.csv') as unknown as ReviewRow[],
  );
  const { env, client, ref } = connect(args);
  const base = (env.SUPABASE_URL || `https://${ref}.supabase.co`).replace(/\/$/, '');
  const key = env.SUPABASE_SECRET_KEY;
  if (!base || !key) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are needed for photos');
  if (!base.includes(ref)) throw new Error(`SUPABASE_URL ${base} is not project ${ref}`);
  const headers = { authorization: `Bearer ${key}`, apikey: key };

  await client.connect();
  try {
    const storeId: string = (
      await client.query('SELECT id FROM stores WHERE slug = $1', [STORE_SLUG])
    ).rows[0].id;
    let done = 0;
    let failed = 0;
    for (const d of dishes) {
      if (!d.photos.length) continue;
      const current = await client.query(
        'SELECT id, images FROM products WHERE store_id = $1 AND slug = $2',
        [storeId, d.slug],
      );
      const product = current.rows[0];
      if (!product) continue;
      // Already copied (all of them): skip. A dish where some failed is tried again.
      const copied = (product.images as string[]).filter((u) =>
        u.includes(`/storage/v1/object/public/${BUCKET}/`),
      );
      if (copied.length >= d.photos.length) continue;
      const urls: string[] = [];
      for (const [i, src] of d.photos.entries()) {
        try {
          const res = await fetch(src);
          if (!res.ok) throw new Error(`${res.status}`);
          const bytes = Buffer.from(await res.arrayBuffer());
          // Shoopy serves some .webp files as text/plain: trust the file's own bytes.
          const type = imageType(bytes);
          if (!type) throw new Error(`not an image (${res.headers.get('content-type')})`);
          const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
          const objectPath = `${storeId}/dishes/${product.id}/shoopy-${i + 1}.${ext}`;
          const up = await fetch(`${base}/storage/v1/object/${BUCKET}/${objectPath}`, {
            method: 'POST',
            headers: {
              ...headers,
              'content-type': type,
              'x-upsert': 'true',
              'cache-control': '31536000',
            },
            body: bytes,
          });
          if (!up.ok) throw new Error(`upload ${up.status} ${await up.text()}`);
          urls.push(`${base}/storage/v1/object/public/${BUCKET}/${objectPath}`);
        } catch (e) {
          failed++;
          console.warn(`  ${d.name}: ${src} — ${(e as Error).message}`);
        }
      }
      if (urls.length) {
        await client.query('UPDATE products SET images = $2, updated_at = now() WHERE id = $1', [
          product.id,
          urls,
        ]);
        done++;
        if (done % 25 === 0) console.log(`  ${done} dishes done…`);
      }
    }
    console.log(`Photos copied for ${done} dishes into ${ref}/${BUCKET}; ${failed} images failed.`);
  } finally {
    await client.end();
  }
}

// ---------- CLI ----------

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const args = new Map<string, string>();
  for (let i = 0; i < rest.length; i++)
    if (rest[i].startsWith('--')) args.set(rest[i].slice(2), rest[++i] ?? '');

  if (cmd === 'plan') {
    const input = args.get('in') ?? 'data/legacy/shoopy-products.csv';
    const out = args.get('out') ?? path.join(path.dirname(input), 'review.csv');
    const { rows, summary } = planFromShoopy(readRecords(input));
    writeReview(out, rows);
    console.log(summary.join('\n'));
    console.log(`Review sheet: ${out}`);
  } else if (cmd === 'apply') await apply(args);
  else if (cmd === 'photos') await photos(args);
  else {
    console.log(
      'Usage: import-legacy.ts plan | apply --env <file> --project <ref> | photos --env <file> --project <ref>',
    );
    process.exitCode = 1;
  }
}

if ((import.meta as { main?: boolean }).main) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}
