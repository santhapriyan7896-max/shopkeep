import { useEffect, useState, type FormEvent } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Divider } from "@astryxdesign/core/Divider";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { post } from "../lib/api";
import { api, behind, GoogleLogo, StreetBackdrop } from "../lib/shared";
import { useFields } from "./ui";

// Back from Google, the address ends in #google=<word>.
const GOOGLE_SAYS: Record<string, string> = {
  cancelled: "Google sign-in was cancelled.",
  expired: "That took too long, or cookies are blocked. Try again.",
  failed: "Google sign-in didn't work. Try again, or use your email and password.",
  other: "That email's account uses a different Google account.",
  noaccount: "There's no Shopkeep account for that Google email.",
};
const wordFromGoogle = () => /^#google=(\w+)$/.exec(location.hash)?.[1] ?? "";

export function Login({ message = "", onSignedIn }: { message?: string; onSignedIn: () => Promise<void> }) {
  const [word] = useState(wordFromGoogle);
  const [google, setGoogle] = useState(false);
  const [linking, setLinking] = useState(""); // the email whose password we need once
  const [error, setError] = useState(word && word !== "link" ? (GOOGLE_SAYS[word] ?? GOOGLE_SAYS.failed!) : "");
  const [busy, setBusy] = useState(false);
  const f = useFields({ email: "", password: "" });
  useEffect(() => {
    if (word) history.replaceState(null, "", location.pathname);
    api<{ google: boolean }>("/config").then((c) => setGoogle(c.google), () => {}); // no button if this fails
    if (word === "link") api<{ email: string }>("/auth/google/pending").then((p) => setLinking(p.email), (err: Error) => setError(err.message));
  }, [word]);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await post(linking ? "/auth/google/link" : "/auth/login", linking ? { password: f.v.password } : f.v);
      await onSignedIn();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <Center role="main" minHeight="100dvh" padding={4} style={behind}>
      <StreetBackdrop />
      <VStack gap={4} width="100%" maxWidth={400}>
        <Text type="display-1" weight="bold" justify="center" display="block">shopkeep</Text>
        <Card padding={6} width="100%">
          <form onSubmit={submit}>
            <VStack gap={4}>
              <Heading level={1}>{linking ? "Connect Google" : "Admin sign in"}</Heading>
              {linking && <Text color="secondary">Enter the Shopkeep password for {linking} once. After that, Google signs you in.</Text>}
              {(error || message) && <Banner status="error" title={error || message} />}
              {google && !linking && <Button label="Continue with Google" icon={<GoogleLogo />} href="/auth/google/start?to=admin" width="100%" />}
              {google && !linking && <Divider label="or" />}
              {!linking && f.text("email", { label: "Email", type: "email", autoComplete: "username" })}
              {f.text("password", { label: "Password", type: "password", autoComplete: "current-password" })}
              <Button label={linking ? "Connect and sign in" : "Sign in"} type="submit" variant="primary" isLoading={busy} width="100%" />
            </VStack>
          </form>
        </Card>
      </VStack>
    </Center>
  );
}
