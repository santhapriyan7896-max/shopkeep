import { useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { ChatComposer, ChatLayout, ChatMessageList } from "@astryxdesign/core/Chat";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Layout, LayoutContent, LayoutHeader } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { StackItem } from "@astryxdesign/core/Stack";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { VStack } from "@astryxdesign/core/VStack";
import { SpotArt } from "../lib/art";
import { api, type Conversation, type Message, type Order } from "../lib/api";
import { useLoad, useSession, useUi } from "../lib/app";
import { chatRows } from "../lib/chat";
import { ago, when } from "../lib/format";
import { ChatLoading } from "../lib/loading";
import { ActionButton, COMPACT, Loaded, PAGE_WIDTH, PageHeader, TwoLines, scrollPane } from "../lib/parts";
import { useRoute } from "../lib/route";

const FILTERS = [["all", "All"], ["needs_human", "Needs you"], ["unread", "Unread"]];
const nameOf = (c: Conversation) => c.customer_name || (c.username ? "@" + c.username : "Customer");

export function Inbox() {
  const { me } = useSession();
  const { param: openId } = useRoute();
  const [filter, setFilter] = useState("all");
  const isNarrow = useMediaQuery(COMPACT);
  const ig = me.shop.instagram;
  const list = useLoad(async () => {
    const { conversations } = await api<{ conversations: Conversation[] }>(`/conversations?filter=${filter}`);
    return conversations.filter((c) => c.channel === "instagram");
  }, [filter]);

  const chats = (
    <VStack gap={3}>
      <TabList value={filter} onChange={setFilter} size="sm" aria-label="Show chats">
        {FILTERS.map(([k, l]) => <Tab key={k} value={k} label={l} />)}
      </TabList>
      <Loaded from={list}>
        {(conversations) =>
          conversations.length ? (
            <List>
              {conversations.map((c) => (
                <ListItem
                  key={c.id}
                  href={`#inbox/${c.id}`}
                  isSelected={c.id === openId}
                  align="start"
                  label={<Text weight={c.unread ? "bold" : "normal"} maxLines={1}>{nameOf(c)}</Text>}
                  description={(c.last_sender === "customer" ? "" : c.last_sender === "bot" ? "Assistant: " : "You: ") + (c.last_text || "")}
                  endContent={
                    <VStack gap={1} hAlign="end">
                      <Text type="supporting" color="secondary">{ago(c.last_message_at)}</Text>
                      {c.needs_human && <Badge variant="warning" label="Needs you" />}
                    </VStack>
                  }
                />
              ))}
            </List>
          ) : (
            <EmptyState
              isCompact
              icon={isNarrow && <SpotArt name="chats" isSmall />}
              title={filter === "all" ? "No chats yet" : "No chats here"}
              description={ig.connected ? undefined : "Connect Instagram in Settings to see your DMs here. Until then, try the test chat."}
              actions={ig.connected ? undefined : <Button label="Open test chat" size="sm" href="#test" />}
            />
          )
        }
      </Loaded>
    </VStack>
  );
  const thread = openId && <Thread key={openId} id={openId} hasBack={isNarrow} onRead={list.reload} />;

  if (isNarrow && thread) return thread;
  return (
    <Layout
      contentWidth={PAGE_WIDTH}
      header={
        <PageHeader
          title="Inbox"
          sub="Your Instagram chats, with the assistant's replies."
          actions={ig.connected ? <Text color="secondary">@{ig.username}</Text> : <Button label="Connect Instagram" size="sm" href="#settings/instagram" />}
        />
      }
      content={
        <LayoutContent>
          {isNarrow ? <Card>{chats}</Card> : (
            <HStack gap={4} height="100%">
              <Card width="clamp(18rem, 28%, 26rem)" height="100%" style={scrollPane}>{chats}</Card>
              <StackItem size="fill">
                <Card padding={0} height="100%" style={scrollPane}>
                  {thread || <Center height="100%"><EmptyState icon={<SpotArt name="chats" />} title="Pick a chat" description="Choose a conversation to read it and reply." /></Center>}
                </Card>
              </StackItem>
            </HStack>
          )}
        </LayoutContent>
      }
    />
  );
}

type ThreadData = { conversation: Conversation; messages: Message[]; orders: Order[] };

// Unsent replies per chat, so switching chats or turning a tablet doesn't lose them.
const drafts = new Map<string, string>();

function Thread({ id, hasBack, onRead }: { id: string; hasBack: boolean; onRead: () => void }) {
  const { refresh } = useSession();
  const { run } = useUi();
  const [draft, showDraft] = useState(drafts.get(id) ?? "");
  const setDraft = (text: string) => (drafts.set(id, text), showDraft(text));
  const [isSending, setSending] = useState(false);
  const thread = useLoad(async () => {
    const data = await api<ThreadData>(`/conversations/${id}`);
    onRead(); // opening a chat marks it as read
    return data;
  });

  return (
    <Loaded from={thread} loading={<ChatLoading />}>
      {({ conversation: c, messages, orders }) => {
        const isPaused = !!c.bot_paused_until && new Date(c.bot_paused_until) > new Date();
        const canReply = !!c.last_customer_message_at && Date.now() - new Date(c.last_customer_message_at).getTime() < 24 * 3600 * 1000;
        const send = async (value: string) => {
          const text = value.trim();
          if (!text) return;
          setSending(true);
          const sent = await run(() => api(`/conversations/${id}/reply`, { method: "POST", body: { text } }));
          setDraft(sent ? "" : value);
          if (sent) await thread.reload();
          setSending(false);
        };
        return (
          <Layout
            header={
              <LayoutHeader hasDivider padding={3}>
                <VStack gap={2}>
                  <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
                    <HStack gap={2} vAlign="center">
                      {hasBack && <Button label="Back" size="sm" href="#inbox" />}
                      <TwoLines top={<Text weight="semibold">{c.customer_name || "Customer"}</Text>} sub={c.username ? "@" + c.username : "Instagram"} />
                    </HStack>
                    <HStack gap={2} vAlign="center" wrap="wrap">
                      {orders.map((o) => <Token key={o.id} label={o.number} href="#orders" />)}
                      {c.needs_human && <ActionButton label="Mark handled" size="sm" action={async () => (await api(`/conversations/${id}/resolve`, { method: "POST" }), refresh())} />}
                      <ActionButton
                        label={isPaused ? "Resume assistant" : "Pause assistant"}
                        size="sm"
                        action={async () => (await api(`/conversations/${id}/bot`, { method: "POST", body: { paused: !isPaused } }), refresh())}
                      />
                    </HStack>
                  </HStack>
                  {isPaused && <Banner status="info" title={`You're handling this chat. The assistant stays quiet until ${when(c.bot_paused_until!)}.`} />}
                </VStack>
              </LayoutHeader>
            }
            content={
              <LayoutContent padding={0} isScrollable>
                {/* ChatLayout scrolls inside a column of fixed height, with the reply box always in view. */}
                <VStack height="100%">
                  <ChatLayout
                    density="compact"
                    composer={
                      canReply ? (
                        <ChatComposer density="compact" value={draft} onChange={setDraft} onSubmit={send} isDisabled={isSending} placeholder="Reply as the shop…" />
                      ) : (
                        <Banner status="info" title="Instagram only allows replies within 24 hours of the customer's last message." description="Reply from the Instagram app if needed." />
                      )
                    }
                  >
                    <ChatMessageList>{chatRows(messages, "shop")}</ChatMessageList>
                  </ChatLayout>
                </VStack>
              </LayoutContent>
            }
          />
        );
      }}
    </Loaded>
  );
}
