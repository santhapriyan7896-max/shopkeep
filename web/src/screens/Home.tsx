import { useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Circle, MessageCircle, ShoppingBag } from "lucide-react";
import { behind, CornerArt, SpotArt, type Corner } from "../lib/art";
import { api, type Alert, type Analytics, type Product, type Stats } from "../lib/api";
import { AnalyticsBlock, AnalyticsLoading } from "../lib/analytics";
import { useLoad, useSession } from "../lib/app";
import { ago, num, rupees } from "../lib/format";
import { Line, Loading, Rows } from "../lib/loading";
import { ActionButton, Block, Loaded, Page } from "../lib/parts";
import { isSetupDone, setupDone } from "../lib/setup";

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
};

export function Home() {
  const { me, refresh } = useSession();
  const home = useLoad(async () => {
    const [stats, { alerts }, { products }] = await Promise.all([api<Stats>("/stats"), api<{ alerts: Alert[] }>("/alerts"), api<{ products: Product[] }>("/products")]);
    return { stats, alerts, products };
  });
  const [days, setDays] = useState("7");
  const analytics = useLoad(() => api<Analytics>(`/analytics?days=${days}`), [days]);
  return (
    <Page title={`Good ${greeting()}, ${me.user.name?.split(" ")[0] || "there"}`} sub="Here's how your shop is doing today." hasStreet>
      <Loaded from={home} loading={<HomeLoading />}>
        {({ stats, alerts, products }) => {
          // With COD off, the card stays only while older COD orders still need a check.
          const showCod = me.shop.settings.payments.cod || stats.to_review > 0;
          const hasSetup = !isSetupDone(me.shop, products.length);
          return (
          <VStack gap={4}>
            {!me.ai && <Banner status="warning" title="No AI key on the server" description="The assistant can't reply until GEMINI_API_KEY or ANTHROPIC_API_KEY is added." />}
            <Grid columns={{ minWidth: 140, max: showCod ? 4 : 3 }} gap={4}>
              <Stat art="bag" label="Orders today" value={num(stats.orders_24h)} href="#orders" />
              <Stat art="money" label="Paid today" value={rupees(stats.revenue_24h)} href="#orders" />
              {showCod && <Stat art="parcel" label="COD to review" value={num(stats.to_review)} href="#orders" isUrgent={stats.to_review > 0} />}
              <Stat art="bubble" label="Chats needing you" value={num(stats.needs_human)} href="#inbox" isUrgent={stats.needs_human > 0} />
            </Grid>
            <AnalyticsBlock from={analytics} days={days} onDays={setDays} />
            <Usage usage={stats.usage} />
            <Grid columns={hasSetup ? { minWidth: 320, max: 2 } : 1} gap={4}>
              {hasSetup && <SetupList productCount={products.length} />}
              <Block
                height="100%"
                title="Activity"
                end={alerts.some((a) => !a.read) && <ActionButton label="Mark all read" size="sm" action={async () => (await api("/alerts/read", { method: "POST" }), refresh())} />}
              >
                {alerts.length ? (
                  <List hasDividers edge="flush">
                    {alerts.slice(0, 12).map((a) => (
                      <ListItem
                        key={a.id}
                        align="start"
                        startContent={<Icon icon={a.order_id ? ShoppingBag : MessageCircle} size="sm" color="secondary" />}
                        label={<Text weight={a.read ? "normal" : "semibold"}>{a.title}</Text>}
                        description={a.body ? <Text type="supporting" color="secondary">{a.body}</Text> : undefined}
                        endContent={<Text type="supporting" color="secondary">{ago(a.created_at)}</Text>}
                        href={a.conversation_id ? `#inbox/${a.conversation_id}` : a.order_id ? "#orders" : undefined}
                      />
                    ))}
                  </List>
                ) : (
                  <EmptyState isCompact icon={<SpotArt name="quiet" isSmall />} title="Nothing yet" description="New orders, payments and chats that need you will show up here." />
                )}
              </Block>
            </Grid>
          </VStack>
          );
        }}
      </Loaded>
    </Page>
  );
}

// The same cards in the same places. What's already known is shown; only the numbers and lists are outlines.
function HomeLoading() {
  const { shop } = useSession().me;
  const showCod = shop.settings.payments.cod;
  const hasSetup = !isSetupDone(shop, 1); // the number of products isn't in yet; like the menu, expect some
  return (
    <Loading>
      <Grid columns={{ minWidth: 140, max: showCod ? 4 : 3 }} gap={4}>
        <Stat art="bag" label="Orders today" href="#orders" />
        <Stat art="money" label="Paid today" href="#orders" />
        {showCod && <Stat art="parcel" label="COD to review" href="#orders" />}
        <Stat art="bubble" label="Chats needing you" href="#inbox" />
      </Grid>
      <Block title="Sales"><AnalyticsLoading /></Block>
      <Block title={usageTitle()}><Line width="100%" size="0.5rem" /></Block>
      <Grid columns={hasSetup ? { minWidth: 320, max: 2 } : 1} gap={4}>
        {hasSetup && <Block height="100%" title="Shop setup"><Rows rows={6} hasIcon /></Block>}
        <Block height="100%" title="Activity"><Rows rows={6} hasIcon /></Block>
      </Grid>
    </Loading>
  );
}

// Without a value yet, an outline takes its place.
function Stat({ art, label, value, href, isUrgent }: { art: Corner; label: string; value?: string; href: string; isUrgent?: boolean }) {
  return (
    <ClickableCard label={value === undefined ? label : `${label}: ${value}`} href={href} variant={isUrgent ? "orange" : "default"}>
      <VStack gap={1} style={behind}>
        <CornerArt name={art} />
        <Text color="secondary">{label}</Text>
        {/* The text keeps the card the same height either way. */}
        <Text type="display-3" hasTabularNumbers>{value ?? <HStack as="span" vAlign="center" height="1lh"><Line width="3rem" size="1.25rem" /></HStack>}</Text>
      </VStack>
    </ClickableCard>
  );
}

const usageTitle = () => `Conversations in ${new Date().toLocaleDateString("en-IN", { month: "long" })}`;

function Usage({ usage: u }: { usage: Stats["usage"] }) {
  if (!u) return null;
  const what = "One conversation is one customer chatting within 24 hours, however many messages they send.";
  const title = usageTitle();
  if (!u.limit) return <Block title={title} sub={what} end={<Text type="display-3">{num(u.used)}</Text>} />;
  const pct = Math.round((u.used / u.limit) * 100);
  const note = pct >= 100
    ? "You're over this month's limit. Shopkeep keeps replying; we'll message you about the right plan."
    : pct >= 80 ? "You're close to this month's limit. Shopkeep keeps replying even if you go over." : what;
  return (
    <Block title={title} sub={note} end={<Badge label={`${u.plan_label} plan`} />}>
      <ProgressBar
        label={`${num(u.used)} of ${num(u.limit)}`}
        value={Math.min(u.used, u.limit)}
        max={u.limit}
        hasValueLabel
        formatValueLabel={() => `${pct}%`}
        variant={pct >= 100 ? "error" : pct >= 80 ? "warning" : "accent"}
      />
    </Block>
  );
}

// Only shown while a needed step is left; the optional one doesn't keep it here.
function SetupList({ productCount }: { productCount: number }) {
  const { me } = useSession();
  const d = setupDone(me.shop, productCount);
  const steps = [
    { done: d.instagram, label: "Connect your Instagram account", href: "#setup/instagram" },
    { done: d.products, label: "Add your products and prices", href: "#setup/products" },
    { done: d.shop, label: "Answer a few questions about your shop", href: "#setup/shop" },
    { done: d.payments, label: "Set up payments (UPI ID)", href: "#setup/payments" },
    { done: false, label: "Try your assistant in the test chat", href: "#test", isOptional: true },
    { done: d.golive, label: "Turn on the assistant", href: "#setup/golive" },
  ];
  const left = steps.filter((s) => !s.done && !s.isOptional).length;
  return (
    <Block
      height="100%"
      title={`Get set up · ${left} step${left > 1 ? "s" : ""} left`}
      end={<Button label="Continue setup" size="sm" variant="primary" href="#setup" />}
    >
      <List hasDividers edge="flush">
        {steps.map((s) => (
          <ListItem
            key={s.href}
            href={s.href}
            label={s.label}
            startContent={s.done ? <Icon icon="success" color="success" /> : <Icon icon={Circle} color="secondary" />}
            endContent={<Text type="supporting" color="secondary">{s.done ? "Done" : s.isOptional ? "Optional" : "To do"}</Text>}
          />
        ))}
      </List>
    </Block>
  );
}
