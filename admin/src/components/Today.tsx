import type { ReactNode } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { CalendarClock, CircleAlert, IndianRupee, Hourglass, UserRoundPlus, type LucideIcon } from "lucide-react";
import { billingLine, day, igDmLink, longDay, num, payMessage, plural, rupees, waLink } from "../lib/format";
import { Block, Page } from "../lib/shared";
import { todos, type Todo } from "../lib/todos";
import { LeadForm } from "./Leads";
import { AssignPayment, RecordPayment } from "./Payments";
import { OutButton, usePanel } from "./ui";

export function Today() {
  const { data } = usePanel();
  const { today, shops, leads, payments } = data;
  const received = payments.filter((p) => p.paid_on.startsWith(today.slice(0, 7)));
  const paying = shops.filter((s) => !s.billing.trial && s.billing.due_on && ["active", "due"].includes(s.billing.status));
  const list = todos(data);
  return (
    <Page title="Today" sub={longDay(today)} hasStreet>
      <VStack gap={4}>
        <Grid columns={{ minWidth: 140, max: 4 }} gap={4}>
          <Stat href="#payments" label="Received this month" value={rupees(received.reduce((t, p) => t + p.amount, 0))} note={plural(received.length, "payment")} />
          <Stat href="#shops" label="Monthly income" value={rupees(paying.reduce((t, s) => t + (s.billing.price ?? 0), 0))} note={plural(paying.length, "paying shop")} />
          <Stat href="#shops" label="On trial" value={num(shops.filter((s) => s.billing.status === "trial").length)} note={`${plural(shops.length, "shop")} in all`} />
          <Stat href="#leads" label="Open leads" value={num(leads.filter((a) => !["paying", "not a fit"].includes(a.status)).length)} note={`${num(leads.filter((a) => a.status === "new").length)} not contacted`} />
        </Grid>
        <Block title="To do" end={list.length > 0 && <Badge variant="warning" label={list.length} />}>
          {list.length
            ? <VStack gap={4}>{list.map((t, i) => <VStack key={t.key} gap={4}>{i > 0 && <Divider variant="subtle" />}<TodoRow t={t} /></VStack>)}</VStack>
            : <EmptyState isCompact title="Nothing needs you right now" description="Payments, trials ending and follow-ups show up here." />}
        </Block>
      </VStack>
    </Page>
  );
}

export function Stat({ href, label, value, note }: { href: string; label: string; value: string; note: string }) {
  return (
    <ClickableCard label={`${label}: ${value}, ${note}`} href={href}>
      <VStack gap={1}>
        <Text color="secondary">{label}</Text>
        <Text type="display-3" hasTabularNumbers>{value}</Text>
        <Text type="supporting" color="secondary">{note}</Text>
      </VStack>
    </ClickableCard>
  );
}

function Row({ icon, title, text, children }: { icon: LucideIcon; title: string; text: ReactNode; children: ReactNode }) {
  return (
    <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
      <StackItem size="fill" style={{ minWidth: "min(100%, 16rem)" }}>
        <HStack gap={3} vAlign="start">
          <VStack paddingBlock={0.5}><Icon icon={icon} size="sm" color="secondary" /></VStack>
          <StackItem size="fill">
            <VStack gap={0.5}>
              <Text weight="semibold">{title}</Text>
              <Text type="supporting" color="secondary">{text}</Text>
            </VStack>
          </StackItem>
        </HStack>
      </StackItem>
      <HStack gap={2} wrap="wrap">{children}</HStack>
    </HStack>
  );
}

function TodoRow({ t }: { t: Todo }) {
  const { data: { today }, open } = usePanel();
  if ("payment" in t) {
    const p = t.payment;
    return (
      <Row icon={IndianRupee} title={`${rupees(p.amount)} from Razorpay isn't linked to a shop`} text={[p.note, p.subscription_id, day(p.paid_on, today)].filter(Boolean).join(" · ")}>
        <Button label="Choose shop" size="sm" variant="primary" onClick={() => open((close) => <AssignPayment payment={p} close={close} />)} />
      </Row>
    );
  }
  if ("lead" in t) {
    const a = t.lead;
    const isApplied = t.kind === "applied";
    const since = a.next_on !== null && a.next_on < today ? `Since ${day(a.next_on, today)}` : "Today";
    return (
      <Row
        icon={isApplied ? UserRoundPlus : CalendarClock}
        title={isApplied ? `${a.shop_name} applied on the website` : `Follow up with ${a.shop_name}`}
        text={(isApplied ? [`@${a.instagram}`, a.sells, a.city, a.dms_per_day && `${a.dms_per_day} DMs a day`] : [since, a.status, a.notes?.slice(0, 120)]).filter(Boolean).join(" · ")}
      >
        {a.whatsapp ? <OutButton label="WhatsApp" href={waLink(a.whatsapp)} /> : <OutButton label="Instagram DM" href={igDmLink(a.instagram)} />}
        <Button label="Open" aria-label={`Open ${a.shop_name}`} size="sm" onClick={() => open((close) => <LeadForm lead={a} close={close} />)} />
      </Row>
    );
  }
  const s = t.shop;
  const title = { stopped: `${s.name} has stopped: unpaid`, due: `${s.name} hasn't paid`, trial: `${s.name}'s trial is ending` }[t.kind];
  return (
    <Row icon={t.kind === "trial" ? Hourglass : CircleAlert} title={title} text={billingLine(s, today)}>
      <OutButton label="WhatsApp" href={waLink(s.whatsapp, payMessage(s, today))} />
      <Button label="Record payment" size="sm" variant="primary" onClick={() => open((close) => <RecordPayment shop={s} close={close} />)} />
    </Row>
  );
}
