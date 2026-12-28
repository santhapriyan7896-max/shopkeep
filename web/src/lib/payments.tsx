// Connecting Razorpay: one row in shop setup and Settings, and a two-step dialog that opens from it.
import { useState, type KeyboardEvent } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { HStack } from "@astryxdesign/core/HStack";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { StackItem } from "@astryxdesign/core/Stack";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { api } from "./api";
import { useSession, useUi } from "./app";
import { ActionButton, CopyField, Status } from "./parts";

export const RAZORPAY_TITLE = "Confirm UPI payments automatically";

export function RazorpaySummary() {
  const { payments } = useSession().me.shop;
  if (!payments) return "Optional. Customers get a Razorpay payment link, and orders confirm themselves when they pay.";
  return <HStack gap={2} vAlign="center" wrap="wrap"><Status variant="success" label="Razorpay connected" />{payments.test_mode && <Badge variant="warning" label="Test keys" />}</HStack>;
}

export function RazorpayButtons() {
  const { me, refreshMe } = useSession();
  const { confirm } = useUi();
  const [isOpen, setOpen] = useState(false);
  const { payments } = me.shop;
  const remove = async () => {
    if (!(await confirm({ title: "Remove Razorpay?", text: "UPI orders will use your UPI ID instead, and you confirm payments by hand.", action: "Remove", isDanger: true }))) return;
    await api("/payments/razorpay", { method: "DELETE" });
    await refreshMe();
  };
  return (
    <>
      <HStack gap={2} wrap="wrap">
        {payments && <ActionButton label="Remove" aria-label="Remove Razorpay" size="sm" variant="ghost" action={remove} />}
        <Button label={payments ? "Change" : "Connect"} aria-label={payments ? "Change Razorpay" : "Connect Razorpay"} size="sm" onClick={() => setOpen(true)} />
      </HStack>
      <Dialog isOpen={isOpen} onOpenChange={setOpen} purpose="form" width="34rem" maxHeight="90dvh">
        {isOpen && <ConnectRazorpay onClose={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}

// The row on its own, for shop setup. Settings puts the same two parts in its own kind of row.
export function Razorpay() {
  return (
    <HStack gap={4} vAlign="center">
      <StackItem size="fill">
        <VStack gap={0.5}>
          <Text weight="medium">{RAZORPAY_TITLE}</Text>
          <Text type="supporting" color="secondary"><RazorpaySummary /></Text>
        </VStack>
      </StackItem>
      <RazorpayButtons />
    </HStack>
  );
}

const Path = ({ children }: { children: string }) => <Text weight="semibold">{children}</Text>;

function ConnectRazorpay({ onClose }: { onClose: () => void }) {
  const { me, refreshMe } = useSession();
  const { notify } = useUi();
  const { payments, urls } = me.shop;
  const [step, setStep] = useState(payments ? 1 : 0); // a connected shop already has its webhook
  const [keyId, setKeyId] = useState(payments?.key_id ?? "");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isReady = !!keyId.trim() && !!secret.trim();
  const connect = async () => {
    if (!isReady || busy) return;
    setBusy(true);
    setError("");
    try {
      await api("/payments/razorpay", { method: "PUT", body: { key_id: keyId.trim(), key_secret: secret.trim() } });
      await refreshMe();
      notify("Razorpay connected");
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  // Shop setup is a form around this dialog, so Enter must not reach it.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void connect();
  };
  return (
    <Layout
      header={<DialogHeader title={payments ? "Change Razorpay keys" : "Connect Razorpay"} subtitle="You need your own Razorpay account. It's free to open." onOpenChange={onClose} />}
      content={
        <LayoutContent>
          <VStack gap={5}>
            <Stepper activeStep={step} onStepClick={setStep} label="Connecting Razorpay">
              <Step step={0} label="Webhook" />
              <Step step={1} label="Keys" />
            </Stepper>
            {step === 0 ? (
              <>
                <List listStyle="decimal">
                  <ListItem label={<Text>In Razorpay, open <Path>Account & Settings → Webhooks</Path></Text>} />
                  <ListItem label={<Text>Choose <Path>Add new webhook</Path> and paste these two</Text>} />
                  <ListItem label={<Text>Tick the event <Path>payment_link.paid</Path>, then save</Text>} />
                </List>
                <VStack gap={3}>
                  <CopyField label="Webhook URL" value={urls.razorpay_webhook} done="Webhook URL copied" />
                  <CopyField label="Webhook secret" value={urls.razorpay_webhook_secret} done="Webhook secret copied" />
                </VStack>
              </>
            ) : (
              <>
                <List listStyle="decimal">
                  <ListItem label={<Text>In Razorpay, open <Path>Account & Settings → API Keys</Path></Text>} />
                  <ListItem label={<Text>Choose <Path>Generate key</Path> and paste both parts here</Text>} />
                </List>
                <VStack gap={3}>
                  <TextInput label="Key ID" placeholder="rzp_live_…" value={keyId} onChange={setKeyId} onKeyDown={onKeyDown} autoComplete="off" width="100%" />
                  <TextInput label="Key secret" type="password" value={secret} onChange={setSecret} onKeyDown={onKeyDown} autoComplete="off" width="100%" />
                </VStack>
              </>
            )}
          </VStack>
        </LayoutContent>
      }
      footer={
        <LayoutFooter>
          <VStack gap={3}>
            {step === 1 && error && <Banner status="error" title={error} />}
            <HStack gap={2} hAlign="end">
              {step === 0 ? <Button label="Next" variant="primary" onClick={() => setStep(1)} /> : (
                <>
                  <Button label="Back" variant="ghost" onClick={() => setStep(0)} />
                  <Button label={payments ? "Check and update" : "Check and connect"} variant="primary" isDisabled={!isReady} isLoading={busy} onClick={connect} />
                </>
              )}
            </HStack>
          </VStack>
        </LayoutFooter>
      }
    />
  );
}
