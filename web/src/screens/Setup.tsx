// First steps for a new shop: full screen, one question at a time. Every step can be skipped and revisited.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Grid } from "@astryxdesign/core/Grid";
import { Heading } from "@astryxdesign/core/Heading";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Layout, LayoutContent, LayoutFooter, LayoutHeader } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { StackItem } from "@astryxdesign/core/Stack";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Token } from "@astryxdesign/core/Token";
import { VStack } from "@astryxdesign/core/VStack";
import { Circle } from "lucide-react";
import { api, type Product } from "../lib/api";
import { useLoad, useSession, useUi } from "../lib/app";
import { rupees } from "../lib/format";
import { connectInstagram, useInstagramResult } from "../lib/instagram";
import { LogoPicker } from "../lib/logo";
import { COMPACT, Loaded } from "../lib/parts";
import { Razorpay } from "../lib/payments";
import { ImportDialog, ProductDialog } from "../lib/products";
import { go, replaceHash, useRoute } from "../lib/route";
import { DeliveryScene, InstagramScene, LiveScene, PaymentsScene, ProductsScene, ShopScene, WelcomeScene } from "../lib/scenes";
import { SETUP_STEPS, setupDone, type SetupStep } from "../lib/setup";

const count = (n: number) => `${n} product${n === 1 ? "" : "s"} added`;
const FORM_WIDTH = "34rem";

export function Setup() {
  const { me } = useSession();
  const { param } = useRoute();
  const products = useLoad(async () => (await api<{ products: Product[] }>("/products")).products);
  const list = products.data;
  const asked = SETUP_STEPS.find((s) => s === param);
  // "#setup" alone opens the first step that still needs an answer.
  useEffect(() => {
    if (asked || !list) return;
    const done = setupDone(me.shop, list.length);
    replaceHash(`#setup/${SETUP_STEPS.find((s) => s in done && !done[s as keyof typeof done]) ?? "golive"}`);
  }, [asked, list]);
  if (!list || !asked) return <Center minHeight="100dvh" padding={6}><VStack width="100%" maxWidth={FORM_WIDTH}><Loaded from={products}>{() => null}</Loaded></VStack></Center>;
  return <Steps id={asked} products={list} />;
}

type Draft = {
  name: string; about: string; location: string; delivery_time: string; delivery_fee: number; free_delivery_above: number;
  returns_policy: string; upi_id: string; cod: boolean; cod_fee: number; product: string; price: number | null;
};
type StepProps = {
  now: Draft; set: (patch: Partial<Draft>) => void; products: Product[];
  frame: (f: Frame) => ReactNode; next: () => void;
};
// What each step puts on the screen, and what its main button does.
type Frame = { title: string; sub: string; scene: ReactNode; tint: string; action: string; onAction: () => Promise<unknown> | void; skip?: string; children?: ReactNode };

const SCREENS: Record<SetupStep, (p: StepProps) => ReactNode> = {
  welcome: Welcome, shop: ShopStep, delivery: DeliveryStep, products: ProductsStep, instagram: InstagramStep, payments: PaymentsStep, golive: GoLiveStep,
};

function Steps({ id, products }: { id: SetupStep; products: Product[] }) {
  const { me } = useSession();
  const { name, settings: st } = me.shop;
  // Kept here, so going back and forth doesn't lose what was typed.
  const [draft, setDraft] = useState<Partial<Draft>>({});
  const now: Draft = {
    name, about: st.about, location: st.location, delivery_time: st.delivery_time, delivery_fee: st.delivery_fee, free_delivery_above: st.free_delivery_above,
    returns_policy: st.returns_policy, upi_id: st.upi_id, cod: st.payments.cod, cod_fee: st.cod_fee, product: "", price: null, ...draft,
  };
  const step = SETUP_STEPS.indexOf(id);
  const goTo = (i: number) => go(`#setup/${SETUP_STEPS[i]}`);
  const next = () => (step === SETUP_STEPS.length - 1 ? go("#home") : goTo(step + 1));
  const Screen = SCREENS[id];
  return (
    <Screen
      key={id} now={now} set={(patch) => setDraft((d) => ({ ...d, ...patch }))} products={products} next={next}
      frame={(f) => <FullScreen {...f} step={step} onBack={step > 0 ? () => goTo(step - 1) : undefined} onSkip={next} />}
    />
  );
}

function FullScreen({ title, sub, scene, tint, action, onAction, skip, children, step, onBack, onSkip }: Frame & { step: number; onBack?: () => void; onSkip: () => void }) {
  const isCompact = useMediaQuery(COMPACT);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // A new step: screen readers and the keyboard start at its question.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onAction();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  const last = SETUP_STEPS.length - 1;
  return (
    <HStack as="main" height="100dvh" style={{ background: "var(--color-background-surface)" }}>
      <StackItem size="fill">
        <form onSubmit={submit} noValidate style={{ height: "100%" }}>
          <Layout
            contentWidth={FORM_WIDTH}
            header={
              <LayoutHeader>
                <VStack gap={3}>
                  <HStack gap={3} hAlign="between" vAlign="center">
                    <Text type="large" weight="bold">shopkeep</Text>
                    <HStack gap={3} vAlign="center">
                      {step > 0 && <Text color="secondary" hasTabularNumbers>{step} of {last}</Text>}
                      <Button label={step === last ? "Close" : "Do this later"} variant="ghost" size="sm" href="#home" />
                    </HStack>
                  </HStack>
                  <ProgressBar label="Setup progress" isLabelHidden value={step} max={last} />
                </VStack>
              </LayoutHeader>
            }
            content={
              <LayoutContent>
                <VStack gap={6} minHeight="100%" vAlign={isCompact ? "start" : "center"} className="sk-step">
                  {isCompact && <VStack height="min(22dvh, 12rem)" padding={3} style={{ background: tint, borderRadius: "var(--radius-container)", flexShrink: 0 }}>{scene}</VStack>}
                  <VStack gap={2}>
                    <Heading ref={heading} level={1} type="display-3" tabIndex={-1} textWrap="balance" style={{ outline: "none" }}>{title}</Heading>
                    <Text color="secondary" type="large" weight="normal">{sub}</Text>
                  </VStack>
                  {children}
                </VStack>
              </LayoutContent>
            }
            footer={
              <LayoutFooter>
                <VStack gap={3}>
                  {error && <Banner status="error" title={error} />}
                  <HStack gap={2} hAlign="between" vAlign="center">
                    <HStack>{onBack && <Button label="Back" variant="ghost" size="lg" onClick={onBack} />}</HStack>
                    <HStack gap={2}>
                      {skip && <Button label={skip} variant="ghost" size="lg" onClick={onSkip} />}
                      <Button label={action} type="submit" variant="primary" size="lg" isLoading={busy} />
                    </HStack>
                  </HStack>
                </VStack>
              </LayoutFooter>
            }
          />
        </form>
      </StackItem>
      {!isCompact && (
        <Center width="46%" height="100%" padding={8} style={{ background: tint, flexShrink: 0 }}>
          <VStack width="100%" height="min(100%, 40rem)" className="sk-step">{scene}</VStack>
        </Center>
      )}
    </HStack>
  );
}

// Answers most shops give, one tap each. They fill the field, where they can still be changed.
function Suggestions({ label, options, value, onPick }: { label: string; options: string[]; value: string; onPick: (v: string) => void }) {
  return (
    <HStack gap={2} wrap="wrap" role="group" aria-label={label}>
      {options.map((o) => <Token key={o} label={o} size="lg" color={o === value ? "blue" : "default"} onClick={() => onPick(o)} />)}
    </HStack>
  );
}

function useSave() {
  const { refreshMe } = useSession();
  return async (body: object) => {
    await api("/shop", { method: "PUT", body });
    await refreshMe();
  };
}

function Welcome({ frame, next }: StepProps) {
  const { me } = useSession();
  const first = me.user.name?.split(" ")[0];
  return frame({
    title: first ? `Welcome, ${first}! Let's set up your shop` : "Welcome! Let's set up your shop",
    sub: "Six short steps, and your assistant can answer customers' DMs and take orders for you. Skip anything you're not sure about: you can always come back.",
    scene: <WelcomeScene />, tint: "var(--color-background-blue)", action: "Let's go", onAction: next,
  });
}

function ShopStep({ now, set, frame, next }: StepProps) {
  const { me } = useSession();
  const save = useSave();
  return frame({
    title: "What's your shop called?", sub: "Add your logo too, if you have one. Watch the sign change.",
    scene: <ShopScene name={now.name} logo={me.shop.logo_url} />, tint: "var(--color-background-orange)", action: "Continue", skip: "Skip",
    onAction: async () => {
      if (!now.name.trim()) throw new Error("Enter your shop's name");
      if (!now.about.trim()) throw new Error("Pick or type what you sell");
      await save({ name: now.name.trim(), settings: { about: now.about, location: now.location } });
      next();
    },
    children: (
      <VStack gap={5}>
        <TextInput label="Shop name" size="lg" isRequired value={now.name} onChange={(name) => set({ name })} width="100%" />
        <LogoPicker />
        <VStack gap={2}>
          <TextInput label="What do you sell?" size="lg" isRequired placeholder="e.g. Football jerseys, boots and team kits" value={now.about} onChange={(about) => set({ about })} width="100%" />
          <Suggestions label="Common answers" options={["Clothing", "Shoes", "Jewellery", "Beauty", "Food and sweets", "Gifts"]} value={now.about} onPick={(about) => set({ about })} />
        </VStack>
        <TextInput label="City or area" size="lg" isOptional placeholder="e.g. Andheri West, Mumbai" value={now.location} onChange={(location) => set({ location })} width="100%" />
      </VStack>
    ),
  });
}

function DeliveryStep({ now, set, frame, next }: StepProps) {
  const save = useSave();
  return frame({
    title: "How do you deliver?", sub: "Customers ask this all the time. Tap an answer, or write your own.",
    scene: <DeliveryScene />, tint: "var(--color-background-teal)", action: "Continue", skip: "Skip",
    onAction: async () => {
      if (!now.delivery_time.trim()) throw new Error("Tell customers how long delivery takes");
      await save({ settings: { delivery_time: now.delivery_time, delivery_fee: now.delivery_fee, free_delivery_above: now.free_delivery_above, returns_policy: now.returns_policy } });
      next();
    },
    children: (
      <VStack gap={5}>
        <VStack gap={2}>
          <TextInput label="Delivery time" size="lg" isRequired value={now.delivery_time} onChange={(delivery_time) => set({ delivery_time })} width="100%" />
          <Suggestions label="Common delivery times" options={["1–2 days", "2–4 days", "3–6 days across India"]} value={now.delivery_time} onPick={(delivery_time) => set({ delivery_time })} />
        </VStack>
        <Grid columns={{ minWidth: 200, max: 2 }} gap={4}>
          <NumberInput label="Delivery fee" description="0 = free" size="lg" units="₹" min={0} isIntegerOnly isWheelEnabled={false} value={now.delivery_fee} onChange={(delivery_fee) => set({ delivery_fee })} width="100%" />
          <NumberInput label="Free delivery above" description="0 = never free" size="lg" units="₹" min={0} isIntegerOnly isWheelEnabled={false} value={now.free_delivery_above} onChange={(free_delivery_above) => set({ free_delivery_above })} width="100%" />
        </Grid>
        <VStack gap={2}>
          <TextInput label="Returns or exchange" size="lg" isOptional value={now.returns_policy} onChange={(returns_policy) => set({ returns_policy })} width="100%" />
          <Suggestions label="Common return policies" options={["Exchange within 7 days, unused", "Returns within 7 days, unused", "No returns or exchange"]} value={now.returns_policy} onPick={(returns_policy) => set({ returns_policy })} />
        </VStack>
      </VStack>
    ),
  });
}

function ProductsStep({ now, set, products, frame, next }: StepProps) {
  const { refresh } = useSession();
  const { run } = useUi();
  const [isAdding, setAdding] = useState(false); // the full form
  const [isImporting, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const isTyped = !!now.product.trim() || now.price != null;
  const add = async () => {
    if (!now.product.trim()) throw new Error("Enter the product's name");
    if (!now.price) throw new Error("Enter its price");
    await api("/products", { method: "POST", body: { name: now.product.trim(), prices: { standard: now.price } } });
    set({ product: "", price: null });
    refresh();
  };
  const addAnother = async () => {
    setBusy(true);
    if (await run(add)) nameField.current?.focus();
    setBusy(false);
  };
  return (
    <>
      {frame({
        title: "Add your first products", sub: "A name and a price is enough to start. Your assistant only quotes what's listed here.",
        scene: <ProductsScene />, tint: "var(--color-background-pink)", action: "Continue", skip: products.length ? undefined : "Skip",
        onAction: async () => {
          if (isTyped) await add();
          else if (!products.length) throw new Error("Add a product, or skip this for now");
          next();
        },
        children: (
          <VStack gap={5}>
            <Grid columns={{ minWidth: 200, max: 2 }} gap={4}>
              <TextInput ref={nameField} label="Product name" size="lg" placeholder="e.g. Blue cotton kurta" value={now.product} onChange={(product) => set({ product })} width="100%" />
              <TextInput label="Price (₹)" size="lg" inputMode="numeric" placeholder="e.g. 599" value={now.price == null ? "" : String(now.price)} onChange={(v) => set({ price: v.replace(/\D/g, "") ? Number(v.replace(/\D/g, "")) : null })} width="100%" />
            </Grid>
            <HStack gap={2} wrap="wrap">
              <Button label="Add another" isLoading={busy} isDisabled={!isTyped} onClick={addAnother} />
              <Button label="Add with sizes and stock" variant="ghost" onClick={() => setAdding(true)} />
              <Button label="Import from a sheet" variant="ghost" onClick={() => setImporting(true)} />
            </HStack>
            {products.length > 0 && (
              <VStack gap={2}>
                <Text weight="semibold">{count(products.length)}</Text>
                <List hasDividers edge="flush">
                  {products.slice(-5).reverse().map((p) => (
                    <ListItem key={p.id} label={p.name} startContent={<Icon icon="success" color="success" />} endContent={<Text color="secondary">{Object.values(p.prices).map((n) => rupees(n)).join(" / ")}</Text>} />
                  ))}
                </List>
                {products.length > 5 && <Text type="supporting" color="secondary">and {products.length - 5} more</Text>}
              </VStack>
            )}
          </VStack>
        ),
      })}
      <ProductDialog product={isAdding ? "new" : null} onClose={() => setAdding(false)} />
      <ImportDialog isOpen={isImporting} onClose={() => setImporting(false)} current={products} />
    </>
  );
}

function InstagramStep({ frame, next }: StepProps) {
  const { me } = useSession();
  const error = useInstagramResult("#setup/instagram");
  const ig = me.shop.instagram;
  const canConnect = !ig.connected && !ig.needs_account_id && me.instagram_available;
  return frame({
    title: ig.connected ? "Instagram is connected" : "Connect your Instagram",
    sub: "This is where your assistant replies to customers. You sign in with Meta: we never see your password, and you can disconnect anytime.",
    scene: <InstagramScene />, tint: "var(--color-background-purple)",
    action: canConnect ? "Connect Instagram" : ig.needs_account_id ? "Finish connecting" : "Continue",
    skip: ig.connected || (!canConnect && !ig.needs_account_id) ? undefined : "Skip",
    onAction: canConnect ? () => connectInstagram("setup") : ig.needs_account_id ? () => go("#settings/instagram") : next,
    children: (
      <VStack gap={4}>
        {error && <Banner status="error" title={`Couldn't connect: ${error}`} />}
        {ig.connected ? <Banner status="success" title={`Connected as @${ig.username}`} />
          : ig.needs_account_id ? <Banner status="warning" title="Almost done: Meta needs to know which Instagram account to use" />
          : (
            <>
              {!me.instagram_available && <Banner status="info" title="Instagram isn't set up on this server yet" />}
              <Text weight="semibold">Before you connect, check two things in the Instagram app:</Text>
              <List listStyle="decimal">
                <ListItem label={<Text>Your account is a Business or Creator account.</Text>} />
                <ListItem label={<Text>Allow access to messages is on.</Text>} description="Settings → Messages and story replies → Message controls → Connected tools" />
              </List>
            </>
          )}
      </VStack>
    ),
  });
}

function PaymentsStep({ now, set, frame, next }: StepProps) {
  const { me } = useSession();
  const save = useSave();
  const { payments } = me.shop;
  return frame({
    title: "How should customers pay you?", sub: "The money always goes straight to you. Shopkeep takes no commission.",
    scene: <PaymentsScene />, tint: "var(--color-background-green)", action: "Continue", skip: "Skip",
    onAction: async () => {
      const upi = now.upi_id.trim();
      if (upi && !/^[\w.-]{2,}@[a-zA-Z][\w.-]*$/.test(upi)) throw new Error("A UPI ID looks like name@bank, for example yourshop@okaxis");
      if (!upi && !now.cod && !payments) throw new Error("Add your UPI ID, or turn on cash on delivery");
      await save({ settings: { upi_id: upi, cod_fee: now.cod_fee, payments: { upi: !!upi || !!payments, cod: now.cod } } });
      next();
    },
    children: (
      <VStack gap={5}>
        <TextInput label="Your UPI ID" size="lg" placeholder="e.g. yourshop@okaxis" autoComplete="off" description="Customers pay to this. You check your bank app and confirm the payment." value={now.upi_id} onChange={(upi_id) => set({ upi_id })} width="100%" />
        <Switch label="Cash on delivery" description="Customers can also pay when the parcel arrives." labelPosition="start" labelSpacing="spread" width="100%" value={now.cod} onChange={(cod) => set({ cod })} />
        {now.cod && <NumberInput label="Extra fee for cash on delivery" description="0 if you don't charge extra" size="lg" units="₹" min={0} isIntegerOnly isWheelEnabled={false} value={now.cod_fee} onChange={(cod_fee) => set({ cod_fee })} width="100%" />}
        <Collapsible defaultIsOpen={!!payments} trigger="Confirm UPI payments automatically with Razorpay (optional)">
          <Razorpay />
        </Collapsible>
      </VStack>
    ),
  });
}

function GoLiveStep({ products, frame, next }: StepProps) {
  const { me } = useSession();
  const save = useSave();
  const done = setupDone(me.shop, products.length);
  const isLive = me.shop.bot_enabled;
  const canGoLive = done.instagram && !!me.ai;
  const items = [
    { ok: done.shop, label: "Shop details", id: "shop" },
    { ok: done.products, label: products.length ? count(products.length) : "Products", id: "products" },
    { ok: done.instagram, label: "Instagram", id: "instagram" },
    { ok: done.payments, label: "Payments", id: "payments" },
  ];
  const left = items.filter((i) => !i.ok).length;
  return frame({
    title: isLive ? `${me.shop.name} is live!` : left ? "Nearly there" : "You're ready to go live",
    sub: isLive ? "Your assistant is replying to Instagram DMs, day and night."
      : canGoLive ? "Chat with your assistant first, the way a customer would. Then switch it on."
      : done.instagram ? "The assistant needs an AI key on the server before it can go live."
      : "Connect Instagram to go live. You can already chat with your assistant to see how it answers.",
    scene: <LiveScene isLive={isLive} />, tint: "var(--color-background-yellow)",
    action: isLive ? "Go to my shop" : canGoLive ? "Go live" : "Finish for now",
    onAction: isLive || !canGoLive ? next : () => save({ bot_enabled: true }),
    skip: !isLive && canGoLive ? "Not yet" : undefined,
    children: (
      <VStack gap={5}>
        <List hasDividers edge="flush">
          {items.map((i) => (
            <ListItem
              key={i.id}
              label={i.label}
              startContent={i.ok ? <Icon icon="success" color="success" /> : <Icon icon={Circle} color="secondary" />}
              endContent={<Button label={i.ok ? "Edit" : "Finish"} aria-label={`${i.ok ? "Edit" : "Finish"}: ${i.label}`} size="sm" variant={i.ok ? "ghost" : "secondary"} href={`#setup/${i.id}`} />}
            />
          ))}
        </List>
        <HStack><Button label="Try the test chat" href="#test" /></HStack>
      </VStack>
    ),
  });
}
