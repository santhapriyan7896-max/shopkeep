// The messages of a chat, used by the inbox and the test chat.
import type { ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { ChatMessage, ChatMessageBubble, ChatMessageMetadata, ChatSystemMessage } from "@astryxdesign/core/Chat";
import { Link } from "@astryxdesign/core/Link";
import { Thumbnail } from "@astryxdesign/core/Thumbnail";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import type { Message } from "./api";
import { safeUrl } from "./format";

const POSTS = ["share", "ig_post", "ig_reel"];

function Attachments({ message }: { message: Message }) {
  return (message.attachments || []).map((a, i) => {
    // Product photos the assistant sent: they're on our own server, unlike what customers send.
    if (a.type === "image" && a.url?.startsWith("/api/v1/photos/")) {
      const label = `Photo of ${a.title || "a product"}`;
      return <Thumbnail key={i} src={a.url} alt={label} label={label} onClick={() => window.open(a.url, "_blank", "noopener")} />;
    }
    const url = safeUrl(a.url);
    if (a.type === "button") return <Button key={i} label={a.title || "Open"} size="sm" href={url} isDisabled={!url} target="_blank" rel="noopener" />;
    return (
      <Text key={i} type="supporting">
        {POSTS.includes(a.type) ? "Shared a post" : `Sent a ${a.type}`}
        {url && <> · <Link href={url} target="_blank" rel="noopener">open</Link></>}
      </Text>
    );
  });
}

// `mine`: whose messages sit on the right. In the inbox that's the shop, in the test chat the customer.
export function chatRows(messages: Message[], mine: "shop" | "customer"): ReactNode[] {
  let lastDay = "";
  return messages.flatMap((m) => {
    const date = new Date(m.created_at);
    const day = date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
    const isCustomer = m.sender === "customer";
    const who = isCustomer ? "" : m.sender === "bot" ? "Assistant · " : "Team · ";
    const rows: ReactNode[] = [];
    if (day !== lastDay) rows.push(<ChatSystemMessage key={day} variant="divider">{day}</ChatSystemMessage>);
    lastDay = day;
    rows.push(
      <ChatMessage key={m.id} sender={isCustomer === (mine === "customer") ? "user" : "assistant"}>
        <ChatMessageBubble variant="filled" metadata={<ChatMessageMetadata timestamp={who + date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })} />}>
          <VStack gap={2} hAlign="start">
            {isCustomer && <Attachments message={m} />}
            {m.text && <Text color="inherit" style={{ whiteSpace: "pre-wrap" }} wordBreak="break-word">{m.text}</Text>}
            {!isCustomer && <Attachments message={m} />}
          </VStack>
        </ChatMessageBubble>
      </ChatMessage>,
    );
    return rows;
  });
}
