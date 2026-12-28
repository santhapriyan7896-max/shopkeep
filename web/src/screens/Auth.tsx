import { useEffect, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Divider } from "@astryxdesign/core/Divider";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { behind, StreetBackdrop } from "../lib/art";
import { SUPPORT_EMAIL, SUPPORT_WHATSAPP, api } from "../lib/api";
import { useUi } from "../lib/app";
import { GOOGLE_SAYS, GoogleLogo, googleHref, type GooglePending } from "../lib/google";
import { replaceHash } from "../lib/route";

const FORGOT_WHATSAPP = SUPPORT_WHATSAPP + "?text=" + encodeURIComponent("Hi CoGe, I forgot my Shopkeep password.");
const FORGOT_EMAIL = `mailto:${SUPPORT_EMAIL}?subject=` + encodeURIComponent("Shopkeep password reset");

type Props = { onDone: () => Promise<void> };

export function Auth({ onDone }: Props) {
  // Links sent to people: #reset=<token> (new password) and #join=<token> (invite).
  // Google sends people back with #google=<word> (src/google.mjs).
  // They are read once, then removed from the address bar.
  const [links] = useState(() => ({
    reset: location.hash.match(/^#reset=([\w.-]+)$/)?.[1],
    join: location.hash.match(/^#join=([\w-]+)$/)?.[1],
    google: location.hash.match(/^#google=(\w+)$/)?.[1],
  }));
  const [google, setGoogle] = useState<GooglePending>(); // the last step after Google, when there is one
  return (
    <Center role="main" minHeight="100dvh" padding={4} style={behind}>
      <StreetBackdrop />
      <VStack gap={4} width="100%" maxWidth={400}>
        <Text type="display-1" weight="bold" justify="center" display="block">shopkeep</Text>
        <Card padding={6} width="100%">
          {links.reset ? <Reset token={links.reset} onDone={onDone} />
            : google ? <GoogleStep google={google} onBack={() => setGoogle(undefined)} onDone={onDone} />
            : <SignIn join={links.join} google={links.google} onGoogle={setGoogle} onDone={onDone} />}
        </Card>
      </VStack>
    </Center>
  );
}

function useSubmit(work: () => Promise<void>) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return { error, setError, busy, submit };
}

function SignIn({ join, google, onGoogle, onDone }: Props & { join?: string; google?: string; onGoogle: (g: GooglePending) => void }) {
  const [isSignup, setSignup] = useState(false);
  const [invite, setInvite] = useState<string>();
  const [needsCode, setNeedsCode] = useState(false);
  const [hasGoogle, setHasGoogle] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [f, setF] = useState({ name: "", shop_name: "", email: "", password: "", signup_code: "" });
  const set = (k: keyof typeof f) => (v: string) => setF((old) => ({ ...old, [k]: v }));

  const { error, setError, busy, submit } = useSubmit(async () => {
    await api(isSignup ? "/auth/signup" : "/auth/login", { method: "POST", body: isSignup ? { ...f, invite } : { email: f.email, password: f.password } });
    if (isSignup) replaceHash("#setup/welcome");
    await onDone();
  });

  useEffect(() => {
    let live = true;
    api<{ signup_code_required: boolean; google: boolean }>("/config").then((c) => {
      if (!live) return;
      setNeedsCode(c.signup_code_required);
      setHasGoogle(c.google);
    }, () => {});
    if (join)
      api<{ shop_name: string }>(`/invites/${encodeURIComponent(join)}`)
        .then((d) => {
          if (!live) return;
          setInvite(join);
          setSignup(true);
          if (d.shop_name) setF((old) => ({ ...old, shop_name: d.shop_name }));
        }, (e: Error) => live && setError(e.message))
        .finally(() => live && replaceHash(""));
    return () => void (live = false);
  }, [join]);

  // Back from Google: one more step, or a word on what went wrong.
  useEffect(() => {
    if (!google || !location.hash.startsWith("#google=")) return; // already read
    let live = true;
    if (google === "link" || google === "signup")
      api<GooglePending>("/auth/google/pending")
        .then((g) => live && onGoogle(g), (e: Error) => live && setError(e.message))
        .finally(() => live && replaceHash(""));
    else {
      setError(GOOGLE_SAYS[google] || GOOGLE_SAYS.failed);
      replaceHash("");
    }
    return () => void (live = false);
  }, [google]);

  return (
    <form onSubmit={submit}>
      <VStack gap={4}>
        <Heading level={1}>{invite ? "You're invited to Shopkeep" : isSignup ? "Create your shop" : "Sign in"}</Heading>
        {error && <Banner status="error" title={error} />}
        {hasGoogle && <Button label="Continue with Google" icon={<GoogleLogo />} href={googleHref(invite)} width="100%" />}
        {hasGoogle && <Divider label="or" />}
        {isSignup && <TextInput label="Your name" value={f.name} onChange={set("name")} autoComplete="name" />}
        {isSignup && <TextInput label="Shop name" value={f.shop_name} onChange={set("shop_name")} placeholder="e.g. Kovai Kicks" />}
        <TextInput label="Email" type="email" value={f.email} onChange={set("email")} autoComplete="email" />
        <TextInput
          label="Password"
          type="password"
          value={f.password}
          onChange={set("password")}
          description={isSignup ? "At least 8 characters" : undefined}
          autoComplete={isSignup ? "new-password" : "current-password"}
        />
        {isSignup && needsCode && !invite && <TextInput label="Invite code" value={f.signup_code} onChange={set("signup_code")} autoComplete="off" />}
        {isSignup && <Agreement />}
        <Button label={isSignup ? "Create account" : "Sign in"} type="submit" variant="primary" isLoading={busy} width="100%" />
        <HStack gap={1} vAlign="center" wrap="wrap">
          <Text color="secondary">{isSignup ? "Already have an account?" : "New to Shopkeep?"}</Text>
          <Button label={isSignup ? "Sign in instead" : "Create an account"} variant="ghost" size="sm" onClick={() => (setSignup(!isSignup), setError(""))} />
        </HStack>
        {!isSignup && <Button label="Forgot your password?" variant="ghost" size="sm" aria-expanded={showForgot} onClick={() => setShowForgot(!showForgot)} />}
        {!isSignup && showForgot && (
          <Text color="secondary">
            Message us on <Link href={FORGOT_WHATSAPP} target="_blank" rel="noopener">WhatsApp</Link> or email <Link href={FORGOT_EMAIL}>{SUPPORT_EMAIL}</Link> from your account's email address, and we'll send you a link to set a new password.
          </Text>
        )}
      </VStack>
    </form>
  );
}

// The pages are on the website (terms.html, privacy.html). They open in a new tab so the form isn't lost.
const Agreement = () => (
  <Text type="supporting" color="secondary">
    By creating an account, you agree to the <Link type="supporting" href="/terms.html" target="_blank" rel="noopener">Terms</Link> and <Link type="supporting" href="/privacy.html" target="_blank" rel="noopener">Privacy policy</Link>.
  </Text>
);

// After Google: a new shop's name, or the password of the account that already has this email.
function GoogleStep({ google, onBack, onDone }: Props & { google: GooglePending; onBack: () => void }) {
  const isLink = google.step === "link";
  const [shopName, setShopName] = useState(google.shop_name);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const { error, busy, submit } = useSubmit(async () => {
    await api(`/auth/google/${google.step}`, { method: "POST", body: isLink ? { password } : { shop_name: shopName, signup_code: code } });
    replaceHash(isLink ? "#home" : "#setup/welcome");
    await onDone();
  });
  return (
    <form onSubmit={submit}>
      <VStack gap={4}>
        <Heading level={1}>{isLink ? "Connect Google" : "Create your shop"}</Heading>
        <Text color="secondary">
          {isLink
            ? `You already have a Shopkeep account for ${google.email}. Enter its password once; after that, Google signs you in.`
            : `Signing up as ${google.email}.`}
        </Text>
        {error && <Banner status="error" title={error} />}
        {isLink && <TextInput label="Shopkeep password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />}
        {!isLink && <TextInput label="Shop name" value={shopName} onChange={setShopName} placeholder="e.g. Kovai Kicks" />}
        {google.code_required && <TextInput label="Invite code" value={code} onChange={setCode} autoComplete="off" />}
        {!isLink && <Agreement />}
        <Button label={isLink ? "Connect and sign in" : "Create account"} type="submit" variant="primary" isLoading={busy} width="100%" />
        <Button label="Use another way to sign in" variant="ghost" size="sm" onClick={onBack} />
      </VStack>
    </form>
  );
}

function Reset({ token, onDone }: Props & { token: string }) {
  const { notify } = useUi();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const { error, busy, submit } = useSubmit(async () => {
    if (password !== again) throw new Error("The two passwords don't match");
    await api("/auth/reset", { method: "POST", body: { token, password } });
    replaceHash("#home");
    notify("Password saved");
    await onDone();
  });
  return (
    <form onSubmit={submit}>
      <VStack gap={4}>
        <Heading level={1}>Set a new password</Heading>
        {error && <Banner status="error" title={error} />}
        <TextInput label="New password" type="password" value={password} onChange={setPassword} description="At least 8 characters" autoComplete="new-password" />
        <TextInput label="Type it again" type="password" value={again} onChange={setAgain} autoComplete="new-password" />
        <Button label="Save and sign in" type="submit" variant="primary" isLoading={busy} width="100%" />
      </VStack>
    </form>
  );
}
