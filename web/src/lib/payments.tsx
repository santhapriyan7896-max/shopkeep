// Razorpay keys: used in Settings and in shop setup.
import { useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack } from "@astryxdesign/core/HStack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { api } from "./api";
import { useSession, useUi } from "./app";
import { ActionButton, CopyField, Status } from "./parts";

export function Razorpay() {
  const { me, refreshMe } = useSession();
  const { notify, confirm } = useUi();
  const { payments, urls } = me.shop;
  const [keyId, setKeyId] = useState(payments?.key_id ?? "");
  const [secret, setSecret] = useState("");

  const remove = async () => {
    if (!(await confirm({ title: "Remove Razorpay?", text: "UPI orders will use your UPI ID instead, and you confirm payments by hand.", action: "Remove", isDanger: true }))) return;
    await api("/payments/razorpay", { method: "DELETE" });
    setKeyId("");
    await refreshMe();
  };
  const connect = async () => {
    await api("/payments/razorpay", { method: "PUT", body: { key_id: keyId, key_secret: secret } });
    setSecret("");
    notify("Razorpay connected");
    await refreshMe();
  };
  return (
    <VStack gap={4}>
      {payments && (
        <HStack gap={3} vAlign="center" hAlign="between" wrap="wrap">
          <HStack gap={2} vAlign="center"><Status variant="success" label={`Connected: ${payments.key_id}`} />{payments.test_mode && <Badge variant="warning" label="Test keys" />}</HStack>
          <ActionButton label="Remove" size="sm" variant="destructive" action={remove} />
        </HStack>
      )}
      <Text color="secondary">With Razorpay, the assistant sends a payment link instead of your UPI ID. When the customer pays, the order confirms itself. You need your own Razorpay account (free to open).</Text>
      <Text>1. In Razorpay, open <Text weight="semibold">Account & Settings → Webhooks → Add new webhook</Text>. Paste this URL and secret. Under events, tick <Text weight="semibold">payment_link.paid</Text>, then save.</Text>
      <CopyField label="Webhook URL" value={urls.razorpay_webhook} />
      <CopyField label="Webhook secret" value={urls.razorpay_webhook_secret} />
      <Text>2. Open <Text weight="semibold">Account & Settings → API Keys → Generate key</Text>. Copy the key ID and key secret into the boxes below.</Text>
      <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
        <TextInput label="Key ID" placeholder="rzp_live_…" value={keyId} onChange={setKeyId} autoComplete="off" width="100%" />
        <TextInput label="Key secret" type="password" value={secret} onChange={setSecret} autoComplete="off" width="100%" />
      </Grid>
      <HStack><ActionButton label={payments ? "Check and update" : "Check and connect"} variant="primary" isDisabled={!keyId.trim() || !secret.trim()} action={connect} /></HStack>
    </VStack>
  );
}
