import { useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Card } from "@astryxdesign/core/Card";
import { ChatComposer, ChatLayout, ChatMessage, ChatMessageBubble, ChatMessageList, ChatSystemMessage } from "@astryxdesign/core/Chat";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Layout, LayoutContent } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { SpotArt } from "../lib/art";
import { api, type Message } from "../lib/api";
import { useLoad, useSession, useUi } from "../lib/app";
import { chatRows } from "../lib/chat";
import { ChatLoading } from "../lib/loading";
import { ActionButton, Loaded, PAGE_WIDTH, PageHeader, scrollPane } from "../lib/parts";

const TIPS = [
  "Ask a price the way customers do: “price??”, “XL iruka?”",
  "Go all the way to an order with a name, phone and address",
  "Give a wrong phone number or pincode and see it ask again",
  "Ask something not in your shop info. It should hand over to you, not make things up",
];

export function TestChat() {
  const { me } = useSession();
  const { run } = useUi();
  const isNarrow = useMediaQuery("(max-width: 1279.98px)");
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const chat = useLoad(async () => (await api<{ messages: Message[] }>("/test-chat")).messages);

  const send = async (value: string) => {
    const text = value.trim();
    if (!text || pending) return;
    setDraft("");
    setPending(text);
    const ok = await run(async () => chat.setData((await api<{ messages: Message[] }>("/test-chat", { method: "POST", body: { text } })).messages));
    if (!ok) setDraft(value);
    setPending(null);
  };

  return (
    <Layout
      contentWidth={PAGE_WIDTH}
      header={
        <PageHeader
          title="Test chat"
          sub="Chat like a customer would. Nothing goes to Instagram."
          actions={<ActionButton label="Start over" isDisabled={!!pending} action={async () => (await api("/test-chat/reset", { method: "POST" }), chat.reload())} />}
        >
          {!me.ai && <Banner status="warning" title="No AI key on the server yet" description="The assistant can't answer until GEMINI_API_KEY or ANTHROPIC_API_KEY is added." />}
        </PageHeader>
      }
      content={
        <LayoutContent>
          <HStack gap={4} height="100%">
            <StackItem size="fill">
              <Card padding={0} height="100%" style={scrollPane}>
                {/* ChatLayout scrolls inside a column of fixed height, with the reply box always in view. */}
                <VStack height="100%">
                  <ChatLayout
                    density="compact"
                    composer={<ChatComposer density="compact" value={draft} onChange={setDraft} onSubmit={send} isDisabled={!me.ai || !!pending} placeholder="e.g. Ferrari jersey price?" />}
                  >
                    <Loaded from={chat} loading={<ChatLoading />}>
                      {(messages) => {
                        // A live update can bring the message in before the reply is ready.
                        const isShown = messages.at(-1)?.sender === "customer" && messages.at(-1)?.text === pending;
                        return (
                          <ChatMessageList emptyState={<EmptyState icon={<SpotArt name="hello" />} title="Say hello" description="Message your assistant the way a customer would." />}>
                            {messages.length || pending ? [
                              ...chatRows(messages, "customer"),
                              pending && !isShown && <ChatMessage key="pending" sender="user"><ChatMessageBubble>{pending}</ChatMessageBubble></ChatMessage>,
                              pending && <ChatSystemMessage key="typing">typing…</ChatSystemMessage>,
                            ] : null}
                          </ChatMessageList>
                        );
                      }}
                    </Loaded>
                  </ChatLayout>
                </VStack>
              </Card>
            </StackItem>
            {!isNarrow && (
              <Card width="22rem" height="100%" style={scrollPane}>
                <VStack gap={4}>
                  <Heading level={2}>Things to try</Heading>
                  <List listStyle="disc">{TIPS.map((t) => <ListItem key={t} label={<Text>{t}</Text>} />)}</List>
                  <Text type="supporting" color="secondary">Orders you place here are real orders in your dashboard (marked from the test chat). Cancel them after.</Text>
                  {me.ai && <Text type="supporting" color="secondary">AI: {me.ai.provider} · {me.ai.model}</Text>}
                </VStack>
              </Card>
            )}
          </HStack>
        </LayoutContent>
      }
    />
  );
}
