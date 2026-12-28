// What the panel's screens share, on top of the owner app's parts (lib/shared.ts).
import { createContext, useContext, useId, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Button } from "@astryxdesign/core/Button";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Grid } from "@astryxdesign/core/Grid";
import { HStack } from "@astryxdesign/core/HStack";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Selector } from "@astryxdesign/core/Selector";
import { StackItem } from "@astryxdesign/core/Stack";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { ActionButton, useUi } from "../lib/shared";
import type { Data } from "../lib/types";

type Panel = {
  data: Data;
  refresh: () => Promise<void>;
  /** Opens a window on top. The function gets a `close` for that window. */
  open: (render: (close: () => void) => ReactNode) => void;
  signOut: () => Promise<unknown>;
  email: string;
};
export const PanelContext = createContext<Panel | null>(null);
export const usePanel = () => ({ ...useContext(PanelContext)!, ...useUi() });

export const Out = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} target="_blank" rel="noopener">{children}</Link>;
export const OutButton = ({ href, label, isPrimary }: { href: string; label: string; isPrimary?: boolean }) => (
  <Button label={label} size="sm" variant={isPrimary ? "primary" : "secondary"} href={href} target="_blank" rel="noopener" />
);

/** A window. With `onSubmit` it is a form: Enter or the main button sends it. */
export function Window({ title, sub, close, onSubmit, submit = "Save", canSubmit = true, start, end, children }: {
  title: string; sub?: ReactNode; close: () => void; onSubmit?: () => Promise<unknown>; submit?: string; canSubmit?: boolean;
  start?: ReactNode; end?: ReactNode; children: ReactNode;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !canSubmit) return;
    setBusy(true);
    await onSubmit?.();
    setBusy(false);
  };
  const body = <VStack gap={5}>{children}</VStack>;
  return (
    <Dialog isOpen onOpenChange={(isOpen) => !isOpen && close()} purpose={onSubmit ? "form" : "info"} width="42rem" maxHeight="90dvh">
      <Layout
        header={<DialogHeader title={title} subtitle={sub} onOpenChange={close} />}
        content={<LayoutContent>{onSubmit ? <form id={id} onSubmit={send}>{body}</form> : body}</LayoutContent>}
        footer={
          <LayoutFooter hasDivider>
            <HStack gap={2} hAlign="between" wrap="wrap">
              <HStack gap={2}>{start}</HStack>
              <HStack gap={2} wrap="wrap">
                <Button label={onSubmit ? "Cancel" : "Done"} onClick={close} />
                {end}
                {onSubmit && <Button label={submit} type="submit" form={id} variant="primary" isLoading={busy} isDisabled={!canSubmit} />}
              </HStack>
            </HStack>
          </LayoutFooter>
        }
      />
    </Dialog>
  );
}

/** A value to copy; `isSecret` hides it. */
export function CopyField({ label, value, done, isSecret }: { label: string; value: string; done: string; isSecret?: boolean }) {
  const { notify } = useUi();
  return (
    <HStack gap={2} vAlign="end">
      <StackItem size="fill"><TextInput label={label} type={isSecret ? "password" : "text"} value={value} isReadOnly autoComplete="off" width="100%" /></StackItem>
      <StackItem style={{ flexShrink: 0 }}><ActionButton label="Copy" action={async () => (await navigator.clipboard.writeText(value), notify(done))} /></StackItem>
    </HStack>
  );
}

export const Fields = ({ children }: { children: ReactNode }) => <Grid columns={{ minWidth: 220, max: 2 }} gap={4} align="start">{children}</Grid>;

type DateString = NonNullable<ComponentProps<typeof DateInput>["value"]>;
type Common = { label: string; description?: string; placeholder?: string };
/** A form's values, and inputs tied to them by name. Everything is text, as the API takes it. */
export function useFields<K extends string>(initial: Record<K, string>) {
  const [v, setV] = useState(initial);
  const set = (patch: Partial<Record<K, string>>) => setV((old) => ({ ...old, ...patch }));
  const tie = (k: K) => ({ value: v[k], onChange: (value: string) => set({ [k]: value } as Partial<Record<K, string>>), width: "100%" });
  return {
    v,
    set,
    text: (k: K, p: Common & { isRequired?: boolean; type?: "text" | "email" | "password"; inputMode?: "tel" | "numeric"; autoComplete?: string }) => <TextInput {...p} {...tie(k)} />,
    area: (k: K, p: Common & { rows?: number }) => <TextArea {...p} {...tie(k)} />,
    pick: (k: K, p: Common & { options: { value: string; label: string }[]; isRequired?: boolean }) => <Selector {...p} {...tie(k)} />,
    date: (k: K, p: Common & { max?: string; isRequired?: boolean; onPick?: (d: string) => void }) => {
      const { onPick, max, ...rest } = p;
      return (
        <DateInput
          {...rest}
          width="100%"
          max={max as DateString | undefined}
          hasClear={!p.isRequired}
          value={(v[k] || undefined) as DateString | undefined}
          onChange={(d) => {
            set({ [k]: d ?? "" } as Partial<Record<K, string>>);
            if (d) onPick?.(d);
          }}
        />
      );
    },
  };
}
