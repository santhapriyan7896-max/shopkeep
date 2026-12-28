import { useState } from "react";
import { api } from "../lib/api";
import { capital, day, igDmLink, igLink, plural, waLink, when } from "../lib/format";
import { readLeads } from "../lib/leads-sheet";
import type { Invite, Lead } from "../lib/types";
import { InviteLink } from "./Tools";
import { Button, Empty, Field, Head, LinkButton, Out, Table, usePanel, useSubmit } from "./ui";

export function Leads() {
  const { data: { leads, statuses }, open } = usePanel();
  const [stage, setStage] = useState("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = leads.filter((a) => (stage === "all" || a.status === stage) && (!q || [a.shop_name, a.instagram, a.city, a.sells, a.notes, a.whatsapp].join(" ").toLowerCase().includes(q)));
  return (
    <>
      <Head title="Leads" sub="Shops you're talking to, from your list and the website form.">
        <Button onClick={() => open((close) => <ImportLeads close={close} />)}>Import a sheet</Button>
        <Button kind="primary" onClick={() => open((close) => <LeadForm close={close} />)}>Add lead</Button>
      </Head>
      <div className="filters">
        <input type="search" aria-label="Search leads" placeholder="Search name, handle, city…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="chips">
          {["all", ...statuses].map((st) => (
            <button key={st} className={st === stage ? "on" : ""} aria-pressed={st === stage} onClick={() => setStage(st)}>{capital(st)}<i>{st === "all" ? leads.length : leads.filter((a) => a.status === st).length}</i></button>
          ))}
        </div>
      </div>
      <section className="card">
        {list.length ? <Table heads={["Shop", "Contact", "Stage", "Follow up", "Notes", ""]}>{list.map((a) => <LeadRow key={a.id} lead={a} />)}</Table> : <Empty>{leads.length ? "No leads match." : "No leads yet. Import your lead sheet or add one."}</Empty>}
      </section>
    </>
  );
}

function LeadRow({ lead: a }: { lead: Lead }) {
  const { data: { statuses, today }, open, run, refresh, toast } = usePanel();
  const [moving, setMoving] = useState<string | null>(null); // shown until the server confirms
  const move = async (status: string) => {
    setMoving(status);
    await run(async () => {
      await api(`/admin/applications/${a.id}`, "POST", { status });
      toast(`${a.shop_name} moved to ${status}`);
      await refresh();
    });
    setMoving(null);
  };
  return (
    <tr>
      <td><b>{a.shop_name}</b><div className="muted small">{[a.sells, a.city].filter(Boolean).join(" · ")}</div></td>
      <td><Out href={igLink(a.instagram)}>@{a.instagram}</Out><div className="small">{a.whatsapp ? <Out href={waLink(a.whatsapp)}>WhatsApp {a.whatsapp}</Out> : <span className="muted">No number yet</span>}</div></td>
      <td><select aria-label={`Stage of ${a.shop_name}`} value={moving ?? a.status} disabled={moving !== null} onChange={(e) => move(e.target.value)}>{statuses.map((st) => <option key={st}>{st}</option>)}</select></td>
      <td className="nowrap"><span className={!a.next_on ? "muted" : a.next_on < today ? "late" : ""}>{day(a.next_on, today)}</span></td>
      <td><div className="notes-cell">{a.notes}</div></td>
      <td><Button small onClick={() => open((close) => <LeadForm lead={a} close={close} />)}>Open</Button></td>
    </tr>
  );
}

/** Add a lead, or edit one. */
export function LeadForm({ lead: a, close }: { lead?: Lead; close: () => void }) {
  const { data: { statuses }, open, run, refresh, toast, confirm } = usePanel();
  const { busy, onSubmit } = useSubmit((v) =>
    run(async () => {
      await api(`/admin/applications${a ? `/${a.id}` : ""}`, "POST", v);
      close();
      toast(a ? "Saved" : "Lead added");
      await refresh();
    }),
  );
  const invite = () =>
    run(async () => {
      const { invite: inv } = await api<{ invite: Invite }>("/admin/invites", "POST", { application_id: a?.id, plan: "founding" });
      close();
      open((done) => <InviteLink invite={inv} close={done} />);
      await refresh();
    });
  const remove = async () => {
    if (!a || !(await confirm(`Delete ${a.shop_name}?`, "The lead and its notes are removed for good.", "Delete"))) return;
    await run(async () => {
      await api(`/admin/applications/${a.id}`, "DELETE");
      close();
      toast("Lead deleted");
      await refresh();
    });
  };
  return (
    <form onSubmit={onSubmit}>
      <h2>{a ? a.shop_name : "Add lead"}</h2>
      {a && (
        <>
          <p className="muted small">{a.source === "website" ? "Applied on the website" : "Added by you"} {when(a.created_at)}{a.dms_per_day && ` · ${a.dms_per_day} DMs a day`}</p>
          <div className="row"><LinkButton small href={igDmLink(a.instagram)}>Instagram DM</LinkButton>{a.whatsapp && <LinkButton small href={waLink(a.whatsapp)}>WhatsApp</LinkButton>}<Button small onClick={invite}>Make invite link</Button></div>
        </>
      )}
      <div className="form-grid">
        <Field label="Shop name"><input name="shop_name" required maxLength={80} defaultValue={a?.shop_name} /></Field>
        <Field label="Instagram"><input name="instagram" required placeholder="@yourshop" defaultValue={a?.instagram} /></Field>
        <Field label="WhatsApp"><input name="whatsapp" inputMode="tel" placeholder="10 digits" defaultValue={a?.whatsapp} /></Field>
        <Field label="City"><input name="city" defaultValue={a?.city} /></Field>
        <Field label="Sells"><input name="sells" defaultValue={a?.sells} /></Field>
        <Field label="Stage"><select name="status" defaultValue={a?.status ?? "new"}>{statuses.map((st) => <option key={st}>{st}</option>)}</select></Field>
        <Field label="Follow up on"><input type="date" name="next_on" defaultValue={a?.next_on ?? ""} /></Field>
        <Field label="Notes" full><textarea name="notes" rows={5} placeholder="What they said, what to do next" defaultValue={a?.notes} /></Field>
      </div>
      <div className="dlg-foot">{a && <Button kind="danger" onClick={remove}>Delete</Button>}<span className="grow" /><Button onClick={close}>Cancel</Button><Button type="submit" kind="primary" busy={busy}>Save</Button></div>
    </form>
  );
}

function ImportLeads({ close }: { close: () => void }) {
  const { data: { statuses }, open, run, refresh, toast } = usePanel();
  const [found, setFound] = useState<{ leads: ReturnType<typeof readLeads>; message: string }>({ leads: [], message: "" });
  const read = (text: string) => {
    try {
      const leads = readLeads(text, statuses);
      setFound({ leads, message: leads.length ? `${plural(leads.length, "lead")} found.` : "No rows under the headings." });
    } catch (err) {
      setFound({ leads: [], message: text.trim() ? (err as Error).message : "" });
    }
  };
  const go = () =>
    run(async () => {
      const r = await api<{ added: number; already: number; problems: string[] }>("/admin/applications/import", "POST", { leads: found.leads });
      close();
      toast(`${plural(r.added, "lead")} added${r.already ? `, ${r.already} already there` : ""}`);
      if (r.problems.length)
        open((done) => (
          <>
            <h2>{plural(r.problems.length, "row")} skipped</h2>
            <ul className="problems">{r.problems.map((x, i) => <li key={i}>{x}</li>)}</ul>
            <div className="dlg-foot"><Button kind="primary" onClick={done}>OK</Button></div>
          </>
        ));
      await refresh();
    });
  return (
    <>
      <h2>Import leads</h2>
      <p className="muted small">Needs the columns <b>Shop name</b> and <b>Instagram</b>. City, Sells, WhatsApp, Status, Notes and Next step are picked up too. Shops already in your leads are left as they are.</p>
      <Field label="Choose a .csv file"><input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={async (e) => { const f = e.target.files?.[0]; if (f) read(await f.text()); }} /></Field>
      <textarea className="paste" rows={4} aria-label="Paste the cells" placeholder="…or paste the cells here, with the heading row" onChange={(e) => read(e.target.value)} />
      <p className="small" role="status">{found.message}</p>
      <div className="dlg-foot"><Button onClick={close}>Cancel</Button><Button kind="primary" disabled={!found.leads.length} onClick={go}>Import</Button></div>
    </>
  );
}
