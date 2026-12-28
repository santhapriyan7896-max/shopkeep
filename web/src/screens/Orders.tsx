import { useState, type ComponentProps } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Drawer, DrawerHeader } from "@astryxdesign/core/Drawer";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import type { StatusDot } from "@astryxdesign/core/StatusDot";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { pixel } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { SpotArt } from "../lib/art";
import { api, type Order, type OrderStatus } from "../lib/api";
import { useLoad, useSession, useUi } from "../lib/app";
import { ago, rupees, safeUrl, when } from "../lib/format";
import { ActionButton, atLeast, Block, ListPanel, Loaded, Page, RecordName, Records, Status, TwoLines } from "../lib/parts";

const STATUS: Record<OrderStatus, [string, ComponentProps<typeof StatusDot>["variant"]]> = {
  awaiting_payment: ["Waiting for payment", "neutral"],
  review: ["COD · review", "warning"],
  paid: ["Paid", "success"],
  confirmed: ["Confirmed", "success"],
  shipped: ["Shipped", "accent"],
  delivered: ["Delivered", "success"],
  cancelled: ["Cancelled", "error"],
};
const FILTERS = [["open", "Open"], ["review", "COD review"], ["awaiting_payment", "Unpaid"], ["paid", "Paid"], ["confirmed", "Confirmed"], ["shipped", "Shipped"], ["all", "All"]];
const itemOf = (o: Order) => [o.version, o.size, o.quantity > 1 ? "× " + o.quantity : ""].filter(Boolean).join(" · ");

export function Orders() {
  const [filter, setFilter] = useState("open");
  const [open, setOpen] = useState<Order | null>(null);
  const orders = useLoad(async () => (await api<{ orders: Order[] }>(`/orders${filter === "all" ? "" : `?status=${filter}`}`)).orders, [filter]);
  // Keep showing the opened order's newest version while it's in the list.
  const shown = open && (orders.data?.find((o) => o.id === open.id) ?? open);
  return (
    <Page
      title="Orders"
      sub="Everything customers ordered in your DMs."
    >
      <ListPanel toolbar={
        <TabList value={filter} onChange={setFilter} aria-label="Show orders">
          {FILTERS.map(([k, l]) => <Tab key={k} value={k} label={l} />)}
        </TabList>
      }>
      <Loaded from={orders}>
        {(list) => (
          <Records
            data={list}
            empty={<EmptyState icon={<SpotArt name="orders" />} title="No orders here yet" description="Orders the assistant takes in your DMs show up here." />}
            columns={[
              { key: "number", header: "Order", width: atLeast(110), renderCell: (o) => <RecordName name={o.number} label={`Open order ${o.number}`} sub={ago(o.created_at)} onClick={() => setOpen(o)} /> },
              { key: "customer_name", header: "Customer", width: atLeast(140), renderCell: (o) => <TwoLines top={o.customer_name} sub={o.phone} /> },
              { key: "product_name", header: "Item", width: atLeast(160), renderCell: (o) => <TwoLines top={o.product_name} sub={itemOf(o)} /> },
              { key: "status", header: "Status", width: atLeast(160), renderCell: (o) => <Status variant={STATUS[o.status][1]} label={STATUS[o.status][0]} sub={o.payment} /> },
              { key: "total", header: "Total", width: pixel(100), align: "end", renderCell: (o) => <Text weight="semibold" hasTabularNumbers>{rupees(o.total)}</Text> },
            ]}
          />
        )}
      </Loaded>
      </ListPanel>
      <Drawer isOpen={!!open} onOpenChange={(o) => !o && setOpen(null)} label={shown ? `Order ${shown.number}` : "Order"} width="28rem">
        {shown && <Detail key={shown.id} order={shown} onClose={() => setOpen(null)} onChanged={setOpen} />}
      </Drawer>
    </Page>
  );
}

type Move = { to: OrderStatus; label: string; variant?: "primary" | "destructive" };
const CANCEL: Move = { to: "cancelled", label: "Cancel order", variant: "destructive" };
const SHIP: Move = { to: "shipped", label: "Mark shipped", variant: "primary" };
const MOVES: Partial<Record<OrderStatus, Move[]>> = {
  review: [{ to: "confirmed", label: "Confirm order", variant: "primary" }, CANCEL],
  awaiting_payment: [{ to: "paid", label: "Mark as paid" }, CANCEL],
  paid: [SHIP, CANCEL],
  confirmed: [SHIP, CANCEL],
  shipped: [{ to: "delivered", label: "Mark delivered" }],
};

function Detail({ order: o, onClose, onChanged }: { order: Order; onClose: () => void; onChanged: (o: Order) => void }) {
  const { refresh } = useSession();
  const { notify, confirm } = useUi();
  const [isShipping, setShipping] = useState(false);
  const [tracking, setTracking] = useState("");
  const flags = o.checks?.flags || [];
  const moves = MOVES[o.status] || [];
  const link = safeUrl(o.payment_link_url);

  const move = async (status: OrderStatus, extra = {}) => {
    const r = await api<{ order?: Order; told?: boolean }>(`/orders/${o.id}/status`, { method: "POST", body: { status, ...extra } });
    notify(r.told ? "Updated, customer told" : "Updated");
    onChanged({ ...o, ...r.order, status });
    refresh();
  };
  const start = async (to: OrderStatus) => {
    if (to === "shipped") return setShipping(true);
    if (to === "cancelled" && !(await confirm({ title: "Cancel this order?", text: "The stock goes back and the customer gets a DM saying it's cancelled.", action: "Cancel order", isDanger: true }))) return;
    await move(to);
  };

  return (
    <>
      <Layout
        header={<DrawerHeader title={o.number} subtitle={`${STATUS[o.status][0]} · ${rupees(o.total)}`} onOpenChange={onClose} />}
        content={
          <LayoutContent>
            <VStack gap={6}>
              {moves.length > 0 && (
                <VStack gap={2}>
                  <HStack gap={2} wrap="wrap">
                    {moves.map((m) => <ActionButton key={m.to} label={m.label} variant={m.variant} action={() => start(m.to)} />)}
                  </HStack>
                  <Text type="supporting" color="secondary">The customer gets a DM about the change.</Text>
                </VStack>
              )}
              <Block isPlain title="Deliver to">
                {flags.length > 0
                  ? <Banner status="warning" title="Check this address" description={flags.join(" · ")} />
                  : <Text color="secondary">Phone and address checks passed</Text>}
                <MetadataList>
                  <MetadataListItem label="Name">{o.customer_name}</MetadataListItem>
                  <MetadataListItem label="Phone">{o.phone}</MetadataListItem>
                  <MetadataListItem label="Address">{o.address}</MetadataListItem>
                  <MetadataListItem label="Pincode">{o.pincode}</MetadataListItem>
                </MetadataList>
                <PincodeCheck pincode={o.pincode} />
              </Block>
              <Block isPlain title="Item">
                <MetadataList>
                  <MetadataListItem label="Product">{o.product_name}</MetadataListItem>
                  {o.version && <MetadataListItem label="Version">{o.version}</MetadataListItem>}
                  {o.size && <MetadataListItem label="Size">{o.size}</MetadataListItem>}
                  <MetadataListItem label="Quantity">{o.quantity}</MetadataListItem>
                  {o.personalization && <MetadataListItem label="Print">{o.personalization}</MetadataListItem>}
                  <MetadataListItem label="Items">{rupees(o.item_total)}</MetadataListItem>
                  <MetadataListItem label="Delivery">{rupees(o.delivery_fee)}</MetadataListItem>
                  {o.cod_fee > 0 && <MetadataListItem label="COD fee">{rupees(o.cod_fee)}</MetadataListItem>}
                  <MetadataListItem label="Total">{rupees(o.total)}</MetadataListItem>
                  {link && <MetadataListItem label="Payment link"><Link href={link} target="_blank" rel="noopener">{link}</Link></MetadataListItem>}
                  {o.payment_id && <MetadataListItem label="Payment ID">{o.payment_id}</MetadataListItem>}
                  {o.tracking && <MetadataListItem label="Tracking">{o.tracking}</MetadataListItem>}
                </MetadataList>
              </Block>
              <Block isPlain title="History" end={o.conversation_id && <Button label="Open chat" size="sm" href={`#inbox/${o.conversation_id}`} />}>
                <List hasDividers edge="flush">
                  {(o.history || []).map((h, i) => <ListItem key={i} label={<Text>{h.text}</Text>} description={when(h.at)} />)}
                </List>
              </Block>
            </VStack>
          </LayoutContent>
        }
      />

      <Dialog isOpen={isShipping} onOpenChange={setShipping} purpose="form">
        <Layout
          height="auto"
          header={<DialogHeader title="Mark as shipped" onOpenChange={setShipping} />}
          content={
            <LayoutContent>
              <TextInput label="Courier and tracking number" isOptional description="The customer gets it in a DM." placeholder="e.g. DTDC D12345678" value={tracking} onChange={setTracking} width="100%" />
            </LayoutContent>
          }
          footer={
            <LayoutFooter>
              <HStack gap={2} hAlign="end" wrap="wrap">
                <Button label="Back" onClick={() => setShipping(false)} />
                <ActionButton label="Mark shipped" variant="primary" action={async () => (await move("shipped", { tracking: tracking.trim() }), setShipping(false))} />
              </HStack>
            </LayoutFooter>
          }
        />
      </Dialog>
    </>
  );
}

function PincodeCheck({ pincode }: { pincode: string }) {
  const [result, setResult] = useState<{ ok: boolean; district?: string; state?: string; error?: string }>();
  if (result) return <Banner status={result.ok ? "success" : "warning"} title={result.ok ? `${result.district}, ${result.state}` : result.error || "Couldn't check this pincode"} />;
  return (
    <HStack>
      <ActionButton
        label="Check pincode with India Post"
        size="sm"
        action={async () => setResult(await fetch(`/api/pincode/${encodeURIComponent(pincode)}`).then((r) => r.json()).catch(() => ({ ok: false, error: "Couldn't reach India Post" })))}
      />
    </HStack>
  );
}
