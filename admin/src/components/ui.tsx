// Small building blocks shared by every screen.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ComponentProps, FormEvent, ReactNode } from "react";
import type { Tone } from "../lib/format";
import type { Data } from "../lib/types";

export interface Panel {
  data: Data;
  refresh: () => Promise<void>;
  toast: (text: string, bad?: boolean) => void;
  /** Runs an action; errors become a toast. Resolves to whether it worked. */
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  /** Opens a dialog on top. The function gets a `close` for that dialog. */
  open: (render: (close: () => void) => ReactNode) => void;
  confirm: (title: string, text: string, yes: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}
export const PanelContext = createContext<Panel | null>(null);
export function usePanel() {
  const p = useContext(PanelContext);
  if (!p) throw new Error("usePanel outside the panel");
  return p;
}

type ButtonProps = Omit<ComponentProps<"button">, "onClick"> & { kind?: "primary" | "danger"; small?: boolean; busy?: boolean; onClick?: () => unknown };
/** A button that spins while the promise returned by onClick runs, and can't be pressed twice. */
export function Button({ kind, small, busy, disabled, onClick, className = "", type = "button", ...rest }: ButtonProps) {
  const [working, setWorking] = useState(false);
  const spin = working || busy;
  const click = async () => {
    const out = onClick?.();
    if (!(out instanceof Promise)) return;
    setWorking(true);
    try {
      await out;
    } finally {
      setWorking(false);
    }
  };
  return <button type={type} aria-busy={spin} disabled={spin || disabled} {...rest} onClick={onClick && click} className={["btn", kind, small && "sm", spin && "busy", className].filter(Boolean).join(" ")} />;
}
export const LinkButton = ({ small, kind, ...rest }: ComponentProps<"a"> & { small?: boolean; kind?: "primary" }) => (
  <a target="_blank" rel="noopener" {...rest} className={["btn", kind, small && "sm"].filter(Boolean).join(" ")} />
);
export const Out = (props: ComponentProps<"a">) => <a target="_blank" rel="noopener" {...props} />;
export const Pill = ({ tone = "", children }: { tone?: Tone; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export const Head = ({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) => (
  <div className="page-head">
    <div className="grow"><h1>{title}</h1><p className="page-sub">{sub}</p></div>
    {children}
  </div>
);
export const Card = ({ title, sub, children }: { title: string; sub: string; children: ReactNode }) => (
  <section className="card tool"><header><h2>{title}</h2><p>{sub}</p></header>{children}</section>
);
export const Table = ({ heads, children }: { heads: (string | { num: string })[]; children: ReactNode }) => (
  <div className="scroll-x">
    <table className="table">
      <thead><tr>{heads.map((h, i) => (typeof h === "string" ? <th key={i}>{h}</th> : <th key={i} className="num">{h.num}</th>))}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>
);
export const Field = ({ label, hint, full, children }: { label: string; hint?: string; full?: boolean; children: ReactNode }) => (
  <label className={full ? "full" : undefined}>{label}{children}{hint && <span className="hint">{hint}</span>}</label>
);

export function Copy({ value, what, secret }: { value: string; what: string; secret?: boolean }) {
  const copy = useCopy();
  return <div className="copy"><input readOnly aria-label={what} type={secret ? "password" : "text"} value={value} /><Button small onClick={() => copy(value, what)}>Copy</Button></div>;
}
export function useCopy() {
  const { toast } = usePanel();
  return (text: string, what: string) => navigator.clipboard.writeText(text).then(() => toast(`${what} copied`), () => toast("Couldn't copy. Select the text and copy it.", true));
}

/** The form's values by field name. */
export const values = (e: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
/** Submit handler + busy flag for a form. */
export function useSubmit(fn: (v: Record<string, string>, form: HTMLFormElement) => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const v = values(e);
    setBusy(true);
    try {
      await fn(v, form);
    } finally {
      setBusy(false);
    }
  };
  return { busy, onSubmit };
}

export function Dialog({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  // Esc closes it; onClose then removes it from the panel.
  return <dialog ref={ref} onClose={onClose}><div className="dlg">{children}</div></dialog>;
}
