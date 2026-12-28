import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { List, ListItem } from "@astryxdesign/core/List";
import { pixel } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { nextDue } from "../../../src/billing.mjs";
import { del, post } from "../lib/api";
import { day, dueLine, methodName, monthName, rupees } from "../lib/format";
import { ActionButton, atLeast, Block, ListPanel, Page, Records, TwoLines } from "../lib/shared";
import type { Payment, Shop } from "../lib/types";
import { CopyField, Fields, useFields, usePanel, Window } from "./ui";

export function Payments() {
  const { data: { payments, today, webhook }, open, refresh, notify, confirm } = usePanel();
  const months = new Map<string, number>();
  for (const p of payments) months.set(p.paid_on.slice(0, 7), (months.get(p.paid_on.slice(0, 7)) ?? 0) + p.amount);
  const remove = async (p: Payment) => {
    const back = p.shop_name ? ` from ${p.shop_name}. Their due date goes back to ${p.prev_due_on ? day(p.prev_due_on, today) : "not set"}, unless you changed it since.` : "";
    if (!(await confirm({ title: "Remove this payment?", text: rupees(p.amount) + back, action: "Remove", isDanger: true }))) return;
    await del(`/admin/payments/${p.id}`);
    notify("Payment removed");
    await refresh();
  };
  return (
    <Page title="Payments" sub="What shops have paid you for Shopkeep.">
      <VStack gap={4}>
        {months.size > 0 && (
          <Grid columns={{ minWidth: 140, max: 4 }} gap={4}>
            {[...months].sort().reverse().slice(0, 4).map(([m, t]) => (
              <Card key={m}><VStack gap={1}><Text color="secondary">{monthName(m)}</Text><Text type="display-3" hasTabularNumbers>{rupees(t)}</Text></VStack></Card>
            ))}
          </Grid>
        )}
        <ListPanel>
          <Records
            data={payments}
            empty={<EmptyState title="No payments yet" description="Open a shop and choose Record payment." />}
            columns={[
              { key: "shop_name", header: "Shop", width: atLeast(170), renderCell: (p) => p.shop_name ? <TwoLines top={<Text weight="bold">{p.shop_name}</Text>} sub={p.note} /> : <VStack gap={1} hAlign="start"><Badge variant="warning" label="Not linked" />{p.note && <Text type="supporting" color="secondary">{p.note}</Text>}</VStack> },
              { key: "paid_on", header: "Date", width: atLeast(90), renderCell: (p) => day(p.paid_on, today) },
              { key: "method", header: "How", width: atLeast(130), renderCell: (p) => methodName(p.method) },
              { key: "covers_until", header: "Paid until", width: atLeast(90), renderCell: (p) => day(p.covers_until, today) },
              { key: "amount", header: "Amount", width: pixel(100), align: "end", renderCell: (p) => <Text weight="semibold" hasTabularNumbers>{rupees(p.amount)}</Text> },
              {
                key: "id", header: "", width: pixel(130), align: "end",
                renderCell: (p) => !p.shop_id && p.subscription_id
                  ? <Button label="Choose shop" size="sm" variant="primary" onClick={() => open((close) => <AssignPayment payment={p} close={close} />)} />
                  : !p.ref && <ActionButton label="Remove" size="sm" variant="destructive" action={() => remove(p)} />,
              },
            ]}
          />
        </ListPanel>
        <Block title="Take in Razorpay AutoPay payments automatically" sub="Set this up once in your own Razorpay account. Shops are then marked paid by themselves, and failed charges show up under Today.">
          <List listStyle="decimal">
            <ListItem label={<Text>In Razorpay, switch to <B>Live Mode</B> and open <B>Account & Settings → Webhooks → Add new webhook</B>.</Text>} />
            <ListItem label={<Text>Paste the URL and secret below.</Text>} />
            <ListItem label={<Text>Tick these events: <B>subscription.charged</B>, <B>subscription.pending</B>, <B>subscription.halted</B>, <B>subscription.cancelled</B>. Save.</Text>} />
            <ListItem label={<Text>After you create a shop's subscription, open the shop under <B>Shops</B> and paste its ID (sub_…).</Text>} />
          </List>
          <CopyField label="Webhook URL" value={webhook.url} done="URL copied" />
          <CopyField label="Webhook secret" value={webhook.secret} done="Secret copied" isSecret />
        </Block>
      </VStack>
    </Page>
  );
}
const B = ({ children }: { children: React.ReactNode }) => <Text weight="semibold">{children}</Text>;

const METHODS = [["upi", "UPI"], ["razorpay link", "Razorpay link"], ["bank", "Bank transfer"], ["cash", "Cash"], ["other", "Other"]].map(([value, label]) => ({ value: value!, label: label! }));

export function RecordPayment({ shop: s, close }: { shop: Shop; close: () => void }) {
  const { data: { today }, run, refresh, notify } = usePanel();
  const f = useFields({ amount: String(s.billing.price ?? ""), method: "upi", paid_on: today, covers_until: nextDue(s, today), note: "" });
  const save = () =>
    run(async () => {
      const { shop } = await post<{ shop: { billing: Shop["billing"] } }>(`/admin/shops/${s.id}/payments`, f.v);
      close();
      notify(`Payment saved. Next one due ${day(shop.billing.due_on, today)}`);
      await refresh();
    });
  return (
    <Window title="Record a payment" sub={`${s.name} · ${dueLine(s.billing, today)}`} close={close} onSubmit={save} submit="Save payment" canSubmit={Number(f.v.amount) > 0 && !!f.v.paid_on && !!f.v.covers_until}>
      <Fields>
        {f.text("amount", { label: "Amount (₹)", isRequired: true, inputMode: "numeric" })}
        {f.pick("method", { label: "How they paid", options: METHODS })}
        {f.date("paid_on", { label: "Paid on", isRequired: true, max: today, onPick: (d) => f.set({ covers_until: nextDue(s, d) }) })}
        {f.date("covers_until", { label: "Next payment due", isRequired: true })}
      </Fields>
      {f.text("note", { label: "Note", placeholder: "Optional, e.g. UPI reference" })}
    </Window>
  );
}

export function AssignPayment({ payment: p, close }: { payment: Payment; close: () => void }) {
  const { data: { shops, today }, run, refresh, notify } = usePanel();
  const f = useFields({ shop_id: "" });
  const save = () =>
    run(async () => {
      await post(`/admin/payments/${p.id}/shop`, f.v);
      close();
      notify("Payment linked");
      await refresh();
    });
  return (
    <Window title="Whose payment is this?" sub={[`${rupees(p.amount)} on ${day(p.paid_on, today)}`, p.note, p.subscription_id].filter(Boolean).join(" · ")} close={close} onSubmit={save} submit="Link" canSubmit={!!f.v.shop_id}>
      {f.pick("shop_id", { label: "Shop", isRequired: true, placeholder: "Choose…", description: "Later payments from this subscription go to the same shop by themselves.", options: shops.map((s) => ({ value: s.id, label: s.name + (s.email ? ` (${s.email})` : "") })) })}
    </Window>
  );
}
