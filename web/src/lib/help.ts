// The guides in Help. Plain facts about how Shopkeep behaves: when that changes, change it here too.
import { AtSign, Bot, CircleHelp, CreditCard, MessageCircle, Package, Rocket, ShoppingBag, type LucideIcon } from "lucide-react";

export type Guide = {
  id: string;
  title: string;
  sub: string;
  icon: LucideIcon;
  items: { q: string; a: string[]; isSteps?: boolean; link?: { label: string; href: string } }[];
};

export const GUIDES: Guide[] = [
  {
    id: "start", title: "Getting started", sub: "From a new account to live replies", icon: Rocket,
    items: [
      { q: "What do I need before I start?", a: ["An Instagram Business or Creator account for your shop.", "Your products with prices, and stock per size if you sell sizes.", "Your UPI ID, or cash on delivery."] },
      { q: "How do I set up my shop?", isSteps: true, a: ["Connect your Instagram.", "Add your products, one by one or from a sheet.", "Answer a few questions about delivery and returns.", "Add how customers pay you.", "Try the test chat, then turn the assistant on."], link: { label: "Open shop setup", href: "#setup" } },
      { q: "Can I try it before customers see it?", a: ["Yes. The test chat uses the same assistant, products and settings, and nothing goes to Instagram.", "Orders you place there are real orders in your dashboard and use up stock. Cancel them afterwards to put the stock back."], link: { label: "Open test chat", href: "#test" } },
      { q: "Can I install Shopkeep like an app?", a: ["Yes, on your phone or computer. It gets its own icon and opens in its own window. It still needs the internet.", "On Android or a computer, open Account in Settings and choose Install. If there's no button, use Install app or Add to Home screen in your browser's menu.", "On an iPhone or iPad, tap Share in your browser, then Add to Home Screen."], link: { label: "Open account settings", href: "#settings/account" } },
    ],
  },
  {
    id: "assistant", title: "Your assistant", sub: "What it says, and when it stays quiet", icon: Bot,
    items: [
      { q: "How does it know what to say?", a: ["It uses only your products, shop profile, delivery and payment settings, and what you write under Answers & policies.", "If something isn't there, it tells the customer it will check with the team and marks the chat for you."], link: { label: "Open Answers & policies", href: "#settings/knowledge" } },
      { q: "Which languages does it speak?", a: ["It answers in the customer's language, including mixes like Tanglish and Hinglish."] },
      { q: "When does it hand a chat to me?", a: ["For complaints, wrong or damaged items, refunds, bargaining beyond your offers, and anything it can't answer.", "Those chats show “Needs you” in the inbox and appear under Activity on Home."], link: { label: "Open inbox", href: "#inbox" } },
      { q: "Does it talk over me when I reply?", a: ["No. When someone from your team replies, here or in the Instagram app, the assistant stays quiet in that chat. The normal time is 12 hours, and you can change it.", "To bring it back sooner, open the chat and choose Resume assistant."], link: { label: "Change reply timing", href: "#settings" } },
      { q: "Why does it wait a few seconds before replying?", a: ["Customers often send two or three messages in a row. The assistant waits a moment so it can answer them together."], link: { label: "Change reply timing", href: "#settings" } },
      { q: "How do I turn it off?", a: ["Use the switch at the top of Settings. Messages still arrive in your inbox, and you reply yourself."], link: { label: "Open assistant settings", href: "#settings" } },
    ],
  },
  {
    id: "inbox", title: "Inbox", sub: "Reading and answering chats", icon: MessageCircle,
    items: [
      { q: "Why can't I reply to a chat?", a: ["Instagram only allows replies within 24 hours of the customer's last message. After that, reply from the Instagram app if you need to."] },
      { q: "What does Mark handled do?", a: ["It removes “Needs you” from the chat. The assistant carries on answering there unless it's paused."] },
      { q: "Where is my reply sent from?", a: ["From your shop's Instagram account, like any other DM you send."] },
    ],
  },
  {
    id: "products", title: "Products", sub: "Prices, sizes, stock and sheets", icon: Package,
    items: [
      { q: "How do I add many products at once?", isSteps: true, a: ["Choose Import from sheet and download the sample sheet.", "Fill in one product per row. Name and price are needed.", "Save it as CSV and upload it, or paste the cells.", "Check the preview, then import. Products with the same name are updated."], link: { label: "Open products", href: "#products" } },
      { q: "Can the assistant send photos?", a: ["Yes. Open a product and add up to 5 photos. When a customer asks about it, the assistant sends up to 3 of them with its answer.", "If a question fits several products, it sends one photo of each."], link: { label: "Open products", href: "#products" } },
      { q: "How does stock work?", a: ["Each order takes what was ordered off the stock, per size if the product has sizes. Cancelling the order puts it back.", "At 0 left it's sold out, and the assistant says so and stops taking orders for it.", "When new pieces arrive or you sell in the shop, use the pencil next to the stock to change the numbers.", "You can leave stock empty for something you don't count. The assistant then always offers it."], link: { label: "Open products", href: "#products" } },
      { q: "How do I hide a product?", a: ["Open the ••• menu next to it and choose Hide from customers. The assistant stops offering it, and you keep the details."], link: { label: "Open products", href: "#products" } },
      { q: "How does it recognise a post a customer shares?", a: ["Add the Instagram post links to the product. When a customer shares one of them and asks “Price?”, the assistant knows which product it is."] },
    ],
  },
  {
    id: "orders", title: "Orders", sub: "From booking to delivery", icon: ShoppingBag,
    items: [
      { q: "What do the statuses mean?", a: ["Waiting for payment: a UPI order that isn't paid yet.", "COD · review: a cash on delivery order for you to check and confirm.", "Paid or Confirmed: ready to pack and ship.", "Shipped, Delivered and Cancelled: as they say."], link: { label: "Open orders", href: "#orders" } },
      { q: "Does the customer hear about changes?", a: ["Yes. They get a DM when an order is confirmed, paid, shipped or cancelled, if Instagram still allows a reply. The message after an update tells you whether the customer was told.", "Marking an order delivered doesn't send a DM."] },
      { q: "What happens to unpaid orders?", a: ["UPI orders that aren't paid within 24 hours are cancelled, and the stock goes back."] },
      { q: "How do I send a tracking number?", a: ["Open the order, choose Mark shipped, and enter the courier and tracking number. The customer gets it in the DM."] },
    ],
  },
  {
    id: "payments", title: "Payments", sub: "UPI, cash on delivery and Razorpay", icon: CreditCard,
    items: [
      { q: "How do UPI payments work?", a: ["The assistant sends your UPI ID and asks for a screenshot. Check your bank app, then open the order and choose Mark as paid."], link: { label: "Open payment settings", href: "#settings/payments" } },
      { q: "Can payments confirm themselves?", a: ["Yes, with your own Razorpay account. Customers get a payment link, and the order confirms itself when they pay."], link: { label: "Connect Razorpay", href: "#settings/payments" } },
      { q: "Does Shopkeep take a cut?", a: ["No. The money goes straight to you."] },
    ],
  },
  {
    id: "instagram", title: "Instagram", sub: "Connecting, and fixing problems", icon: AtSign,
    items: [
      { q: "How do I connect Instagram?", isSteps: true, a: ["Make sure the account is a Business or Creator account.", "In the Instagram app, open Settings → Messages and story replies → Message controls → Connected tools, and turn on Allow access to messages.", "In Shopkeep, choose Connect Instagram and pick your shop's account."], link: { label: "Open Instagram settings", href: "#settings/instagram" } },
      { q: "Messages aren't arriving. What should I check?", a: ["Instagram is connected in Settings.", "Allow access to messages is turned on in the Instagram app.", "If both are fine, disconnect and connect again."], link: { label: "Open Instagram settings", href: "#settings/instagram" } },
      { q: "Messages arrive but the assistant doesn't answer. Why?", a: ["The assistant may be switched off in Settings.", "It may be paused in that chat because someone from your team replied.", "If it can't get an answer from the AI, it sends your holding message and marks the chat for you."], link: { label: "Open assistant settings", href: "#settings" } },
    ],
  },
  {
    id: "account", title: "Account and plans", sub: "Password, usage and limits", icon: CircleHelp,
    items: [
      { q: "What counts as a conversation?", a: ["One customer chatting within 24 hours, however many messages they send."], link: { label: "See this month's usage", href: "#home" } },
      { q: "What happens if I go over my plan?", a: ["Shopkeep keeps replying. You get an alert at 80% and at 100%, and we'll message you about the right plan."] },
      { q: "How do I change my password?", a: ["Open Account in Settings. Changing it signs you out on your other devices."], link: { label: "Open account settings", href: "#settings/account" } },
    ],
  },
];
