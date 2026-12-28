// Settings → Admin: only for Shopkeep's own team (ADMIN_EMAILS on the server).
import { useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Selector } from "@astryxdesign/core/Selector";
import { pixel } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { api, type Invite, type Plan } from "../lib/api";
import { useLoad, useUi } from "../lib/app";
import { num, shortDate, when } from "../lib/format";
import { ActionButton, atLeast, Block, CopyField, Loaded, Records, Status, TwoLines } from "../lib/parts";

type Usage = {
  ai: { provider: string; model: string; via: string | null } | null;
  today: { requests: number; shops: number; demo: number; startup: number; limit_hits: number };
  days: { day: string; requests: number; limit_hits: number }[];
};
type AdminShop = { id: string; name: string; instagram: string | null; email: string | null; bot_enabled: boolean; used: number; limit: number | null; plan: string | null };
type Application = { id: string; shop_name: string; city: string; instagram: string; whatsapp: string; sells: string; dms_per_day: string; created_at: string; status: string };

const NO_PLAN = "none"; // Selector needs a value for "no plan"

export function Admin() {
  const [newInvite, setNewInvite] = useState<Invite | null>(null);
  const invites = useLoad(() => api<{ invites: Invite[]; plans: Plan[] }>("/admin/invites"));
  const showInvite = (invite: Invite) => {
    setNewInvite(invite);
    document.getElementById("invites")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <>
      <AiUsage />
      <VStack id="invites"><Invites invites={invites} shown={newInvite} onShow={showInvite} /></VStack>
      <Applications onInvite={(i) => (showInvite(i), invites.reload())} />
      <Shops />
      <ResetLink />
    </>
  );
}

function AiUsage() {
  const usage = useLoad(() => api<Usage>("/admin/ai-usage"));
  return (
    <Block title="AI usage" sub="Every request to the AI today: your shops' assistants, the demo on the website, and checks when the server starts. Counted in India time.">
      <Loaded from={usage} rows={3}>
        {({ ai, today: t, days }) => {
          const max = Math.max(1, ...days.map((d) => d.requests));
          return (
            <VStack gap={4}>
              <HStack gap={4} vAlign="center" wrap="wrap">
                <Text type="display-3">{num(t.requests)}</Text>
                <Text color="secondary">requests today: {num(t.shops)} for shops, {num(t.demo)} website demo{t.startup ? `, ${num(t.startup)} server start checks` : ""}</Text>
                <Status variant={t.limit_hits ? "error" : "success"} label={t.limit_hits ? `Hit the limit ${num(t.limit_hits)}×` : "No limit hits"} />
              </HStack>
              {t.limit_hits > 0 && (
                <Banner
                  status="warning"
                  title={`The free daily limit ran out ${num(t.limit_hits)} time${t.limit_hits > 1 ? "s" : ""} today`}
                  description="Shopkeep switched to another model where it could; otherwise customers got your holding message and the chat was flagged. Time to turn on billing in Google AI Studio."
                />
              )}
              <VStack gap={2} maxWidth="30rem">
                {days.map((d) => (
                  <ProgressBar
                    key={d.day}
                    label={new Date(d.day + "T12:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                    value={d.requests}
                    max={max}
                    hasValueLabel
                    formatValueLabel={(v) => num(v) + (d.limit_hits ? ` · ${num(d.limit_hits)} limit hits` : "")}
                    variant={d.limit_hits ? "error" : "accent"}
                  />
                ))}
              </VStack>
              <Text type="supporting" color="secondary">
                {ai && `Using ${ai.provider === "gemini" ? "Gemini" : "Claude"}${ai.via ? ` via ${ai.via}` : ""} · ${ai.model}. `}
                {ai?.via ? `Shops' replies are paid from the ${ai.via} wallet; the website demo uses your Google key. ` : "Your daily limit is in Google AI Studio → Usage. "}
                A customer reply usually takes 1 request; taking an order takes 2–3.
              </Text>
            </VStack>
          );
        }}
      </Loaded>
    </Block>
  );
}

const inviteMessage = (i: Invite) =>
  `Hi! Here's your Shopkeep invite${i.shop_name ? ` for ${i.shop_name}` : ""}:\n${i.url}\n\nIt works once and is valid for 14 days. After you sign up, the setup walks you through connecting Instagram, adding products and payments. Message me here if you get stuck.\n\nCoGe, Shopkeep`;

function Invites({ invites, shown, onShow }: { invites: ReturnType<typeof useLoad<{ invites: Invite[]; plans: Plan[] }>>; shown: Invite | null; onShow: (i: Invite) => void }) {
  const { notify, confirm } = useUi();
  const [shopName, setShopName] = useState("");
  const [plan, setPlan] = useState("founding");
  const plans = [...(invites.data?.plans ?? []).map((p) => ({ value: p.id, label: p.label })), { value: NO_PLAN, label: "No plan (trial)" }];
  const create = async () => {
    const { invite } = await api<{ invite: Invite }>("/admin/invites", { method: "POST", body: { shop_name: shopName, plan: plan === NO_PLAN ? "" : plan } });
    setShopName("");
    onShow(invite);
    await invites.reload();
  };
  const revoke = async (i: Invite) => {
    if (!(await confirm({ title: "Cancel this invite link?", text: "Nobody will be able to sign up with it.", action: "Cancel link", isDanger: true }))) return;
    await api(`/admin/invites/${i.id}`, { method: "DELETE" });
    notify("Invite cancelled");
    await invites.reload();
  };
  return (
    <Block title="Invite links" sub="Each link creates one shop account, then stops working. Unused links expire after 14 days. The shop starts on the plan you pick.">
      <HStack gap={2} vAlign="end" wrap="wrap">
        <TextInput label="Shop name" isOptional description="Fills in their form" value={shopName} onChange={setShopName} width="18rem" />
        <Selector label="Plan" options={plans} value={plan} onChange={(v) => v && setPlan(v)} width="12rem" />
        <ActionButton label="Make invite link" variant="primary" isDisabled={!invites.data} action={create} />
      </HStack>
      {shown?.url && (
        <Card>
          <VStack gap={3}>
            <Text weight="semibold">Invite link{shown.shop_name && ` for ${shown.shop_name}`} · {shown.plan || "no plan"}</Text>
            <CopyField label="Link" value={shown.url} done="Link copied" />
            <HStack gap={2} wrap="wrap">
              <Button
                label={`Send on WhatsApp${shown.application?.whatsapp ? ` to ${shown.application.whatsapp}` : ""}`}
                variant="primary"
                size="sm"
                target="_blank"
                rel="noopener"
                href={`https://wa.me/${shown.application?.whatsapp ? "91" + shown.application.whatsapp : ""}?text=${encodeURIComponent(inviteMessage(shown))}`}
              />
              <ActionButton label="Copy message" size="sm" action={async () => (await navigator.clipboard.writeText(inviteMessage(shown)), notify("Message copied"))} />
            </HStack>
          </VStack>
        </Card>
      )}
      <Loaded from={invites} rows={3}>
        {({ invites: list }) => (
          <Records
            data={list}
            empty={<EmptyState isCompact title="No invite links yet" />}
            columns={[
              { key: "shop_name", header: "Shop", width: atLeast(140), renderCell: (i) => <TwoLines top={i.shop_name || "–"} sub={i.application && `@${i.application.instagram}`} /> },
              { key: "plan", header: "Plan", width: atLeast(90), renderCell: (i) => i.plan || "trial" },
              { key: "created_at", header: "Made", width: atLeast(130), renderCell: (i) => when(i.created_at) },
              {
                key: "status", header: "Status", width: atLeast(160),
                renderCell: (i) =>
                  i.status === "used" ? <Status variant="success" label="Used" sub={`${i.used_by_email || ""} · ${when(i.used_at!)}`} />
                    : i.status === "expired" ? <Status variant="neutral" label="Expired" />
                    : <Status variant="accent" label="Open" sub={`until ${shortDate(i.expires_at)}`} />,
              },
              {
                key: "id", header: "", width: pixel(170), align: "end",
                renderCell: (i) => i.status === "open" && (
                  <HStack gap={1} hAlign="end">
                    <Button label="Link" size="sm" onClick={() => onShow(i)} />
                    <ActionButton label="Cancel" size="sm" variant="destructive" action={() => revoke(i)} />
                  </HStack>
                ),
              },
            ]}
          />
        )}
      </Loaded>
    </Block>
  );
}

function Applications({ onInvite }: { onInvite: (i: Invite) => void }) {
  const { run, notify } = useUi();
  const apps = useLoad(() => api<{ applications: Application[]; statuses: string[] }>("/admin/applications"));
  const hello = (a: Application) => encodeURIComponent(`Hi, this is CoGe from Shopkeep. Thanks for applying for a founding spot for ${a.shop_name}! When's a good time for a quick 15-minute demo?`);
  return (
    <Block title="Founding-spot applications" sub="From the form on the website. Message them on WhatsApp, keep the status up to date, and send an invite when they say yes.">
      <Loaded from={apps} rows={3}>
        {({ applications, statuses }) => (
          <Records
            data={applications}
            empty={<EmptyState isCompact title="No applications yet" />}
            columns={[
              { key: "shop_name", header: "Shop", width: atLeast(130), renderCell: (a) => <TwoLines top={a.shop_name} sub={a.city} /> },
              {
                key: "contact", header: "Contact", width: atLeast(170),
                renderCell: (a) => (
                  <VStack gap={0.5}>
                    <Link href={`https://instagram.com/${encodeURIComponent(a.instagram)}`} target="_blank" rel="noopener">@{a.instagram}</Link>
                    <Link href={`https://wa.me/91${a.whatsapp}?text=${hello(a)}`} target="_blank" rel="noopener">WhatsApp {a.whatsapp}</Link>
                  </VStack>
                ),
              },
              { key: "sells", header: "Sells", width: atLeast(120), renderCell: (a) => a.sells || "–" },
              { key: "dms_per_day", header: "DMs a day", width: atLeast(90), renderCell: (a) => a.dms_per_day || "–" },
              { key: "created_at", header: "Applied", width: atLeast(120), renderCell: (a) => when(a.created_at) },
              {
                key: "status", header: "Status", width: pixel(150),
                renderCell: (a) => (
                  <Selector
                    label={`Status of ${a.shop_name}`}
                    isLabelHidden
                    size="sm"
                    options={statuses}
                    value={a.status}
                    width="100%"
                    onChange={(status) => run(async () => {
                      await api(`/admin/applications/${a.id}`, { method: "POST", body: { status } });
                      notify(`Marked ${status}`);
                      await apps.reload();
                    })}
                  />
                ),
              },
              {
                key: "id", header: "", width: pixel(90), align: "end",
                renderCell: (a) => (
                  <ActionButton
                    label="Invite"
                    size="sm"
                    action={async () => {
                      onInvite((await api<{ invite: Invite }>("/admin/invites", { method: "POST", body: { application_id: a.id, plan: "founding" } })).invite);
                      await apps.reload();
                    }}
                  />
                ),
              },
            ]}
          />
        )}
      </Loaded>
    </Block>
  );
}

function Shops() {
  const { run, notify } = useUi();
  const shops = useLoad(() => api<{ shops: AdminShop[]; plans: Plan[] }>("/admin/shops"));
  return (
    <Block title="Shops, plans and usage" sub="Set each shop's plan once they pay. Conversations are counted for this month (India time). Shops get an alert at 80% and 100%.">
      <Loaded from={shops} rows={3}>
        {({ shops: list, plans }) => {
          const options = [{ value: NO_PLAN, label: "Trial / none" }, ...plans.map((p) => ({ value: p.id, label: `${p.label} (${num(p.limit)})` }))];
          const setPlan = (s: AdminShop, value: string) => run(async () => {
            const plan = value === NO_PLAN ? null : value;
            await api(`/admin/shops/${s.id}/plan`, { method: "POST", body: { plan } });
            notify(plan ? `Plan set to ${options.find((o) => o.value === plan)?.label}` : "Plan cleared");
            await shops.reload();
          });
          return (
            <Records
              data={list}
              empty={<EmptyState isCompact title="No shops yet" />}
              columns={[
                { key: "name", header: "Shop", width: atLeast(140), renderCell: (s) => <TwoLines top={s.name} sub={s.instagram && `@${s.instagram}`} /> },
                { key: "email", header: "Owner", width: atLeast(180), renderCell: (s) => s.email || "–" },
                { key: "bot_enabled", header: "Assistant", width: atLeast(90), renderCell: (s) => <Status variant={s.bot_enabled ? "success" : "neutral"} label={s.bot_enabled ? "On" : "Off"} /> },
                {
                  key: "used", header: "Conversations", width: atLeast(140),
                  renderCell: (s) => {
                    if (!s.limit) return num(s.used);
                    const pct = Math.round((s.used / s.limit) * 100);
                    return <HStack gap={2} vAlign="center"><Text>{num(s.used)} / {num(s.limit)}</Text>{pct >= 80 && <Badge variant={pct >= 100 ? "error" : "warning"} label={`${pct}%`} />}</HStack>;
                  },
                },
                { key: "plan", header: "Plan", width: pixel(200), renderCell: (s) => <Selector label={`Plan of ${s.name}`} isLabelHidden size="sm" options={options} value={s.plan ?? NO_PLAN} onChange={(v) => v && setPlan(s, v)} width="100%" /> },
              ]}
            />
          );
        }}
      </Loaded>
    </Block>
  );
}

function ResetLink() {
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<{ url: string; email: string } | null>(null);
  return (
    <Block title="Password reset link" sub="For a shop owner who forgot their password. Make a link, check it's really them, and send it on WhatsApp. It works once, for 24 hours.">
      <HStack gap={2} vAlign="end" wrap="wrap">
        <TextInput label="Owner's account email" type="email" value={email} onChange={setEmail} width="20rem" />
        <ActionButton label="Make link" variant="primary" isDisabled={!email.trim()} action={async () => setLink(await api("/admin/reset-link", { method: "POST", body: { email } }))} />
      </HStack>
      {link && <CopyField label={`Link for ${link.email}`} value={link.url} done={`Link for ${link.email} copied`} />}
    </Block>
  );
}
