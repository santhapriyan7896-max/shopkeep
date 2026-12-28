import { useState } from "react";
import { nextDue } from "../../../src/billing.mjs";
import { api } from "../lib/api";
import { day, dueLine, methodName, monthName, rupees } from "../lib/format";
import type { Payment, Shop } from "../lib/types";
import { Button, Card, Copy, Empty, Field, Head, Table, usePanel, useSubmit } from "./ui";

export function Payments() {
  const { data: { payments, today, webhook }, open, run, refresh, toast, confirm } = usePanel();
  const months = new Map<string, number>();
  for (const p of payments) months.set(p.paid_on.slice(0, 7), (months.get(p.paid_on.slice(0, 7)) ?? 0) + p.amount);
  const remove = async (p: Payment) => {
    const back = p.shop_name ? ` from ${p.shop_name}. Their due date goes back to ${p.prev_due_on ? day(p.prev_due_on, today) : "not set"}, unless you changed it since.` : "";
    if (!(await confirm("Remove this payment?", rupees(p.amount) + back, "Remove"))) return;
    await run(async () => {
      await api(`/admin/payments/${p.id}`, "DELETE");
      toast("Payment removed");
      await refresh();
    });
  };
  return (
    <>
      <Head title="Payments" sub="What shops have paid you for Shopkeep." />
      {months.size > 0 && <div className="stats">{[...months].sort().reverse().slice(0, 4).map(([m, t]) => <div className="stat" key={m}><span>{monthName(m)}</span><b>{rupees(t)}</b></div>)}</div>}
      <section className="card">
        {!payments.length ? <Empty>No payments yet. Open a shop and choose “Record payment”.</Empty> : (
          <Table heads={["Date", "Shop", "How", { num: "Amount" }, "Paid until", ""]}>
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="nowrap">{day(p.paid_on, today)}</td>
                <td>{p.shop_name ? <b>{p.shop_name}</b> : <span className="muted">Not linked</span>}{p.note && <div className="muted small">{p.note}</div>}</td>
                <td>{methodName(p.method)}</td>
                <td className="num"><b>{rupees(p.amount)}</b></td>
                <td className="nowrap">{day(p.covers_until, today)}</td>
                <td>{!p.shop_id && p.subscription_id ? <Button small onClick={() => open((close) => <AssignPayment payment={p} close={close} />)}>Choose shop</Button> : !p.ref && <Button small kind="danger" onClick={() => remove(p)}>Remove</Button>}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      <Card title="Take in Razorpay AutoPay payments automatically" sub="Set this up once in your own Razorpay account. Shops are then marked paid by themselves, and failed charges show up under Today.">
        <ol className="how">
          <li>In Razorpay, switch to <b>Live Mode</b> and open <b>Account &amp; Settings → Webhooks → Add new webhook</b>.</li>
          <li>Paste this URL:<Copy value={webhook.url} what="URL" />and this secret:<Copy value={webhook.secret} what="Secret" secret /></li>
          <li>Tick these events: <b>subscription.charged</b>, <b>subscription.pending</b>, <b>subscription.halted</b>, <b>subscription.cancelled</b>. Save.</li>
          <li>After you create a shop's subscription, paste its ID (sub_…) in <b>Shops → Open</b>.</li>
        </ol>
      </Card>
    </>
  );
}

export function RecordPayment({ shop: s, close }: { shop: Shop; close: () => void }) {
  const { data: { today }, run, refresh, toast } = usePanel();
  const [paidOn, setPaidOn] = useState(today);
  const [until, setUntil] = useState(() => nextDue(s, today));
  const { busy, onSubmit } = useSubmit((v) =>
    run(async () => {
      const { shop } = await api<{ shop: { billing: Shop["billing"] } }>(`/admin/shops/${s.id}/payments`, "POST", v);
      close();
      toast(`Payment saved. Next one due ${day(shop.billing.due_on, today)}`);
      await refresh();
    }),
  );
  return (
    <form onSubmit={onSubmit}>
      <h2>Record a payment</h2>
      <p className="muted small">{s.name} · {dueLine(s.billing, today)}</p>
      <div className="form-grid">
        <Field label="Amount (₹)"><input name="amount" type="number" min={1} required defaultValue={s.billing.price ?? ""} /></Field>
        <Field label="How they paid"><select name="method"><option value="upi">UPI</option><option value="razorpay link">Razorpay link</option><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="other">Other</option></select></Field>
        <Field label="Paid on"><input name="paid_on" type="date" required max={today} value={paidOn} onChange={(e) => { setPaidOn(e.target.value); if (e.target.value) setUntil(nextDue(s, e.target.value)); }} /></Field>
        <Field label="Next payment due"><input name="covers_until" type="date" required value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
        <Field label="Note" full><input name="note" placeholder="Optional, e.g. UPI reference" /></Field>
      </div>
      <div className="dlg-foot"><Button onClick={close}>Cancel</Button><Button type="submit" kind="primary" busy={busy}>Save payment</Button></div>
    </form>
  );
}

export function AssignPayment({ payment: p, close }: { payment: Payment; close: () => void }) {
  const { data: { shops, today }, run, refresh, toast } = usePanel();
  const { busy, onSubmit } = useSubmit((v) =>
    run(async () => {
      await api(`/admin/payments/${p.id}/shop`, "POST", v);
      close();
      toast("Payment linked");
      await refresh();
    }),
  );
  return (
    <form onSubmit={onSubmit}>
      <h2>Whose payment is this?</h2>
      <p className="muted small">{[`${rupees(p.amount)} on ${day(p.paid_on, today)}`, p.note, p.subscription_id].filter(Boolean).join(" · ")}</p>
      <Field label="Shop" hint="Later payments from this subscription go to the same shop by themselves."><select name="shop_id" required defaultValue=""><option value="" disabled>Choose…</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}{s.email && ` (${s.email})`}</option>)}</select></Field>
      <div className="dlg-foot"><Button onClick={close}>Cancel</Button><Button type="submit" kind="primary" busy={busy}>Link</Button></div>
    </form>
  );
}
