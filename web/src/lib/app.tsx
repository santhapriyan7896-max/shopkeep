import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type DependencyList, type ReactNode } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { useToast } from "@astryxdesign/core/Toast";
import { SIGN_IN, type Me } from "./api";

type Confirm = { title: string; text: string; action: string; isDanger?: boolean };
type Ui = {
  notify: (text: string) => void;
  // Runs something that can fail; a failure shows as a message. Resolves to whether it worked.
  run: (fn: () => Promise<unknown>) => Promise<boolean>;
  confirm: (c: Confirm) => Promise<boolean>;
};
const UiContext = createContext<Ui | null>(null);
export const useUi = () => useContext(UiContext)!;

export function UiProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const [question, setQuestion] = useState<(Confirm & { answer: (yes: boolean) => void }) | null>(null);
  const ui = useMemo<Ui>(() => {
    return {
      notify: (text) => void toastRef.current({ body: text, autoHideDuration: 3500, uniqueID: "notice" }),
      run: async (fn) => {
        try {
          await fn();
          return true;
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          if (message !== SIGN_IN) toastRef.current({ body: message, type: "error", isAutoHide: true, autoHideDuration: 8000, uniqueID: "notice" });
          return false;
        }
      },
      confirm: (c) => new Promise((resolve) => setQuestion({ ...c, answer: resolve })),
    };
  }, []);
  const close = (yes: boolean) => {
    question?.answer(yes);
    setQuestion(null);
  };
  return (
    <UiContext value={ui}>
      {children}
      <AlertDialog
        isOpen={!!question}
        onOpenChange={(open) => !open && close(false)}
        title={question?.title ?? ""}
        description={question?.text ?? ""}
        actionLabel={question?.action ?? "Yes"}
        cancelLabel="Back"
        actionVariant={question?.isDanger ? "destructive" : "primary"}
        onAction={() => close(true)}
      />
    </UiContext>
  );
}

// The signed-in shop, plus a counter that goes up when the server says something changed.
type Session = { me: Me; refreshMe: () => Promise<void>; version: number; signOut: () => Promise<unknown>; refresh: () => void };
export const SessionContext = createContext<Session | null>(null);
export const useSession = () => useContext(SessionContext)!;

// Loads data for a screen, and again when `deps` change or a live update arrives.
// The previous data stays on screen until the new data is in.
export function useLoad<T>(load: () => Promise<T>, deps: DependencyList = []) {
  const { version } = useSession();
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const latest = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const reload = useCallback(async () => {
    const id = ++latest.current;
    try {
      const data = await loadRef.current();
      if (id === latest.current) setState({ data });
    } catch (e) {
      if (id === latest.current) setState((s) => ({ ...s, error: e instanceof Error ? e.message : String(e) }));
    }
  }, []);
  useEffect(() => {
    reload();
    return () => void latest.current++;
  }, [reload, version, ...deps]);
  const setData = useCallback((data: T) => {
    latest.current++;
    setState({ data });
  }, []);
  return { ...state, reload, setData };
}
