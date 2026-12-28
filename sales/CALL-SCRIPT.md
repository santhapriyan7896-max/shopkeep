# Selling Shopkeep: outreach and call script

Goal for each step is just the **next** step: DM → reply → call → 15-minute demo → free trial → paying.
Speak in whatever language the owner is comfortable with. Keep it short and friendly; you're a fellow small business, not a call centre.

Use `lead-tracker.csv` (opens in Google Sheets or Excel) to log every shop.

---

## 1. Find the right shops (30 min a day)

Good fits:
- Sell on Instagram and their posts say **"DM for price"**, "DM to order" or "price in DM"
- Clothing, jerseys, sneakers, sarees, cosmetics, accessories, home decor
- About 2,000–100,000 followers and posting every week
- A phone or WhatsApp number in the bio (needed for step 3)

Where to look: Instagram search for things like "jersey shop", "sneakers india", "saree collection", "DM for price", plus your city's name. Open one good shop, then check its "Suggested for you" accounts for more like it.

Skip: shops with a full website checkout and no "DM" posts, and accounts with no activity in a month.

**Target: 20 new shops a day.**

---

## 2. First touch: Instagram DM

> Hi! I saw your posts say "DM for price". We built Shopkeep, an assistant that replies to those DMs in seconds, even at 1 AM, and takes UPI payments inside Instagram. Here's a 2-minute video of it: [video link]
> We're taking 10 founding shops at ₹999/month with a free 14-day trial. Want me to show it with your own products?

If no reply in 2 days, one follow-up:

> Hi again! Just checking if you saw this. Happy to do a quick 15-minute demo whenever suits you. No pressure 🙂

No reply after that: mark "no reply" and move on.

---

## 3. WhatsApp (if they gave a number, or before calling)

> Hi, this is [your name] from CoGe. We make Shopkeep, an assistant that answers your Instagram DMs day and night, takes orders and UPI payments. 2-minute video: [video link]. Can I call you for 5 minutes today or tomorrow?

---

## 4. The call (5 minutes)

**Opener (10 seconds)**
> Hi, is this [shop name]? I'm [name] from CoGe in [city]. I sent you a message about Shopkeep, for your Instagram DMs. Do you have 2 minutes?

If no: "When's a better time?" Write it down, call then.

**Ask, then listen (the most important part)**
- "Roughly how many DMs do you get in a day?"
- "Who replies to them? What happens to messages that come late at night?"
- "Do customers ever ask 'price?' and then disappear?"

Let them talk. Their answer is your pitch.

**Pitch (20 seconds)**
> Shopkeep replies to every DM in seconds with your prices, sizes and stock, takes the order, checks the address, and sends a UPI link inside Instagram. The money goes straight to your account, no commission. Anything tricky, like complaints or bulk orders, comes to you. In the morning you see everything in one app.

**Offer**
> We're taking 10 founding shops. ₹999 a month, locked for a year, and the first 14 days are free. We set it up with you.

**Close: ask for the demo, not the sale**
> Can I show you in 15 minutes with your own products? Tomorrow at [time], or is [time] better?

Book it, send a calendar or WhatsApp reminder, update the tracker.

---

## 5. Common questions and what to say

**"I reply to DMs myself."**
> That's great during the day. What about after 10 PM, or when you're packing orders? Shopkeep only covers the times you can't, and you can switch it off anytime.

**"Customers will know it's a bot."**
> It doesn't pretend to be a person. It writes short, normal replies like your staff, and if someone wants a human it passes the chat to you.

**"Is my Instagram account safe?"**
> Yes. It connects through Meta's official login, the same way other Instagram business tools do. We never ask for your password, and you can disconnect it anytime.

**"It's too expensive."**
> At ₹999 it pays for itself if it saves one or two orders a month that would have gone to another page. And the first 14 days are free, so you'll see the numbers before you pay.

**"What if it gives a wrong answer?"**
> It only uses the prices and products you give it. If it doesn't know, it says so and flags the chat for you.

**"Send me the details."**
> Sure, I'll WhatsApp the video now. Can I call you on [day] after you've watched it? 2 minutes.

**"Do I have to pay commission?"**
> No, 0%. Customers pay into your own Razorpay account.

**"My customers write in [language]."**
> It replies in plain English by default, and if a customer writes in a mix like Hinglish it follows them. Let's test it in the demo with real messages from your DMs.

---

## 6. The 15-minute demo

1. Open the live demo on the website and let them try it as a customer.
2. Ask for 5–10 of their products (or a screenshot of their price list) and paste a few into the test chat in the Shopkeep app, so they see their own products answered.
3. Ask them to send a message the way their customers do.
4. Show the morning view: orders, enquiries, things that need them.
5. Close: "Shall we start your 14 days free? I'll set it up with you today."

---

## 7. After they say yes

1. Send their invite link: admin panel → **Leads** → open the shop → **Make invite link** (or **Tools** → Make invite link). Their 14-day trial starts when they sign up; tell them the assistant pauses if a payment is more than 3 days late. Then **Send on WhatsApp**. The link works once, for 14 days, and starts them on the Founding plan.
2. On a call, go through the setup with them: it opens right after sign-up (Instagram → products → shop questions → UPI ID → go live). Import products from a sheet if they have one.
3. Test it together with a message from their own phone, then turn the assistant on (last setup step).
4. Mark "trial" in the tracker with the start date.
5. Day 10: check in on WhatsApp ("How's it going? Anything it got wrong?").
6. Day 13: send the Razorpay subscription link, starting on day 15 (see "Sending a subscription" below).
7. Ask happy shops for a one-line quote or a screenshot you can share.

---

## Sending a subscription (Razorpay)

Create these in Razorpay → Subscriptions → Plans before sending a subscription at the new prices:

| Plan | Amount | Razorpay plan ID |
|---|---|---|
| Shopkeep Founding | ₹999 / month | create it, then paste the ID here |
| Shopkeep Starter | ₹1,499 / month | create it, then paste the ID here |
| Shopkeep Growth | ₹2,999 / month | create it, then paste the ID here |

1. Razorpay dashboard → Subscriptions → **Create subscription**.
2. Pick the shop's plan. Founding: set it to run 12 months (the price lock).
3. Start date: the day after their 14-day trial ends.
4. Add the owner's name, phone and email, and choose to send the link by SMS/email, or copy the link.
5. WhatsApp them the link: "Here's your Shopkeep subscription. Approve it once in your UPI app and it renews monthly. First charge on [date]."
6. They approve the UPI AutoPay mandate once; Razorpay charges every month after that.
7. In the admin panel, open the shop and paste the subscription ID (sub_…). Payments then mark the shop as paid by themselves (needs the one-time webhook under **Payments**).
8. If a charge fails, the shop shows up under **Today**. Unpaid on day 3 after the due date, its assistant stops replying until they pay.

Old plans, don't use for new shops: Founding ₹1,499 `plan_UBdZh1aKIlploo`, Starter ₹1,999 `plan_UBda9E2SOpz1A9`, Growth ₹3,999 `plan_UBdaYgSn2fSkYh`.

Plans can't be edited in Razorpay. To change a price, create a new plan; existing subscriptions keep theirs.

---

## Daily rhythm

| Time | Do |
|---|---|
| Morning | Find 20 shops, send 20 DMs |
| Afternoon | Calls and WhatsApp follow-ups |
| Evening | Demos (owners are freer after 6 PM), update the tracker |

Rough numbers to expect: 100 shops contacted → 10–15 conversations → 3–5 trials. Track yours and adjust the message if replies are low.
