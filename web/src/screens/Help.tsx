import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Collapsible, CollapsibleGroup } from "@astryxdesign/core/Collapsible";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { Search } from "lucide-react";
import { SpotArt, StreetFooter } from "../lib/art";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP } from "../lib/api";
import { GUIDES, type Guide } from "../lib/help";
import { Block, Page } from "../lib/parts";
import { useRoute } from "../lib/route";

export function Help() {
  const { param } = useRoute();
  const guide = GUIDES.find((g) => g.id === param);
  return guide ? <GuidePage key={guide.id} guide={guide} /> : <Overview />;
}

function Overview() {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = GUIDES.map((g) => ({
    ...g,
    items: g.items.filter((i) => {
      const text = [g.title, i.q, ...i.a].join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    }),
  })).filter((g) => g.items.length);

  return (
    <Page title="Help" sub="Short guides to running your shop with Shopkeep.">
      <VStack gap={4}>
        <TextInput label="Search help" isLabelHidden placeholder="Search help, e.g. refund or stock" size="lg" startIcon={<Icon icon={Search} size="sm" />} value={query} onChange={setQuery} hasClear width="100%" />
        {!words.length ? (
          <Grid columns={{ minWidth: 280, max: 3 }} gap={4}>
            {GUIDES.map((g) => (
              <ClickableCard key={g.id} label={g.title} href={`#help/${g.id}`}>
                <VStack gap={3}>
                  <Icon icon={g.icon} color="secondary" />
                  <VStack gap={0.5}>
                    <Text type="large" weight="semibold">{g.title}</Text>
                    <Text color="secondary">{g.sub}</Text>
                  </VStack>
                </VStack>
              </ClickableCard>
            ))}
          </Grid>
        ) : found.length ? (
          found.map((g) => <Block key={g.id} title={g.title}><Questions key={query} items={g.items} /></Block>)
        ) : (
          <Block title="No matches"><EmptyState isCompact icon={<SpotArt name="search" isSmall />} title={`Nothing found for “${query.trim()}”`} description="Try a simpler word, or contact us below." /></Block>
        )}
        <Contact />
        {!words.length && <StreetFooter />}
      </VStack>
    </Page>
  );
}

function GuidePage({ guide }: { guide: Guide }) {
  return (
    <Page title={guide.title} sub={guide.sub} actions={<Button label="All guides" href="#help" />}>
      <VStack gap={4}>
        <Block title="Questions"><Questions items={guide.items} isFirstOpen /></Block>
        <Contact />
      </VStack>
    </Page>
  );
}

function Questions({ items, isFirstOpen }: { items: Guide["items"]; isFirstOpen?: boolean }) {
  return (
    <CollapsibleGroup type="multiple" hasDividers defaultValue={isFirstOpen ? [items[0].q] : []}>
      {items.map((i) => (
        <Collapsible key={i.q} value={i.q} trigger={i.q}>
          <VStack gap={3}>
            {i.isSteps
              ? <List listStyle="decimal">{i.a.map((t) => <ListItem key={t} label={<Text>{t}</Text>} />)}</List>
              : i.a.map((t) => <Text key={t}>{t}</Text>)}
            {i.link && <HStack><Button label={i.link.label} size="sm" href={i.link.href} /></HStack>}
          </VStack>
        </Collapsible>
      ))}
    </CollapsibleGroup>
  );
}

function Contact() {
  return (
    <Block title="Still stuck?">
      <Text>
        Message us on <Link href={SUPPORT_WHATSAPP} target="_blank" rel="noopener">WhatsApp</Link> or email <Link href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</Link>.
      </Text>
    </Block>
  );
}
