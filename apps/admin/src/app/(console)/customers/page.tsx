'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { formatINR, type CustomerList, type CUSTOMER_SORTS } from '@kfe/shared';
import {
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Segmented,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from '@kfe/ui';
import { api } from '@/lib/api';
import { dateIST, phoneLabel } from '@/lib/format';

type Sort = (typeof CUSTOMER_SORTS)[number];

const SORTS: { value: Sort; label: string }[] = [
  { value: 'recent', label: 'Recent' },
  { value: 'orders', label: 'Most orders' },
  { value: 'spent', label: 'Top spenders' },
  { value: 'name', label: 'A–Z' },
];

const SOURCE_LABEL: Record<string, string> = {
  counter: 'Counter',
  manual: 'Phone',
  online: 'Website',
  imported: 'Imported',
};

export default function CustomersPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CustomerList | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let live = true;
    api.customers.list({ search: query || undefined, sort, page }).then(
      (r) => {
        if (!live) return;
        setData(r);
        setError(null);
      },
      (e: unknown) =>
        live && setError(e instanceof ApiRequestError ? e.message : 'Could not load customers.'),
    );
    return () => {
      live = false;
    };
  }, [query, sort, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const rows = data?.customers ?? [];

  return (
    <>
      <PageHeader
        title="Customers"
        description={
          data
            ? `${data.total} ${data.total === 1 ? 'customer' : 'customers'}${query ? ' found' : ''} · added automatically from orders`
            : 'Everyone who has ordered, with their orders and addresses'
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leading={<Search />}
          placeholder="Name or phone number"
          aria-label="Search customers"
          wrapperClassName="w-full sm:w-72"
        />
        <Segmented
          label="Sort customers"
          value={sort}
          onValueChange={(s) => {
            setSort(s);
            setPage(1);
          }}
          options={SORTS}
        />
      </div>

      {error ? (
        <Card>
          <EmptyState title="Could not load customers" description={error} />
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            title={!data ? 'Loading…' : query ? 'No one matches that search' : 'No customers yet'}
            description={
              data && !query
                ? 'Anyone who gives a phone number on a counter, phone or website order is added here.'
                : undefined
            }
          />
        </Card>
      ) : (
        <>
          <Table>
            <THead>
              <TR>
                <TH>Customer</TH>
                <TH align="right">Orders</TH>
                <TH align="right">Spent</TH>
                <TH>Last order</TH>
                <TH>Added</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((c) => (
                <TR
                  key={c.id}
                  className="cursor-pointer"
                  onClick={() => router.push(`/customers/${c.id}`)}
                >
                  <TD>
                    <p className="font-semibold">{c.name ?? 'No name'}</p>
                    <p className="text-xs text-ink-muted tabular-nums">{phoneLabel(c.phone)}</p>
                  </TD>
                  <TD align="right">{c.orderCount}</TD>
                  <TD align="right" className="font-semibold">
                    {formatINR(c.spentPaise)}
                  </TD>
                  <TD className="text-ink-soft">{c.lastOrderAt ? dateIST(c.lastOrderAt) : '—'}</TD>
                  <TD className="text-ink-soft">
                    {dateIST(c.createdAt)}
                    <span className="text-ink-muted"> · {SOURCE_LABEL[c.source] ?? c.source}</span>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          {pages > 1 ? (
            <div className="mt-3 flex items-center justify-end gap-2 text-[13px] text-ink-muted">
              <span>
                Page {page} of {pages}
              </span>
              <Button
                size="sm"
                onClick={() => setPage((p) => p - 1)}
                disabled={page <= 1}
                aria-label="Previous page"
              >
                <ChevronLeft />
              </Button>
              <Button
                size="sm"
                onClick={() => setPage((p) => p + 1)}
                disabled={page >= pages}
                aria-label="Next page"
              >
                <ChevronRight />
              </Button>
            </div>
          ) : null}
        </>
      )}
    </>
  );
}
