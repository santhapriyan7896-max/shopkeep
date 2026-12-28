import { useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { List, ListItem } from "@astryxdesign/core/List";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { Search } from "lucide-react";
import { post } from "../lib/api";
import { billingLine, day, dueLine, methodName, num, payMessage, rupees, STATUS, waLink, when } from "../lib/format";
import { ActionButton, atLeast, ListPanel, Page, RecordName, Records, Status, TwoLines } from "../lib/shared";
import type { Shop } from "../lib/types";
import { RecordPayment } from "./Payments";
import { ShareLink } from "./Tools";
import { Fields, OutButton, useFields, usePanel, Window } from "./ui";

export function Shops() {
  const { data: { shops, today }, open } = usePanel();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = shops.filter((s) => !q || [s.name, s.instagram, s.email, s.whatsapp].join(" ").toLowerCase().includes(q));
  return (
    <Page title="Shops" sub="Every shop on Shopkeep: its plan, payments and use this month.">
      <ListPanel toolbar={shops.length > 0 && <TextInput label="Search shops" isLabelHidden placeholder="Search name, handle, email…" startIcon={Search} hasClear value={query} onChange={setQuery} width="min(100%, 20rem)" />}>
        <Records
          data={list}
          empty={<EmptyState title={shops.length ? "No shops match" : "No shops yet"} />}
          columns={[
            { key: "name", header: "Shop", width: atLeast(150), renderCell: (s) => <RecordName name={s.name} label={`Open ${s.name}`} sub={s.instagram ? `@${s.instagram}` : "Instagram not connected"} onClick={() => open((close) => <ShopForm shop={s} close={close} />)} /> },
            { key: "billing", header: "Billing", width: atLeast(210), renderCell: (s) => <Status variant={STATUS[s.billing.status][1]} label={STATUS[s.billing.status][0]} sub={billingLine(s, today)} /> },
            { key: "plan", header: "Plan", width: atLeast(110), renderCell: (s) => s.billing.plan_label ? <TwoLines top={s.billing.plan_label} sub={`${rupees(s.billing.price)}/month`} /> : <Text color="secondary">None</Text> },
            {
              key: "used", header: "Conversations", width: atLeast(140),
              renderCell: (s) => {
                const pct = s.limit ? Math.round((s.used / s.limit) * 100) : 0;
                return (
                  <VStack gap={0.5}>
                    <HStack gap={2} vAlign="center"><Text hasTabularNumbers>{num(s.used)}{s.limit !== null && ` / ${num(s.limit)}`}</Text>{pct >= 80 && <Badge variant={pct >= 100 ? "error" : "warning"} label={`${pct}%`} />}</HStack>
                    <Text type="supporting" color="secondary">Assistant {s.bot_enabled ? "on" : "off"}</Text>
                  </VStack>
                );
              },
            },
            { key: "last_customer_at", header: "Last customer", width: atLeast(130), renderCell: (s) => <Text color="secondary">{s.last_customer_at ? when(s.last_customer_at) : "Never"}</Text> },
          ]}
        />
      </ListPanel>
    </Page>
  );
}

function ShopForm({ shop: s, close }: { shop: Shop; close: () => void }) {
  const { data: { plans, payments, today }, open, run, refresh, notify, confirm } = usePanel();
  const paid = payments.filter((p) => p.shop_id === s.id);
  const f = useFields({ plan: s.plan ?? "", due_on: s.due_on ?? "", owner_whatsapp: s.whatsapp, subscription_id: s.subscription_id ?? "", admin_notes: s.admin_notes });
  const [onTrial, setOnTrial] = useState(s.on_trial);
  const save = (body: unknown, done: string) =>
    run(async () => {
      await post(`/admin/shops/${s.id}`, body);
      close();
      notify(done);
      await refresh();
    });
  const pause = async () => {
    if (!s.paused_by_admin && !(await confirm({ title: `Pause ${s.name}?`, text: "Customers get no automatic replies until you resume it.", action: "Pause" }))) return;
    await save({ paused_by_admin: !s.paused_by_admin }, s.paused_by_admin ? "Assistant resumed" : "Assistant paused");
  };
  const reset = async () => {
    const { url } = await post<{ url: string }>("/admin/reset-link", { email: s.email });
    open((done) => <ShareLink title="Password reset link" text={`For ${s.email}. Works once, for 24 hours. Check it's really them first.`} url={url} close={done} />);
  };
  return (
    <Window title={s.name} sub={`${s.email ?? "No owner"} · joined ${when(s.created_at)}`} close={close} onSubmit={() => save({ ...f.v, on_trial: onTrial }, "Saved")}>
      <Status variant={STATUS[s.billing.status][1]} label={STATUS[s.billing.status][0]} sub={dueLine(s.billing, today)} />
      <HStack gap={2} wrap="wrap">
        <Button label="Record payment" size="sm" variant="primary" onClick={() => (close(), open((done) => <RecordPayment shop={s} close={done} />))} />
        <OutButton label="WhatsApp" href={waLink(s.whatsapp, payMessage(s, today))} />
        <ActionButton label={s.paused_by_admin ? "Resume the assistant" : "Pause the assistant"} size="sm" action={pause} />
        {s.email && <ActionButton label="Password reset link" size="sm" action={reset} />}
      </HStack>
      <Fields>
        {f.pick("plan", { label: "Plan", options: [{ value: "", label: "None" }, ...plans.map((p) => ({ value: p.id, label: `${p.label}, ${rupees(p.price)}/month` }))] })}
        {f.date("due_on", { label: "Next payment due", description: "Unpaid 3 days after this, the assistant stops. Empty = never billed." })}
        {f.text("owner_whatsapp", { label: "Owner's WhatsApp", placeholder: "10 digits", inputMode: "tel" })}
        {f.text("subscription_id", { label: "Razorpay subscription ID", description: "Links AutoPay payments to this shop.", placeholder: "sub_…" })}
      </Fields>
      <Switch label="On free trial" description="Hasn't paid yet" value={onTrial} onChange={setOnTrial} />
      {f.area("admin_notes", { label: "Notes", description: "Only you see these", rows: 3 })}
      <VStack gap={2}>
        <Heading level={3}>Payments</Heading>
        {paid.length ? (
          <List hasDividers edge="flush">
            {paid.map((p) => <ListItem key={p.id} label={`${day(p.paid_on, today)} · ${methodName(p.method)}`} description={p.note || undefined} endContent={<Text weight="semibold" hasTabularNumbers>{rupees(p.amount)}</Text>} />)}
          </List>
        ) : <Text color="secondary">None yet.</Text>}
      </VStack>
    </Window>
  );
}
