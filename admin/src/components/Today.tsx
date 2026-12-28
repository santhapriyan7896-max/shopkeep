import type { ReactNode } from "react";
import { billingLine, day, igDmLink, longDay, num, payMessage, plural, rupees, waLink } from "../lib/format";
import { todos } from "../lib/todos";
import type { Todo } from "../lib/todos";
import { LeadForm } from "./Leads";
import { AssignPayment, RecordPayment } from "./Payments";
import { Button, Empty, Head, LinkButton, Pill, usePanel } from "./ui";

export function Today() {
  const { data } = usePanel();
  const { today, shops, leads, payments } = data;
  const received = payments.filter((p) => p.paid_on.startsWith(today.slice(0, 7)));
  const paying = shops.filter((s) => !s.billing.trial && s.billing.due_on && ["active", "due"].includes(s.billing.status));
  const list = todos(data);
  return (
    <>
      <Head title="Today" sub={longDay(today)} />
      <div className="stats">
        <Stat href="#payments" label="Received this month" value={rupees(received.reduce((t, p) => t + p.amount, 0))} note={plural(received.length, "payment")} />
        <Stat href="#shops" label="Monthly income" value={rupees(paying.reduce((t, s) => t + (s.billing.price ?? 0), 0))} note={plural(paying.length, "paying shop")} />
        <Stat href="#shops" label="On trial" value={num(shops.filter((s) => s.billing.status === "trial").length)} note={`${num(shops.length)} shops in all`} />
        <Stat href="#leads" label="Open leads" value={num(leads.filter((a) => !["paying", "not a fit"].includes(a.status)).length)} note={`${num(leads.filter((a) => a.status === "new").length)} not contacted`} />
      </div>
      <section className="card">
        <header className="card-head"><h2>To do</h2>{list.length > 0 && <Pill tone="amber">{list.length}</Pill>}</header>
        {list.length ? <ul className="todo">{list.map((t) => <TodoRow key={t.key} t={t} />)}</ul> : <Empty>Nothing needs you right now. Payments, trials ending and follow-ups show up here.</Empty>}
      </section>
    </>
  );
}

const Stat = ({ href, label, value, note }: { href: string; label: string; value: string; note: string }) => (
  <a className="stat" href={href}><span>{label}</span><b>{value}</b><small>{note}</small></a>
);

function TodoRow({ t }: { t: Todo }) {
  const { data: { today }, open } = usePanel();
  const row = (title: ReactNode, text: ReactNode, actions: ReactNode) => <li><div className="what">{title}<p>{text}</p></div>{actions}</li>;
  if ("payment" in t) {
    const p = t.payment;
    return row(<><b>{rupees(p.amount)}</b> from Razorpay isn't linked to a shop</>, [p.note, p.subscription_id, day(p.paid_on, today)].filter(Boolean).join(" · "), <Button small kind="primary" onClick={() => open((close) => <AssignPayment payment={p} close={close} />)}>Choose shop</Button>);
  }
  if ("lead" in t) {
    const a = t.lead;
    const actions = (
      <>
        {a.whatsapp ? <LinkButton small href={waLink(a.whatsapp)}>WhatsApp</LinkButton> : <LinkButton small href={igDmLink(a.instagram)}>Instagram DM</LinkButton>}
        <Button small onClick={() => open((close) => <LeadForm lead={a} close={close} />)}>Open</Button>
      </>
    );
    if (t.kind === "applied") return row(<><b>{a.shop_name}</b> applied on the website</>, [`@${a.instagram}`, a.sells, a.city, a.dms_per_day && `${a.dms_per_day} DMs a day`].filter(Boolean).join(" · "), actions);
    const late = a.next_on !== null && a.next_on < today;
    return row(<>Follow up with <b>{a.shop_name}</b></>, <>{late ? <span className="late">Since {day(a.next_on, today)}</span> : "Today"} · {a.status}{a.notes && ` · ${a.notes.slice(0, 120)}`}</>, actions);
  }
  const s = t.shop;
  const title = { stopped: <><b>{s.name}</b> has stopped: unpaid</>, due: <><b>{s.name}</b> hasn't paid</>, trial: <><b>{s.name}</b>'s trial is ending</> }[t.kind];
  return row(title, billingLine(s, today), <><LinkButton small href={waLink(s.whatsapp, payMessage(s, today))}>WhatsApp</LinkButton><Button small kind="primary" onClick={() => open((close) => <RecordPayment shop={s} close={close} />)}>Record payment</Button></>);
}
