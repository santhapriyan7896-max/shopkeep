// The settings window. It opens over whatever screen you're on, at #settings/<page>.
import { Children, createContext, useContext, useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Dialog } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { Heading } from "@astryxdesign/core/Heading";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Layout, LayoutContent, LayoutFooter, LayoutHeader } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { SideNav, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { StackItem } from "@astryxdesign/core/Stack";
import { Switch } from "@astryxdesign/core/Switch";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import {
  AtSign, Banknote, Bot, Clock, Download, Gift, Hash, Hourglass, Image as ImageIcon, IndianRupee, KeyRound, LogOut, MapPin, MessageCircleQuestion, MessageSquareText,
  Moon, PackageOpen, Phone, Search, Smartphone, Store, Tag, Timer, Truck, Undo2, UsersRound, Zap, type LucideIcon,
} from "lucide-react";
import { api, type Settings as ShopSettings } from "../lib/api";
import { useSession, useUi } from "../lib/app";
import { AppearancePicker } from "../lib/appearance";
import { useInstall } from "../lib/install";
import { connectInstagram, useInstagramResult } from "../lib/instagram";
import { LogoPicker } from "../lib/logo";
import { ActionButton, TwoLines } from "../lib/parts";
import { RAZORPAY_TITLE, RazorpayButtons, RazorpaySummary } from "../lib/payments";
import { replaceHash, useAddress } from "../lib/route";
import { searchSettings, settingsGroups, settingsHref } from "../lib/settings";
import { Admin } from "./Admin";

const PAGES: Record<string, ComponentType> = {
  general: Assistant, knowledge: Knowledge, instagram: InstagramPage, shop: Profile, delivery: Delivery, payments: Payments, account: Account, appearance: AppearancePage, admin: Admin,
};
const NARROW = "(max-width: 767.98px)"; // one column: tabs instead of the side list

const FormContext = createContext<ReturnType<typeof useShopForm> | null>(null);
const useForm = () => useContext(FormContext)!;
const InstagramError = createContext<string | null>(null);

export function Settings({ onClose }: { onClose: () => void }) {
  const { me } = useSession();
  const { confirm } = useUi();
  const address = useAddress();
  const isNarrow = useMediaQuery(NARROW);
  const [query, setQuery] = useState("");
  // One form for all pages, so going from page to page keeps what you typed.
  const form = useShopForm();
  const isBackFromInstagram = address.query.has("ig");
  const igError = useInstagramResult("#settings/instagram");

  const groups = settingsGroups(me.user.is_admin);
  const pages = groups.flatMap((g) => g.pages);
  const page = pages.find((p) => p.id === (isBackFromInstagram ? "instagram" : address.param)) ?? pages[0];
  const open = (id: string) => {
    setQuery("");
    replaceHash(settingsHref(id));
  };
  const close = async () => {
    if (form.isDirty && !(await confirm({ title: "Close without saving?", text: "Your changes will be lost.", action: "Discard changes", isDanger: true }))) return;
    onClose();
  };

  const results = query.trim() ? searchSettings(pages, query) : null;
  const search = (
    <TextInput
      label="Search settings" isLabelHidden placeholder="Search settings" startIcon={Search} hasClear width="100%"
      value={query} onChange={setQuery} onKeyDown={(e) => e.key === "Enter" && results?.[0] && open(results[0].page.id)}
    />
  );
  const found = results && (results.length ? (
    <List aria-label="Search results">
      {results.map(({ title, page: p }) => (
        <ListItem key={p.id + title} label={title} description={title === p.label ? undefined : p.label} startContent={<Icon icon={p.icon} size="sm" color="secondary" />} onClick={() => open(p.id)} />
      ))}
    </List>
  ) : <VStack padding={2}><Text color="secondary">No settings found</Text></VStack>);

  const View = PAGES[page.id];
  const body = (
    <VStack gap={5}>
      {!isNarrow && <Text color="secondary">{page.sub}</Text>}
      <View key={page.id} />
    </VStack>
  );
  const saveBar = form.isDirty && (
    <LayoutFooter hasDivider padding={4}>
      <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
        <Text color="secondary">Unsaved changes</Text>
        <HStack gap={2}>
          <Button label="Discard" onClick={form.discard} />
          <ActionButton label="Save changes" variant="primary" action={form.save} />
        </HStack>
      </HStack>
    </LayoutFooter>
  );
  const closeButton = <IconButton label="Close settings" variant="ghost" icon={<Icon icon="close" />} onClick={close} />;

  return (
    <Dialog isOpen onOpenChange={(isOpen) => !isOpen && void close()} purpose="form" variant={isNarrow ? "fullscreen" : "standard"} width="72rem" maxHeight="calc(100dvh - 2rem)" padding={0} aria-label="Settings">
      <FormContext value={form}>
        <InstagramError value={igError}>
          {isNarrow ? (
            <Layout
              header={
                <LayoutHeader hasDivider padding={4}>
                  <VStack gap={3}>
                    <HStack hAlign="between" vAlign="center"><Heading level={1}>Settings</Heading>{closeButton}</HStack>
                    {search}
                    {!found && (
                      <TabList value={page.id} onChange={open} aria-label="Settings pages">
                        {pages.map((p) => <Tab key={p.id} value={p.id} label={p.label} />)}
                      </TabList>
                    )}
                  </VStack>
                </LayoutHeader>
              }
              content={<LayoutContent padding={4}>{found || body}</LayoutContent>}
              footer={saveBar}
            />
          ) : (
            // One height for every page, so the window doesn't jump when you switch.
            <HStack height="min(52rem, calc(100dvh - 2rem))">
              <SideNav aria-label="Settings pages" style={{ flexShrink: 0 }} header={<VStack paddingInline={2} paddingBlock={1}><Heading level={3}>Settings</Heading></VStack>} topContent={search}>
                {found || groups.map((g) => (
                  <SideNavSection key={g.label} title={g.label}>
                    {g.pages.map((p) => <SideNavItem key={p.id} label={p.label} icon={p.icon} isSelected={p.id === page.id} onClick={() => open(p.id)} />)}
                  </SideNavSection>
                ))}
              </SideNav>
              <StackItem size="fill">
                <Layout
                  header={
                    <LayoutHeader hasDivider padding={2}>
                      <HStack gap={3} hAlign="between" vAlign="center" paddingInlineStart={3}><Heading level={3} accessibilityLevel={2}>{page.label}</Heading>{closeButton}</HStack>
                    </LayoutHeader>
                  }
                  // A new page starts at its top, not where the last one was scrolled to.
                  content={<LayoutContent key={page.id} padding={5}>{body}</LayoutContent>}
                  footer={saveBar}
                />
              </StackItem>
            </HStack>
          )}
        </InstagramError>
      </FormContext>
    </Dialog>
  );
}

// ── rows ──────────────────────────────────────────────────────
function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <VStack gap={1.5}>
      {title && <Text type="supporting" weight="semibold" color="secondary">{title}</Text>}
      <Card padding={0} variant="muted">
        {Children.toArray(children).map((row, i) => (
          <VStack key={i}>
            {i > 0 && <Divider variant="subtle" />}
            {row}
          </VStack>
        ))}
      </Card>
    </VStack>
  );
}

// One setting: what it is on the left, its control on the right (`end` for a switch or button),
// or underneath when it needs the room, and always underneath on phones.
function Row({ icon, title, sub, field, end, children }: { icon: LucideIcon; title: string; sub?: ReactNode; field?: ReactNode; end?: ReactNode; children?: ReactNode }) {
  const isNarrow = useMediaQuery(NARROW);
  return (
    <VStack gap={3} padding={4}>
      <HStack gap={4} vAlign="center">
        <StackItem size="fill">
          <HStack gap={3} vAlign="start">
            <VStack paddingBlock={0.5}><Icon icon={icon} size="sm" color="secondary" /></VStack>
            <StackItem size="fill">
              <VStack gap={0.5}>
                <Text weight="medium">{title}</Text>
                {sub && <Text type="supporting" color="secondary">{sub}</Text>}
              </VStack>
            </StackItem>
          </HStack>
        </StackItem>
        {field && !isNarrow && <VStack width="16rem" style={{ flexShrink: 0 }}>{field}</VStack>}
        {end}
      </HStack>
      {field && isNarrow && field}
      {children}
    </VStack>
  );
}

// ── forms ─────────────────────────────────────────────────────
type Values = Omit<ShopSettings, "payments"> & { name: string; order_prefix: string; upi: boolean; cod: boolean };
type TextKey = { [K in keyof Values]: Values[K] extends string ? K : never }[keyof Values];
type NumberKey = { [K in keyof Values]: Values[K] extends number ? K : never }[keyof Values];
type FieldProps = { label: string; placeholder?: string };

// Only what was changed is kept here, so live updates don't overwrite what's being typed.
function useShopForm() {
  const { me, refreshMe } = useSession();
  const { notify } = useUi();
  const { name, order_prefix, settings } = me.shop;
  const saved: Values = { ...settings, name, order_prefix, upi: settings.payments.upi, cod: settings.payments.cod };
  const [draft, setDraft] = useState<Partial<Values>>({});
  const changed = Object.fromEntries(Object.entries(draft).filter(([k, v]) => v !== saved[k as keyof Values])) as Partial<Values>;
  const now = { ...saved, ...draft };
  const set = (patch: Partial<Values>) => setDraft((d) => ({ ...d, ...patch }));
  return {
    now,
    set,
    isDirty: Object.keys(changed).length > 0,
    discard: () => setDraft({}),
    // The row next to a field shows its name, so the field's own label is only for screen readers.
    text: (k: TextKey, p: FieldProps) => <TextInput {...p} isLabelHidden value={now[k]} onChange={(v) => set({ [k]: v })} width="100%" />,
    area: (k: TextKey, p: FieldProps & { rows?: number }) => <TextArea {...p} isLabelHidden value={now[k]} onChange={(v) => set({ [k]: v })} width="100%" />,
    number: (k: NumberKey, p: FieldProps & { units?: string; max?: number }) => <NumberInput {...p} isLabelHidden value={now[k]} onChange={(v) => set({ [k]: v })} min={0} isIntegerOnly isWheelEnabled={false} width="100%" />,
    save: async () => {
      const { name, order_prefix, upi, cod, ...rest } = changed;
      const settings: Partial<ShopSettings> = rest;
      if (upi !== undefined || cod !== undefined) {
        settings.payments = { upi: now.upi, cod: now.cod };
        if (!now.upi && !now.cod) throw new Error("Pick at least one payment method");
      }
      if (name !== undefined && !name.trim()) throw new Error("Enter your shop's name");
      await api("/shop", { method: "PUT", body: { name, order_prefix, settings } });
      await refreshMe();
      setDraft({});
      notify("Saved");
    },
  };
}

// ── pages ─────────────────────────────────────────────────────
function useLive() {
  const { me, refreshMe } = useSession();
  const { run, notify } = useUi();
  const [busy, setBusy] = useState(false);
  const { shop } = me;
  const canGoLive = shop.instagram.connected && !!me.ai;
  const isStopped = shop.bot_enabled && !shop.billing.replies; // unpaid, or paused by Shopkeep
  return {
    label: isStopped ? "Your assistant has stopped" : shop.bot_enabled ? "Your assistant is live" : "Your assistant is off",
    description: isStopped ? "It's switched on, but it isn't replying. See the note at the top of the screen."
      : shop.bot_enabled ? "It's replying to Instagram DMs right now, day and night."
      : canGoLive ? "Turn it on to start replying to new Instagram DMs."
      : `Connect Instagram first${me.ai ? "." : ", and add an AI key to the server."}`,
    control: {
      value: shop.bot_enabled,
      isLoading: busy,
      isDisabled: !canGoLive && !shop.bot_enabled,
      onChange: async (on: boolean) => {
        setBusy(true);
        await run(async () => {
          await api("/shop", { method: "PUT", body: { bot_enabled: on } });
          await refreshMe();
          notify(on ? "Assistant is on" : "Assistant is off");
        });
        setBusy(false);
      },
    },
  };
}

function Assistant() {
  const form = useForm();
  const live = useLive();
  return (
    <>
      <Group>
        <Row icon={Bot} title={live.label} sub={live.description} end={<Switch label={live.label} isLabelHidden {...live.control} />} />
      </Group>
      <Group title="Taking turns with your team">
        <Row icon={Timer} title="Wait for more messages" sub="Customers often send 2–3 messages in a row; the assistant answers them together." field={form.number("debounce_seconds", { label: "Wait for more messages", units: "seconds", max: 20 })} />
        <Row icon={Hourglass} title="Stay quiet after your team replies" sub="How long the assistant waits before replying in that chat again." field={form.number("human_pause_hours", { label: "Stay quiet after your team replies", units: "hours", max: 168 })} />
        <Row icon={Clock} title="Team hours" sub="When a person is around to take over." field={form.text("staff_hours", { label: "Team hours", placeholder: "9 AM – 9 PM" })} />
      </Group>
    </>
  );
}

function Knowledge() {
  const form = useForm();
  return (
    <>
      <Group title="Policies">
        <Row icon={Undo2} title="Returns and exchange">{form.area("returns_policy", { label: "Returns and exchange", placeholder: "Size exchange within 7 days if unused, with tags" })}</Row>
        <Row icon={Gift} title="Current offers">{form.area("offers", { label: "Current offers", placeholder: "e.g. 3 jerseys for ₹1499 till Sunday" })}</Row>
        <Row icon={UsersRound} title="Bulk and custom orders" sub="If filled in, the assistant collects these enquiries for you.">{form.area("bulk_orders", { label: "Bulk and custom orders", placeholder: "e.g. Team kits from 10 pieces, ₹450–650 per set, 7–10 days. Leave empty if you don't take them." })}</Row>
      </Group>
      <Group title="Answers">
        <Row icon={MessageCircleQuestion} title="Other answers" sub="Anything customers often ask.">{form.area("faq", { label: "Other answers", rows: 5, placeholder: "Fabric, sizing advice, store timings, how long printing takes…" })}</Row>
        <Row icon={MessageSquareText} title="Holding message" sub="Sent when the assistant can't answer.">{form.text("holding_message", { label: "Holding message", placeholder: "Thanks for your message! Our team will get back to you soon 🙏" })}</Row>
      </Group>
    </>
  );
}

function InstagramPage() {
  const error = useContext(InstagramError);
  return (
    <>
      {error && <Banner status="error" title={`Couldn't connect: ${error}`} />}
      <Card variant="muted"><Instagram /></Card>
    </>
  );
}

function Instagram() {
  const { me, refreshMe } = useSession();
  const { confirm, notify } = useUi();
  const [accountId, setAccountId] = useState("");
  const ig = me.shop.instagram;
  if (ig.connected) {
    const until = ig.expires_at && new Date(ig.expires_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    return (
      <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
        <HStack gap={3} vAlign="center">
          <Avatar name={ig.username} />
          <TwoLines top={`@${ig.username}`} sub={until ? `Connected · renews automatically, current access valid until ${until}` : "Connected"} />
        </HStack>
        <ActionButton
          label="Disconnect"
          size="sm"
          variant="destructive"
          action={async () => {
            if (!(await confirm({ title: "Disconnect Instagram?", text: "The assistant stops replying until you connect again.", action: "Disconnect", isDanger: true }))) return;
            await api("/instagram/disconnect", { method: "POST" });
            await refreshMe();
          }}
        />
      </HStack>
    );
  }
  if (ig.needs_account_id)
    return (
      <VStack gap={3}>
        <Text>Meta connected Shopkeep to your business, but didn't say which Instagram account to use. Enter its ID once.</Text>
        <Text color="secondary">Open business.facebook.com → Settings → Accounts → Instagram accounts, click your account, and copy the long number shown as its ID.</Text>
        <TextInput label="Instagram account ID" inputMode="numeric" placeholder="e.g. 17841400000000000" value={accountId} onChange={setAccountId} width="100%" />
        <HStack gap={2}>
          <ActionButton
            label="Use this account"
            variant="primary"
            isDisabled={!accountId.trim()}
            action={async () => {
              await api("/instagram/account", { method: "POST", body: { ig_user_id: accountId.trim() } });
              notify("Instagram connected");
              await refreshMe();
            }}
          />
          <ActionButton label="Connect again" action={() => connectInstagram()} />
        </HStack>
      </VStack>
    );
  if (!me.instagram_available)
    return <Banner status="info" title="Instagram isn't set up on this server yet" description="The server owner needs to add META_APP_ID, META_APP_SECRET and META_CONFIG_ID (see SETUP-INSTAGRAM.md)." />;
  return (
    <VStack gap={3} hAlign="start">
      <Text>
        Needs an Instagram professional account (Business or Creator). {me.instagram_mode === "unified"
          ? "You'll sign in with Facebook or Instagram, pick your business and Instagram account, and allow Shopkeep to manage messages."
          : "You'll sign in on Instagram and allow Shopkeep to read and reply to messages."}
      </Text>
      <Text>Also turn on <Text weight="semibold">Allow access to messages</Text> in the Instagram app (Settings → Messages and story replies → Message controls → Connected tools).</Text>
      <ActionButton label="Connect Instagram" variant="primary" action={() => connectInstagram()} />
    </VStack>
  );
}

function Profile() {
  const form = useForm();
  const { me } = useSession();
  return (
    <>
      <Group title="Identity">
        <Row icon={Store} title="Shop name" field={form.text("name", { label: "Shop name" })} />
        <Row icon={ImageIcon} title="Logo" sub="Shown in this app next to your shop's name."><LogoPicker isLabelHidden /></Row>
        <Row icon={AtSign} title="Instagram handle" field={form.text("handle", { label: "Instagram handle", placeholder: "e.g. yourshop" })} />
        <Row icon={MessageSquareText} title="About the shop" sub="What you sell, and what you're known for.">{form.area("about", { label: "About the shop" })}</Row>
      </Group>
      <Group title="Contact">
        <Row icon={Phone} title="Shop phone" field={form.text("phone", { label: "Shop phone", placeholder: "+91 …" })} />
        <Row icon={MapPin} title="City or area" field={form.text("location", { label: "City or area", placeholder: "e.g. Gandhipuram, Coimbatore" })} />
        <Row icon={Store} title="Store address" sub="Leave empty if you only sell online.">{form.text("address", { label: "Store address" })}</Row>
      </Group>
      <Group title="Orders">
        <Row icon={Hash} title="Order number prefix" sub={`Orders look like ${me.shop.order_prefix}-1001. Up to 8 letters or numbers.`} field={form.text("order_prefix", { label: "Order number prefix" })} />
      </Group>
    </>
  );
}

function Delivery() {
  const form = useForm();
  return (
    <Group>
      <Row icon={Truck} title="Delivery time">{form.text("delivery_time", { label: "Delivery time", placeholder: "2–3 days in your state, 4–6 days elsewhere" })}</Row>
      <Row icon={IndianRupee} title="Delivery fee" sub="0 for free delivery." field={form.number("delivery_fee", { label: "Delivery fee", units: "₹" })} />
      <Row icon={PackageOpen} title="Free delivery above" sub="0 = never free." field={form.number("free_delivery_above", { label: "Free delivery above", units: "₹" })} />
    </Group>
  );
}

function Payments() {
  const form = useForm();
  const { me } = useSession();
  return (
    <>
      <Group title="Ways to pay">
        <Row icon={Smartphone} title="UPI" sub="Paid before you ship." end={<Switch label="UPI" isLabelHidden value={form.now.upi} onChange={(upi) => form.set({ upi })} />} />
        <Row icon={Tag} title="Your UPI ID" sub={me.shop.payments ? "Razorpay is connected, so customers get a payment link instead." : "Sent to customers for UPI orders. You confirm the payment from your bank app."} field={form.text("upi_id", { label: "Your UPI ID", placeholder: "shopname@okaxis" })} />
        <Row icon={Banknote} title="Cash on delivery" sub="The customer pays the courier." end={<Switch label="Cash on delivery" isLabelHidden value={form.now.cod} onChange={(cod) => form.set({ cod })} />} />
        <Row icon={IndianRupee} title="COD fee" sub="0 if you don't charge extra." field={form.number("cod_fee", { label: "COD fee", units: "₹" })} />
      </Group>
      <Group title="Razorpay">
        <Row icon={Zap} title={RAZORPAY_TITLE} sub={<RazorpaySummary />} end={<RazorpayButtons />} />
      </Group>
    </>
  );
}

function Account() {
  const { me, refreshMe, signOut } = useSession();
  const hasPassword = me.user.has_password; // no: they only use Google
  const { run, notify } = useUi();
  const app = useInstall();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await run(async () => {
      await api("/auth/password", { method: "POST", body: { current_password: hasPassword ? current : undefined, new_password: next } });
      setCurrent("");
      setNext("");
      notify(hasPassword ? "Password changed" : "Password set");
      if (!hasPassword) await refreshMe();
    });
    setBusy(false);
  };
  return (
    <>
      <Card variant="muted">
        <HStack gap={3} vAlign="center">
          <Avatar name={me.user.name || me.user.email} />
          <TwoLines top={me.user.name || "Shop owner"} sub={me.user.email + (me.user.google ? " · signs in with Google" : "")} />
        </HStack>
      </Card>
      <form onSubmit={submit}>
        <Group title={hasPassword ? "Change password" : "Set a password"}>
          {hasPassword && <Row icon={KeyRound} title="Current password" field={<TextInput label="Current password" isLabelHidden type="password" value={current} onChange={setCurrent} autoComplete="current-password" width="100%" />} />}
          <Row icon={KeyRound} title="New password" sub={hasPassword ? "At least 8 characters. Changing it signs you out on your other devices." : "Optional: you sign in with Google. A password of at least 8 characters gives you a second way in."} field={<TextInput label="New password" isLabelHidden type="password" value={next} onChange={setNext} autoComplete="new-password" width="100%" />} />
          <VStack padding={4} hAlign="end"><Button label={hasPassword ? "Change password" : "Set password"} type="submit" variant="primary" isLoading={busy} isDisabled={(hasPassword && !current) || !next} /></VStack>
        </Group>
      </form>
      <Group title="This device">
        <Row icon={Download} title="Install Shopkeep" sub={app.text} end={app.install && <ActionButton label="Install" size="sm" action={app.install} />} />
        <Row icon={LogOut} title="Sign out" end={<Button label="Sign out" size="sm" onClick={signOut} />} />
      </Group>
    </>
  );
}

function AppearancePage() {
  return (
    <Group>
      <Row icon={Moon} title="Light or dark" sub="Auto follows your computer or phone."><HStack><AppearancePicker /></HStack></Row>
    </Group>
  );
}
