import { useEffect, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { FileInput } from "@astryxdesign/core/FileInput";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { Selector } from "@astryxdesign/core/Selector";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { pixel } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { Plus, Search } from "lucide-react";
import { del, post } from "../lib/api";
import { capital, day, igDmLink, igLink, plural, waLink, when } from "../lib/format";
import { readLeads } from "../lib/leads-sheet";
import { ActionButton, atLeast, ListPanel, Page, RecordName, Records } from "../lib/shared";
import type { Invite, Lead } from "../lib/types";
import { InviteLink } from "./Tools";
import { Fields, Out, OutButton, useFields, usePanel, Window } from "./ui";

export function Leads() {
  const { data: { leads, statuses, today }, open } = usePanel();
  const [stage, setStage] = useState("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const list = leads.filter((a) => (stage === "all" || a.status === stage) && (!q || [a.shop_name, a.instagram, a.city, a.sells, a.notes, a.whatsapp].join(" ").toLowerCase().includes(q)));
  return (
    <Page
      title="Leads"
      sub="Shops you're talking to, from your list and the website form."
      actions={
        <>
          <Button label="Import a sheet" onClick={() => open((close) => <ImportLeads close={close} />)} />
          <Button label="Add lead" variant="primary" icon={<Icon icon={Plus} size="sm" />} onClick={() => open((close) => <LeadForm close={close} />)} />
        </>
      }
    >
      <ListPanel
        toolbar={leads.length > 0 && (
          <VStack gap={3}>
            <TextInput label="Search leads" isLabelHidden placeholder="Search name, handle, city…" startIcon={Search} hasClear value={query} onChange={setQuery} width="min(100%, 20rem)" />
            <TabList value={stage} onChange={setStage} aria-label="Stage">
              {["all", ...statuses].map((st) => <Tab key={st} value={st} label={capital(st)} endContent={<Badge label={st === "all" ? leads.length : leads.filter((a) => a.status === st).length} />} />)}
            </TabList>
          </VStack>
        )}
      >
        <Records
          data={list}
          empty={leads.length ? <EmptyState title="No leads match" /> : <EmptyState title="No leads yet" description="Import your lead sheet or add one." />}
          columns={[
            { key: "shop_name", header: "Shop", width: atLeast(150), renderCell: (a) => <RecordName name={a.shop_name} label={`Open ${a.shop_name}`} sub={[a.sells, a.city].filter(Boolean).join(" · ")} onClick={() => open((close) => <LeadForm lead={a} close={close} />)} /> },
            {
              key: "contact", header: "Contact", width: atLeast(170),
              renderCell: (a) => (
                <VStack gap={0.5}>
                  <Out href={igLink(a.instagram)}>@{a.instagram}</Out>
                  {a.whatsapp ? <Out href={waLink(a.whatsapp)}>WhatsApp {a.whatsapp}</Out> : <Text type="supporting" color="secondary">No number yet</Text>}
                </VStack>
              ),
            },
            { key: "status", header: "Stage", width: pixel(150), renderCell: (a) => <Stage lead={a} /> },
            {
              key: "next_on", header: "Follow up", width: atLeast(110),
              renderCell: (a) => a.next_on && a.next_on < today ? <Badge variant="error" label={`${day(a.next_on, today)}, late`} /> : <Text color={a.next_on ? "primary" : "secondary"}>{day(a.next_on, today)}</Text>,
            },
            { key: "notes", header: "Notes", width: atLeast(200), renderCell: (a) => a.notes ? <Text type="supporting" color="secondary" maxLines={3} style={{ whiteSpace: "pre-line" }}>{a.notes}</Text> : <Text color="secondary">–</Text> },
          ]}
        />
      </ListPanel>
    </Page>
  );
}

function Stage({ lead: a }: { lead: Lead }) {
  const { data: { statuses }, run, refresh, notify } = usePanel();
  const [moving, setMoving] = useState<string | null>(null); // shown until the server confirms
  const move = async (status: string) => {
    setMoving(status);
    await run(async () => {
      await post(`/admin/applications/${a.id}`, { status });
      notify(`${a.shop_name} moved to ${status}`);
      await refresh();
    });
    setMoving(null);
  };
  return <Selector label={`Stage of ${a.shop_name}`} isLabelHidden size="sm" width="100%" options={statuses.map((s) => ({ value: s, label: capital(s) }))} value={moving ?? a.status} isDisabled={moving !== null} onChange={move} />;
}

/** Add a lead, or edit one. */
export function LeadForm({ lead: a, close }: { lead?: Lead; close: () => void }) {
  const { data: { statuses }, open, run, refresh, notify, confirm } = usePanel();
  const f = useFields({
    shop_name: a?.shop_name ?? "", instagram: a?.instagram ?? "", whatsapp: a?.whatsapp ?? "", city: a?.city ?? "",
    sells: a?.sells ?? "", status: a?.status ?? "new", next_on: a?.next_on ?? "", notes: a?.notes ?? "",
  });
  const save = () =>
    run(async () => {
      await post(`/admin/applications${a ? `/${a.id}` : ""}`, f.v);
      close();
      notify(a ? "Saved" : "Lead added");
      await refresh();
    });
  const invite = async () => {
    const { invite: inv } = await post<{ invite: Invite }>("/admin/invites", { application_id: a?.id, plan: "founding" });
    close();
    open((done) => <InviteLink invite={inv} close={done} />);
    await refresh();
  };
  const remove = async () => {
    if (!a || !(await confirm({ title: `Delete ${a.shop_name}?`, text: "The lead and its notes are removed for good.", action: "Delete", isDanger: true }))) return;
    await del(`/admin/applications/${a.id}`);
    close();
    notify("Lead deleted");
    await refresh();
  };
  return (
    <Window
      title={a ? a.shop_name : "Add lead"}
      sub={a && [`${a.source === "website" ? "Applied on the website" : "Added by you"} ${when(a.created_at)}`, a.dms_per_day && `${a.dms_per_day} DMs a day`].filter(Boolean).join(" · ")}
      close={close}
      onSubmit={save}
      canSubmit={!!f.v.shop_name.trim() && !!f.v.instagram.trim()}
      start={a && <ActionButton label="Delete" variant="destructive" action={remove} />}
    >
      {a && (
        <HStack gap={2} wrap="wrap">
          <OutButton label="Instagram DM" href={igDmLink(a.instagram)} />
          {a.whatsapp && <OutButton label="WhatsApp" href={waLink(a.whatsapp)} />}
          <ActionButton label="Make invite link" size="sm" action={invite} />
        </HStack>
      )}
      <Fields>
        {f.text("shop_name", { label: "Shop name", isRequired: true })}
        {f.text("instagram", { label: "Instagram", isRequired: true, placeholder: "@yourshop" })}
        {f.text("whatsapp", { label: "WhatsApp", placeholder: "10 digits", inputMode: "tel" })}
        {f.text("city", { label: "City" })}
        {f.text("sells", { label: "Sells" })}
        {f.pick("status", { label: "Stage", options: statuses.map((s) => ({ value: s, label: capital(s) })) })}
        {f.date("next_on", { label: "Follow up on" })}
      </Fields>
      {f.area("notes", { label: "Notes", rows: 5, placeholder: "What they said, what to do next" })}
    </Window>
  );
}

function ImportLeads({ close }: { close: () => void }) {
  const { data: { statuses }, open, run, refresh, notify } = usePanel();
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    let live = true;
    void file?.text().then((t) => live && setText(t));
    return () => void (live = false);
  }, [file]);
  let leads: ReturnType<typeof readLeads> = [];
  let problem = "";
  if (text.trim())
    try {
      leads = readLeads(text, statuses);
      if (!leads.length) problem = "No rows under the headings.";
    } catch (err) {
      problem = (err as Error).message;
    }
  const go = () =>
    run(async () => {
      const r = await post<{ added: number; already: number; problems: string[] }>("/admin/applications/import", { leads });
      close();
      notify(`${plural(r.added, "lead")} added${r.already ? `, ${r.already} already there` : ""}`);
      if (r.problems.length)
        open((done) => (
          <Window title={`${plural(r.problems.length, "row")} skipped`} close={done}>
            <List listStyle="disc">{r.problems.map((x, i) => <ListItem key={i} label={<Text>{x}</Text>} />)}</List>
          </Window>
        ));
      await refresh();
    });
  return (
    <Window title="Import leads" close={close} onSubmit={go} submit="Import" canSubmit={leads.length > 0}>
      <Text>Needs the columns <Text weight="semibold">Shop name</Text> and <Text weight="semibold">Instagram</Text>. City, Sells, WhatsApp, Status, Notes and Next step are picked up too. Shops already in your leads are left as they are.</Text>
      <FileInput label="Choose a .csv file" accept=".csv,.tsv,.txt,text/csv" value={file} onChange={(x) => setFile(Array.isArray(x) ? (x[0] ?? null) : x)} width="100%" />
      <TextArea label="Or paste the cells here" description="With the heading row." rows={5} value={text} onChange={setText} width="100%" />
      {leads.length > 0 && <Banner status="success" title={`${plural(leads.length, "lead")} found`} />}
      {problem && <Banner status="warning" title={problem} />}
    </Window>
  );
}
