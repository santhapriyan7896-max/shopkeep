import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { inviteMessage, num, waLink, when } from "../lib/format";
import type { AiUsage, Invite } from "../lib/types";
import { Button, Card, Copy, Empty, Head, LinkButton, Pill, Table, useCopy, usePanel, useSubmit } from "./ui";

/** Loads something this screen alone needs. */
function useLoad<T>(path: string) {
  const [value, setValue] = useState<T | null>(null);
  const { run } = usePanel();
  const load = useCallback(() => run(async () => setValue(await api<T>(path))), [path]); // `run` only reports errors
  useEffect(() => void load(), [load]);
  return [value, load] as const;
}

export function Tools() {
  const { data: { plans }, open, run, confirm, toast, signOut } = usePanel();
  const [invites, reload] = useLoad<{ invites: Invite[] }>("/admin/invites");
  const [usage] = useLoad<AiUsage>("/admin/ai-usage");
  const invite = useSubmit((v, form) =>
    run(async () => {
      const r = await api<{ invite: Invite }>("/admin/invites", "POST", v);
      form.reset();
      open((close) => <InviteLink invite={r.invite} close={close} />);
      await reload();
    }),
  );
  const reset = useSubmit((v) =>
    run(async () => {
      const { url, email } = await api<{ url: string; email: string }>("/admin/reset-link", "POST", v);
      open((close) => <ShareLink title="Password reset link" text={`For ${email}. Works once, for 24 hours.`} url={url} close={close} />);
    }),
  );
  const revoke = async (i: Invite) => {
    if (!(await confirm("Cancel this invite link?", "Nobody will be able to sign up with it.", "Cancel link"))) return;
    await run(async () => {
      await api(`/admin/invites/${i.id}`, "DELETE");
      toast("Invite cancelled");
      await reload();
    });
  };
  return (
    <>
      <Head title="Tools" sub="Invite links, password resets and AI use."><Button onClick={signOut}>Sign out</Button></Head>
      <div className="tools">
        <Card title="Invite links" sub="Each link creates one shop account. With a plan, a 14-day free trial starts when they sign up.">
          <form className="row" onSubmit={invite.onSubmit}>
            <input name="shop_name" className="grow" aria-label="Shop name" placeholder="Shop name (optional)" />
            <select name="plan" aria-label="Plan">{plans.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}<option value="">Not billed (your own test shops)</option></select>
            <Button type="submit" kind="primary" busy={invite.busy}>Make invite link</Button>
          </form>
          {invites && (invites.invites.length ? (
            <div className="bleed">
              <Table heads={["Shop", "Plan", "Made", "Status", ""]}>
                {invites.invites.map((i) => (
                  <tr key={i.id}>
                    <td>{i.shop_name ? <b>{i.shop_name}</b> : <span className="muted">–</span>}{i.application && <div className="muted small">@{i.application.instagram}</div>}</td>
                    <td>{i.plan ?? "not billed"}</td>
                    <td className="muted small">{when(i.created_at)}</td>
                    <td>{i.status === "used" ? <><Pill tone="green">Used</Pill><div className="muted small">{i.used_by_email} · {i.used_at && when(i.used_at)}</div></> : i.status === "expired" ? <Pill>Expired</Pill> : <><Pill tone="amber">Open</Pill><div className="muted small">until {new Date(i.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</div></>}</td>
                    <td className="nowrap">{i.status === "open" && <><Button small onClick={() => open((close) => <InviteLink invite={i} close={close} />)}>Link</Button> <Button small kind="danger" onClick={() => revoke(i)}>Cancel</Button></>}</td>
                  </tr>
                ))}
              </Table>
            </div>
          ) : <Empty>No invite links yet.</Empty>)}
        </Card>
        <Card title="AI usage" sub="Requests today: shops' assistants, the website demo, and checks when the server starts.">{usage && <Usage u={usage} />}</Card>
        <Card title="Password reset link" sub="For an owner who forgot their password. Check it's really them, then send it. It works once, for 24 hours.">
          <form className="row" onSubmit={reset.onSubmit}><input name="email" type="email" required className="grow" aria-label="Owner's account email" placeholder="Owner's account email" /><Button type="submit" kind="primary" busy={reset.busy}>Make link</Button></form>
        </Card>
      </div>
    </>
  );
}

function Usage({ u }: { u: AiUsage }) {
  const { today: t, days, ai } = u;
  const max = Math.max(1, ...days.map((d) => d.requests));
  return (
    <>
      <div className="ai-line">
        <div className="ai-big"><b>{num(t.requests)}</b><span>AI requests today</span></div>
        <div className="ai-split"><span><i className="dot shops" />{num(t.shops)} for shops</span><span><i className="dot demo" />{num(t.demo)} website demo</span>{t.startup > 0 && <span><i className="dot" />{num(t.startup)} server start checks</span>}</div>
        <Pill tone={t.limit_hits ? "amber" : "green"}>{t.limit_hits ? `Hit the limit ${num(t.limit_hits)}×` : "No limit hits"}</Pill>
      </div>
      {t.limit_hits > 0 && <p className="warn">The AI's limit ran out {num(t.limit_hits)} time{t.limit_hits > 1 && "s"} today. Shopkeep switched to another model where it could; otherwise customers got the holding message and the chat was flagged.</p>}
      <div className="ai-days">
        {days.map((d) => (
          <div key={d.day} className={d.limit_hits ? "ai-day hit" : "ai-day"} title={`${num(d.requests)} requests${d.limit_hits ? `, ${d.limit_hits} limit hits` : ""}`}>
            <div className="ai-bar"><i style={{ height: `${Math.round((d.requests / max) * 100)}%` }} /></div><b>{num(d.requests)}</b><span>{new Date(d.day + "T12:00:00").toLocaleDateString("en-IN", { weekday: "short" })}</span>
          </div>
        ))}
      </div>
      <p className="muted small">
        {ai && <>Using <span className="mono">{ai.model}</span>{ai.via && ` via ${ai.via}`}. </>}
        {ai?.via ? `Shops' replies are paid from the ${ai.via} wallet; the website demo uses your Google key.` : ai?.provider === "gemini" ? "Your daily limit is in Google AI Studio → Usage." : ""} A customer reply usually takes 1 request; taking an order takes 2–3.
      </p>
    </>
  );
}

export const ShareLink = ({ title, text, url, close }: { title: string; text: string; url: string; close: () => void }) => (
  <><h2>{title}</h2><p className="muted small">{text}</p><Copy value={url} what="Link" /><div className="dlg-foot"><Button onClick={close}>Done</Button></div></>
);

export function InviteLink({ invite: i, close }: { invite: Invite; close: () => void }) {
  const copy = useCopy();
  return (
    <>
      <h2>Invite link{i.shop_name && ` for ${i.shop_name}`}</h2>
      <p className="muted small">Creates one account, then stops working. Valid for 14 days.{i.plan && " Their free trial starts when they sign up."}</p>
      <Copy value={i.url ?? ""} what="Link" />
      <div className="dlg-foot"><Button onClick={close}>Done</Button><span className="grow" /><Button onClick={() => copy(inviteMessage(i), "Message")}>Copy message</Button><LinkButton kind="primary" href={waLink(i.application?.whatsapp ?? "", inviteMessage(i))}>Send on WhatsApp</LinkButton></div>
    </>
  );
}
