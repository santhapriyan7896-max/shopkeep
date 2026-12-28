import { api } from "../lib/api";
import { billingLine, day, dueLine, methodName, num, payMessage, rupees, STATUS, waLink, when } from "../lib/format";
import type { Shop } from "../lib/types";
import { RecordPayment } from "./Payments";
import { ShareLink } from "./Tools";
import { Button, Empty, Field, Head, LinkButton, Pill, Table, usePanel, useSubmit } from "./ui";

const StatusPill = ({ shop }: { shop: Shop }) => <Pill tone={STATUS[shop.billing.status][1]}>{STATUS[shop.billing.status][0]}</Pill>;

export function Shops() {
  const { data: { shops, today }, open } = usePanel();
  return (
    <>
      <Head title="Shops" sub="Every shop on Shopkeep: its plan, payments and use this month." />
      <section className="card">
        {!shops.length ? <Empty>No shops yet.</Empty> : (
          <Table heads={["Shop", "Billing", "Plan", "Conversations", "Last customer", ""]}>
            {shops.map((s) => {
              const pct = s.limit ? Math.round((s.used / s.limit) * 100) : null;
              return (
                <tr key={s.id}>
                  <td><b>{s.name}</b><div className="muted small">{s.instagram ? `@${s.instagram}` : "Instagram not connected"}</div></td>
                  <td><StatusPill shop={s} /><div className="muted small">{billingLine(s, today)}</div></td>
                  <td>{s.billing.plan_label ? <>{s.billing.plan_label}<div className="muted small">{rupees(s.billing.price)}/month</div></> : <span className="muted">None</span>}</td>
                  <td>{num(s.used)}{s.limit !== null && pct !== null && <> <span className="muted small">/ {num(s.limit)}</span> <Pill tone={pct >= 100 ? "red" : pct >= 80 ? "amber" : ""}>{pct}%</Pill></>}<div className="muted small">Assistant {s.bot_enabled ? "on" : "off"}</div></td>
                  <td className="muted small">{s.last_customer_at ? when(s.last_customer_at) : "Never"}</td>
                  <td><Button small onClick={() => open((close) => <ShopForm shop={s} close={close} />)}>Open</Button></td>
                </tr>
              );
            })}
          </Table>
        )}
      </section>
    </>
  );
}

function ShopForm({ shop: s, close }: { shop: Shop; close: () => void }) {
  const { data: { plans, payments, today }, open, run, refresh, toast, confirm } = usePanel();
  const paid = payments.filter((p) => p.shop_id === s.id);
  const save = (body: unknown, done: string) =>
    run(async () => {
      await api(`/admin/shops/${s.id}`, "POST", body);
      close();
      toast(done);
      await refresh();
    });
  const { busy, onSubmit } = useSubmit((v) => save({ ...v, on_trial: "on_trial" in v }, "Saved"));
  const pause = async () => {
    if (!s.paused_by_admin && !(await confirm(`Pause ${s.name}?`, "Customers get no automatic replies until you resume it.", "Pause"))) return;
    await save({ paused_by_admin: !s.paused_by_admin }, s.paused_by_admin ? "Assistant resumed" : "Assistant paused");
  };
  const reset = () =>
    run(async () => {
      const { url } = await api<{ url: string }>("/admin/reset-link", "POST", { email: s.email });
      open((done) => <ShareLink title="Password reset link" text={`For ${s.email}. Works once, for 24 hours. Check it's really them first.`} url={url} close={done} />);
    });
  return (
    <form onSubmit={onSubmit}>
      <div className="row"><h2 className="grow">{s.name}</h2><StatusPill shop={s} /></div>
      <p className="muted small">{s.email} · joined {when(s.created_at)}<br />{dueLine(s.billing, today)}</p>
      <div className="row">
        <Button small kind="primary" onClick={() => (close(), open((done) => <RecordPayment shop={s} close={done} />))}>Record payment</Button>
        <LinkButton small href={waLink(s.whatsapp, payMessage(s, today))}>WhatsApp</LinkButton>
        <Button small onClick={pause}>{s.paused_by_admin ? "Resume the assistant" : "Pause the assistant"}</Button>
        <Button small onClick={reset}>Password reset link</Button>
      </div>
      <div className="form-grid">
        <Field label="Plan"><select name="plan" defaultValue={s.plan ?? ""}><option value="">None</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.label}, {rupees(p.price)}/month</option>)}</select></Field>
        <Field label="Next payment due" hint="Unpaid 3 days after this, the assistant stops. Empty = never billed."><input type="date" name="due_on" defaultValue={s.due_on ?? ""} /></Field>
        <Field label="Owner's WhatsApp"><input name="owner_whatsapp" inputMode="tel" placeholder="10 digits" defaultValue={s.whatsapp} /></Field>
        <Field label="Razorpay subscription ID" hint="Links AutoPay payments to this shop."><input name="subscription_id" placeholder="sub_…" defaultValue={s.subscription_id ?? ""} /></Field>
        <label className="full check"><input type="checkbox" name="on_trial" defaultChecked={s.on_trial} /> On free trial (hasn't paid yet)</label>
        <Field label="Notes, only you see these" full><textarea name="admin_notes" rows={3} defaultValue={s.admin_notes} /></Field>
      </div>
      <h3>Payments</h3>
      {paid.length ? <ul className="hist">{paid.map((p) => <li key={p.id}><span>{day(p.paid_on, today)} · {methodName(p.method)}{p.note && ` · ${p.note}`}</span><b>{rupees(p.amount)}</b></li>)}</ul> : <p className="muted small">None yet.</p>}
      <div className="dlg-foot"><Button onClick={close}>Cancel</Button><Button type="submit" kind="primary" busy={busy}>Save</Button></div>
    </form>
  );
}
