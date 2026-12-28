// What's in the settings window: its pages, and what the search finds on each one.
import { AtSign, Bot, CircleUserRound, CreditCard, MessageSquareText, Paintbrush, ShieldCheck, Store, Truck, type LucideIcon } from "lucide-react";

export type SettingsPage = { id: string; label: string; sub: string; icon: LucideIcon; isAdmin?: boolean; finds: string[] };

export const SETTINGS_GROUPS: { label: string; pages: SettingsPage[] }[] = [
  {
    label: "Assistant",
    pages: [
      { id: "general", label: "Assistant", sub: "Turn it on or off, and how it takes turns with your team.", icon: Bot, finds: ["Reply to Instagram DMs", "Wait for more messages", "Stay quiet after your team replies", "Team hours"] },
      { id: "knowledge", label: "Answers & policies", sub: "The assistant answers only from what's written here and in Products.", icon: MessageSquareText, finds: ["Returns and exchange", "Current offers", "Bulk and custom orders", "Other answers", "Holding message"] },
      { id: "instagram", label: "Instagram", sub: "The account the assistant replies from.", icon: AtSign, finds: ["Connect Instagram", "Disconnect Instagram"] },
    ],
  },
  {
    label: "Shop",
    pages: [
      { id: "shop", label: "Shop profile", sub: "Used to introduce your shop and answer basic questions.", icon: Store, finds: ["Shop name", "Logo", "Instagram handle", "City or area", "Shop phone", "Store address", "About the shop", "Order number prefix"] },
      { id: "delivery", label: "Delivery", sub: "What customers pay for delivery, and how long it takes.", icon: Truck, finds: ["Delivery time", "Delivery fee", "Free delivery above"] },
      { id: "payments", label: "Payments", sub: "How customers can pay you.", icon: CreditCard, finds: ["UPI", "UPI ID", "Cash on delivery", "COD fee", "Razorpay"] },
    ],
  },
  {
    label: "Account",
    pages: [
      { id: "account", label: "Account", sub: "Your sign-in for Shopkeep.", icon: CircleUserRound, finds: ["Change password", "Install app", "Sign out"] },
      { id: "appearance", label: "Appearance", sub: "How Shopkeep looks on this device.", icon: Paintbrush, finds: ["Light and dark"] },
      { id: "admin", label: "Admin", sub: "For Shopkeep's own team.", icon: ShieldCheck, isAdmin: true, finds: ["AI usage", "Invite links", "Founding-spot applications", "Shops, plans and usage", "Password reset link"] },
    ],
  },
];

export const settingsGroups = (isAdmin?: boolean) => SETTINGS_GROUPS.map((g) => ({ ...g, pages: g.pages.filter((p) => !p.isAdmin || isAdmin) }));
export const settingsHref = (id: string) => (id === "general" ? "#settings" : `#settings/${id}`);

export function searchSettings(pages: SettingsPage[], query: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return pages.flatMap((page) =>
    [page.label, ...page.finds.filter((f) => f !== page.label)]
      .filter((title) => words.every((w) => `${title} ${page.label}`.toLowerCase().includes(w)))
      .map((title) => ({ title, page })),
  );
}
