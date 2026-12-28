// Shopkeep's own fee: a strip above every screen when it's due, or when replies have stopped.
// The dates and rules are in src/billing.mjs; the older app has the same strip.
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { SUPPORT_WHATSAPP } from "./api";
import { useSession } from "./app";
import { rupees } from "./format";

const day = (ymd: string | null) => (ymd ? new Date(ymd + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }) : "");
const daysLeft = (ymd: string | null) => (ymd ? Math.ceil((Date.parse(ymd + "T00:00:00+05:30") - Date.now()) / 86400_000) : Infinity);

export function useBillingBanner() {
  const { name, billing: b } = useSession().me.shop;
  const amount = b.price ? ` of ${rupees(b.price)}` : "";
  const strip = (status: "info" | "warning" | "error", title: string, description: string) => {
    const isPaused = b.status === "paused";
    const text = isPaused ? `Hi CoGe, please turn the assistant back on for ${name}.` : `Hi CoGe, I want to pay for Shopkeep for ${name}.`;
    return (
      <Banner
        container="section"
        status={status}
        title={title}
        description={description}
        endContent={<Button label={isPaused ? "Message us" : "Pay on WhatsApp"} size="sm" href={`${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener" />}
      />
    );
  };
  if (b.status === "stopped") return strip("error", "Your assistant has stopped replying", `The payment${amount} due on ${day(b.due_on)} hasn't arrived. You can still read chats and reply yourself. It starts again as soon as you pay.`);
  if (b.status === "paused") return strip("error", "Your assistant is paused", "Shopkeep paused it. You can still read chats and reply yourself. Message us to turn it back on.");
  if (b.status === "due") return strip("warning", `Payment due: ${b.price ? rupees(b.price) : "your Shopkeep plan"}`, `It was due on ${day(b.due_on)}. Without it, the assistant stops replying on ${day(b.stops_on)}.`);
  if (b.status === "trial" && daysLeft(b.due_on) <= 3) return strip("info", `Your free trial ends on ${day(b.due_on)}`, `Pay the first month${amount} to keep the assistant replying.`);
  return undefined;
}
