import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { pixel } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { del, post } from "../lib/api";
import { inviteMessage, num, waLink, when } from "../lib/format";
import { ActionButton, api, AppearancePicker, atLeast, Block, Page, Records, Status, TwoLines } from "../lib/shared";
import type { AiUsage, Invite } from "../lib/types";
import { CopyField, OutButton, useFields, usePanel, Window } from "./ui";

const NOT_BILLED = { value: "", label: "Not billed (your own test shops)" };

/** Loads something this screen alone needs. */
function useLoad<T>(path: string) {
  const [value, setValue] = useState<T | null>(null);
  const { run } = usePanel();
  const load = useCallback(() => run(async () => setValue(await api<T>(path))), [path, run]);
  useEffect(() => void load(), [load]);
  return [value, load] as const;
}

export function Tools() {
  return (
    <Page title="Tools" sub="Invite links, password resets and AI use.">
      <VStack gap={4}>
        <Invites />
        <Usage />
        <ResetLink />
        <Block title="Appearance" sub="Auto follows your computer or phone. Only changes this device."><HStack><AppearancePicker /></HStack></Block>
      </VStack>
    </Page>
  );
}

/** Runs `work` when the form is sent; `busy` until it's done. */
function useSubmit(work: () => Promise<unknown>) {
  const { run } = usePanel();
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await run(work);
    setBusy(false);
  };
  return { busy, onSubmit };
}

function Invites() {
  const { data: { plans }, open, confirm, notify } = usePanel();
  const [invites, reload] = useLoad<{ invites: Invite[] }>("/admin/invites");
  const f = useFields({ shop_name: "", plan: plans[0]?.id ?? "" });
  const { busy, onSubmit } = useSubmit(async () => {
    const r = await post<{ invite: Invite }>("/admin/invites", f.v);
    f.set({ shop_name: "" });
    open((close) => <InviteLink invite={r.invite} close={close} />);
    await reload();
  });
  const revoke = async (i: Invite) => {
    if (!(await confirm({ title: "Cancel this invite link?", text: "Nobody will be able to sign up with it.", action: "Cancel link", isDanger: true }))) return;
    await del(`/admin/invites/${i.id}`);
    notify("Invite cancelled");
    await reload();
  };
  return (
    <Block title="Invite links" sub="Each link creates one shop account. With a plan, a 14-day free trial starts when they sign up.">
      <form onSubmit={onSubmit}>
        <HStack gap={3} vAlign="end" wrap="wrap">
          <VStack width="min(100%, 18rem)">{f.text("shop_name", { label: "Shop name", placeholder: "Optional" })}</VStack>
          <VStack width="min(100%, 18rem)">{f.pick("plan", { label: "Plan", options: [...plans.map((p) => ({ value: p.id, label: p.label })), NOT_BILLED] })}</VStack>
          <Button label="Make invite link" type="submit" variant="primary" isLoading={busy} />
        </HStack>
      </form>
      {!invites ? <Skeleton height="1.75rem" /> : (
        <Records
          data={invites.invites}
          empty={<EmptyState isCompact title="No invite links yet" />}
          columns={[
            { key: "shop_name", header: "Shop", width: atLeast(140), renderCell: (i) => <TwoLines top={<Text weight="bold">{i.shop_name || "–"}</Text>} sub={i.application && `@${i.application.instagram}`} /> },
            { key: "plan", header: "Plan", width: atLeast(90), renderCell: (i) => i.plan ?? "not billed" },
            { key: "created_at", header: "Made", width: atLeast(130), renderCell: (i) => when(i.created_at) },
            {
              key: "status", header: "Status", width: atLeast(170),
              renderCell: (i) => i.status === "used" ? <Status variant="success" label="Used" sub={[i.used_by_email, i.used_at && when(i.used_at)].filter(Boolean).join(" · ")} />
                : i.status === "expired" ? <Status variant="neutral" label="Expired" />
                : <Status variant="accent" label="Open" sub={`until ${new Date(i.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`} />,
            },
            {
              key: "id", header: "", width: pixel(170), align: "end",
              renderCell: (i) => i.status === "open" && (
                <HStack gap={1} hAlign="end">
                  <Button label="Link" size="sm" onClick={() => open((close) => <InviteLink invite={i} close={close} />)} />
                  <ActionButton label="Cancel" size="sm" variant="destructive" action={() => revoke(i)} />
                </HStack>
              ),
            },
          ]}
        />
      )}
    </Block>
  );
}

function ResetLink() {
  const { open } = usePanel();
  const f = useFields({ email: "" });
  const { busy, onSubmit } = useSubmit(async () => {
    const { url, email } = await post<{ url: string; email: string }>("/admin/reset-link", f.v);
    open((close) => <ShareLink title="Password reset link" text={`For ${email}. Works once, for 24 hours.`} url={url} close={close} />);
  });
  return (
    <Block title="Password reset link" sub="For an owner who forgot their password. Check it's really them, then send it. It works once, for 24 hours.">
      <form onSubmit={onSubmit}>
        <HStack gap={3} vAlign="end" wrap="wrap">
          <VStack width="min(100%, 22rem)">{f.text("email", { label: "Owner's account email", type: "email" })}</VStack>
          <Button label="Make link" type="submit" variant="primary" isLoading={busy} isDisabled={!f.v.email.trim()} />
        </HStack>
      </form>
    </Block>
  );
}

function Usage() {
  const [u] = useLoad<AiUsage>("/admin/ai-usage");
  const title = "AI usage";
  const sub = "Requests today: shops' assistants, the website demo, and checks when the server starts.";
  if (!u) return <Block title={title} sub={sub}><Skeleton height="1.75rem" /></Block>;
  const { today: t, days, ai } = u;
  const max = Math.max(1, ...days.map((d) => d.requests));
  return (
    <Block title={title} sub={sub} end={<Status variant={t.limit_hits ? "warning" : "success"} label={t.limit_hits ? `Hit the limit ${num(t.limit_hits)}×` : "No limit hits"} />}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Text type="display-3" hasTabularNumbers>{num(t.requests)}</Text>
        <Text color="secondary">AI requests today: {num(t.shops)} for shops, {num(t.demo)} website demo{t.startup > 0 && `, ${num(t.startup)} server start checks`}</Text>
      </HStack>
      {t.limit_hits > 0 && <Banner status="warning" title={`The AI's limit ran out ${num(t.limit_hits)} time${t.limit_hits > 1 ? "s" : ""} today`} description="Shopkeep switched to another model where it could; otherwise customers got the holding message and the chat was flagged." />}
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
        {ai && `Using ${ai.model}${ai.via ? ` via ${ai.via}` : ""}. `}
        {ai?.via ? `Shops' replies are paid from the ${ai.via} wallet; the website demo uses your Google key. ` : ai?.provider === "gemini" ? "Your daily limit is in Google AI Studio → Usage. " : ""}
        A customer reply usually takes 1 request; taking an order takes 2–3.
      </Text>
    </Block>
  );
}

export const ShareLink = ({ title, text, url, close }: { title: string; text: string; url: string; close: () => void }) => (
  <Window title={title} close={close}>
    <Text color="secondary">{text}</Text>
    <CopyField label="Link" value={url} done="Link copied" />
  </Window>
);

export function InviteLink({ invite: i, close }: { invite: Invite; close: () => void }) {
  const { notify } = usePanel();
  return (
    <Window
      title={`Invite link${i.shop_name ? ` for ${i.shop_name}` : ""}`}
      close={close}
      end={
        <>
          <ActionButton label="Copy message" action={async () => (await navigator.clipboard.writeText(inviteMessage(i)), notify("Message copied"))} />
          <Button label="Send on WhatsApp" variant="primary" href={waLink(i.application?.whatsapp ?? "", inviteMessage(i))} target="_blank" rel="noopener" />
        </>
      }
    >
      <Text color="secondary">Creates one account, then stops working. Valid for 14 days.{i.plan && " Their free trial starts when they sign up."}</Text>
      <CopyField label="Link" value={i.url ?? ""} done="Link copied" />
    </Window>
  );
}
