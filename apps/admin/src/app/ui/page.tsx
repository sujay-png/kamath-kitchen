'use client';

import { useState } from 'react';
import { Bike, LayoutGrid, List, Plus, Printer, Search, Send, Store } from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  Drawer,
  DrawerSection,
  EmptyState,
  IconButton,
  Input,
  Kbd,
  Meta,
  Meter,
  Money,
  PageHeader,
  Segmented,
  Status,
  Switch,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  VegMark,
} from '@kfe/ui';

/**
 * Living reference for the admin UI kit (P1-02). Not linked from the app nav.
 * Visit /ui while developing to check tokens and components together.
 */
export default function UiKitPage() {
  const [view, setView] = useState<'board' | 'list'>('board');
  const [open, setOpen] = useState(true);
  const [accepting, setAccepting] = useState(true);
  const [drawer, setDrawer] = useState(false);

  return (
    <main className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader
        title="UI kit"
        description="Tokens and components for the kitchen console. Corners stay within 8–10px."
        actions={
          <>
            <Segmented
              label="Orders view"
              value={view}
              onValueChange={setView}
              options={[
                {
                  value: 'board',
                  label: (
                    <>
                      <LayoutGrid /> Board
                    </>
                  ),
                },
                {
                  value: 'list',
                  label: (
                    <>
                      <List /> List
                    </>
                  ),
                },
              ]}
            />
            <Button variant="primary">
              <Plus /> New bill <Kbd className="border-white/30 bg-transparent text-white">F2</Kbd>
            </Button>
          </>
        }
      />

      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader
            title="Buttons"
            description="Primary is the one action that matters on screen"
          />
          <div className="flex flex-wrap items-center gap-2 p-4">
            <Button variant="primary">Accept order</Button>
            <Button variant="dark">Mark ready</Button>
            <Button>Export</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger">Reject</Button>
            <Button size="sm">Small</Button>
            <Button size="lg" variant="primary">
              Save &amp; print
            </Button>
            <Button loading>Saving</Button>
            <IconButton label="Print">
              <Printer />
            </IconButton>
          </div>
        </Card>

        <Card>
          <CardHeader title="Status" description="Quiet coloured text. No tinted pills." />
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 p-4">
            <Status tone="success">Paid</Status>
            <Status tone="warning">Cash due</Status>
            <Status tone="danger">Running late</Status>
            <Status tone="info">Out for delivery</Status>
            <Status tone="muted">Completed</Status>
            <Status tone="neutral" dot={false}>
              Plain label
            </Status>
            <Meta icon={<Bike />}>Delivery</Meta>
            <Meta icon={<Store />}>Counter</Meta>
          </div>
        </Card>

        <Card>
          <CardHeader title="Inputs & toggles" />
          <div className="flex flex-col gap-3 p-4">
            <Input
              leading={<Search />}
              placeholder="Search orders, customers, dishes"
              trailing={<Kbd>Ctrl K</Kbd>}
            />
            <div className="flex items-center justify-between rounded-lg border border-line px-3 py-2.5">
              <div>
                <p className="text-[13px] font-semibold">Accepting orders</p>
                <p className="text-xs text-ink-muted">Closes 9:30 PM</p>
              </div>
              <Switch checked={accepting} onCheckedChange={setAccepting} label="Accepting orders" />
            </div>
            <div className="flex items-center gap-3">
              <Switch checked={open} onCheckedChange={setOpen} label="Masala Dosa available" />
              <span className="text-[13px]">
                Masala Dosa {open ? 'available' : 'sold out today'}
              </span>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Order card" description="How status and payment read on the board" />
          <div className="grid gap-3 bg-sunken p-3 sm:grid-cols-2">
            <OrderCard
              no={1291}
              type="Delivery"
              minutes={2}
              name="Ananya Rao"
              area="Bejai"
              items={['2× Masala Dosa', '1× Akki Rawa Idly']}
              total={23000}
              paid={false}
              action="Accept order"
              primary
            />
            <OrderCard
              no={1289}
              type="Delivery"
              minutes={14}
              name="Meera Kamath"
              area="Kodialbail"
              items={['1× Punjabi Dum Biriyani · Half', '1× Kadlebele Payasa · 500 g']}
              total={22000}
              paid
              action="Mark ready"
            />
          </div>
        </Card>
      </section>

      <section className="mt-4">
        <Table>
          <THead>
            <TR>
              <TH>Order</TH>
              <TH>Customer</TH>
              <TH>Status</TH>
              <TH>Payment</TH>
              <TH align="right">Amount</TH>
            </TR>
          </THead>
          <TBody>
            <TR>
              <TD className="font-semibold">#1291</TD>
              <TD>Ananya Rao</TD>
              <TD>
                <Status tone="danger">New</Status>
              </TD>
              <TD>
                <Status tone="warning">Cash due</Status>
              </TD>
              <TD align="right">
                <Money paise={23000} className="font-semibold" />
              </TD>
            </TR>
            <TR>
              <TD className="font-semibold">#1287</TD>
              <TD>Sneha Mallya</TD>
              <TD>
                <Status tone="info">Out for delivery</Status>
              </TD>
              <TD>
                <Status tone="success">Paid</Status>
              </TD>
              <TD align="right">
                <Money paise={29000} className="font-semibold" />
              </TD>
            </TR>
          </TBody>
        </Table>
      </section>

      <section className="mt-4 grid gap-4 md:grid-cols-2">
        <Card>
          <EmptyState
            title="No orders yet today"
            description="New orders appear here the moment they are placed."
            action={<Button onClick={() => setDrawer(true)}>Open drawer example</Button>}
          />
        </Card>
        <Card className="flex items-center gap-3 p-4">
          <VegMark />
          <span className="text-sm font-semibold">Cheppi Kheeri</span>
          <span className="ml-auto text-sm text-ink-muted">
            1 kg · <Money paise={20000} className="font-semibold text-ink" />
          </span>
        </Card>
      </section>

      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        title="Order #1289"
        description="Placed 12:31 PM · Invoice KFE-2627-01209"
        footer={
          <>
            <Button>
              <Printer /> Print
            </Button>
            <Button>
              <Send /> Send invoice
            </Button>
            <Button variant="dark" className="ml-auto">
              Mark ready
            </Button>
          </>
        }
      >
        <DrawerSection title="Customer">
          <p className="text-[13px] font-semibold">Meera Kamath</p>
          <p className="text-[13px] text-ink-muted">14, 2nd Cross, Kodialbail, Mangaluru</p>
        </DrawerSection>
        <DrawerSection title="Payment">
          <div className="flex items-center rounded-lg bg-sunken px-3 py-2.5">
            <Status tone="success">Paid · UPI</Status>
            <span className="ml-auto text-[13px] font-semibold">Nothing due</span>
          </div>
        </DrawerSection>
      </Drawer>
    </main>
  );
}

function OrderCard(props: {
  no: number;
  type: string;
  minutes: number;
  name: string;
  area: string;
  items: string[];
  total: number;
  paid: boolean;
  action: string;
  primary?: boolean;
}) {
  const tone = props.minutes >= 20 ? 'danger' : props.minutes >= 12 ? 'warning' : 'success';
  return (
    <div className="rounded-lg border border-line bg-surface p-3">
      <div className="flex items-center gap-2">
        <span className="text-[13.5px] font-bold">#{props.no}</span>
        <Meta icon={<Bike />}>{props.type}</Meta>
        <span
          className={`ml-auto text-xs font-semibold ${tone === 'success' ? 'text-ink-muted' : tone === 'warning' ? 'text-warning' : 'text-danger'}`}
        >
          {props.minutes} min
        </span>
      </div>
      <div className="my-2.5">
        <Meter value={(props.minutes / 25) * 100} tone={tone} label="Time in kitchen" />
      </div>
      <p className="text-[13px] font-semibold">
        {props.name} <span className="font-normal text-ink-muted">· {props.area}</span>
      </p>
      <ul className="mt-1 space-y-0.5 text-[12.5px] text-ink-soft">
        {props.items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
      <div className="mt-2.5 flex items-center gap-2">
        <Money paise={props.total} className="text-sm font-bold" />
        <span className="text-ink-faint">·</span>
        {props.paid ? (
          <Status tone="success" dot={false}>
            Paid
          </Status>
        ) : (
          <Status tone="warning" dot={false}>
            Cash on delivery
          </Status>
        )}
      </div>
      <Button variant={props.primary ? 'primary' : 'dark'} block className="mt-2.5">
        {props.action}
      </Button>
    </div>
  );
}
