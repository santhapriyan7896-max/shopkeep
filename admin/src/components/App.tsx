import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, loadAll, SignedOut } from "../lib/api";
import { todos } from "../lib/todos";
import type { Data } from "../lib/types";
import { Leads } from "./Leads";
import { Login } from "./Login";
import { Payments } from "./Payments";
import { Shops } from "./Shops";
import { Today } from "./Today";
import { Tools } from "./Tools";
import { Button, Dialog, PanelContext } from "./ui";
import type { Panel } from "./ui";

const SCREENS = {
  today: { label: "Today", Screen: Today, icon: <path d="M5 12l5 5L20 7" /> },
  leads: { label: "Leads", Screen: Leads, icon: <path d="M16 11a4 4 0 1 0-8 0M4 20a8 8 0 0 1 16 0" /> },
  shops: { label: "Shops", Screen: Shops, icon: <path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M10 20v-6h4v6" /> },
  payments: { label: "Payments", Screen: Payments, icon: <path d="M7 5h10M7 9h10M14 5c0 5-3 7-7 7l7 8" /> },
  tools: { label: "Tools", Screen: Tools, icon: <><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></> },
};
type ScreenId = keyof typeof SCREENS;
const fromHash = (): ScreenId => {
  const id = location.hash.slice(1);
  return id in SCREENS ? (id as ScreenId) : "today";
};

// A popover sits above open dialogs, so messages are never hidden behind one.
const showToast = (el: HTMLDivElement | null) => el?.showPopover();

const Splash = () => (
  <div className="boot" role="status" aria-label="Loading">
    <div className="boot-mark"><span /><span /><span /></div>
    <div className="boot-word wordmark">shopkeep</div>
  </div>
);

/** Signed out → sign-in form. Signed in as an admin → the panel. */
export function App() {
  const [auth, setAuth] = useState<{ state: "checking" | "out" | "in"; email?: string; message?: string }>({ state: "checking" });
  const check = useCallback(async () => {
    try {
      const me = await api<{ user: { email: string; is_admin: boolean } }>("/me");
      setAuth(me.user.is_admin ? { state: "in", email: me.user.email } : { state: "out", message: "This account isn't a Shopkeep admin." });
    } catch (err) {
      setAuth({ state: "out", message: err instanceof SignedOut ? "" : (err as Error).message });
    }
  }, []);
  useEffect(() => void check(), [check]);
  if (auth.state === "checking") return <Splash />;
  if (auth.state === "out") return <Login message={auth.message} onSignedIn={check} />;
  return <PanelApp email={auth.email ?? ""} onSignedOut={() => setAuth({ state: "out" })} />;
}

function PanelApp({ email, onSignedOut }: { email: string; onSignedOut: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState("");
  const [loading, setLoading] = useState(false);
  const [screen, setScreen] = useState<ScreenId>(fromHash);
  const [note, setNote] = useState<{ text: string; bad: boolean; id: number } | null>(null);
  const [dialogs, setDialogs] = useState<{ id: number; node: ReactNode; close: () => void }[]>([]);
  const seq = useRef(0);
  const latest = useRef(0);
  const loadedAt = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    setLoading(true);
    try {
      const next = await loadAll();
      if (mine !== latest.current) return; // a newer load is on its way
      loadedAt.current = Date.now();
      setData(next);
      setFailed("");
    } catch (err) {
      if (err instanceof SignedOut) return onSignedOut();
      if (mine === latest.current) setFailed((err as Error).message);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }, [onSignedOut]);

  // Changing screens shows what we have at once and updates it in the background.
  useEffect(() => {
    const go = () => {
      setScreen(fromHash());
      scrollTo(0, 0);
      void refresh();
    };
    const back = () => document.visibilityState === "visible" && Date.now() - loadedAt.current > 60_000 && void refresh();
    void refresh();
    addEventListener("hashchange", go);
    document.addEventListener("visibilitychange", back);
    return () => {
      removeEventListener("hashchange", go);
      document.removeEventListener("visibilitychange", back);
    };
  }, [refresh]);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), note.bad ? 6000 : 3500);
    return () => clearTimeout(t);
  }, [note]);

  const actions = useMemo<Omit<Panel, "data">>(() => {
    const toast: Panel["toast"] = (text, bad = false) => setNote({ text, bad, id: ++seq.current });
    const run: Panel["run"] = async (fn) => {
      try {
        await fn();
        return true;
      } catch (err) {
        if (err instanceof SignedOut) onSignedOut();
        else toast((err as Error).message, true);
        return false;
      }
    };
    const push = (render: (close: () => void) => ReactNode, onClosed?: () => void) => {
      const id = ++seq.current;
      const close = () => {
        setDialogs((list) => list.filter((d) => d.id !== id));
        onClosed?.();
      };
      setDialogs((list) => [...list, { id, node: render(close), close }]);
    };
    return {
      refresh,
      toast,
      run,
      open: (render) => push(render),
      confirm: (title, text, yes) =>
        new Promise<boolean>((resolve) => {
          push(
            (close) => (
              <>
                <h2>{title}</h2>
                <p className="muted">{text}</p>
                <div className="dlg-foot"><Button onClick={close}>Back</Button><Button kind="primary" onClick={() => (resolve(true), close())}>{yes}</Button></div>
              </>
            ),
            () => resolve(false), // no effect after a yes
          );
        }),
      signOut: async () => {
        if (await run(() => api("/auth/logout", "POST"))) onSignedOut();
      },
    };
  }, [refresh, onSignedOut]);

  if (!data) return failed ? <div className="auth"><div className="auth-card"><h1>Couldn't load the panel</h1><p className="muted">{failed}</p><Button kind="primary" onClick={refresh}>Try again</Button></div></div> : <Splash />;
  const count = todos(data).length;
  const { Screen } = SCREENS[screen];
  return (
    <PanelContext value={{ ...actions, data }}>
      {loading && <div className="loadbar" />}
      <div className="shell">
        <aside className="side">
          <div className="side-brand"><span className="wordmark">shopkeep</span><span className="tag">Admin</span></div>
          <nav className="nav">
            {(Object.keys(SCREENS) as ScreenId[]).map((id) => (
              <a key={id} href={`#${id}`} className={id === screen ? "on" : ""} aria-current={id === screen ? "page" : undefined}>
                <svg viewBox="0 0 24 24" aria-hidden="true">{SCREENS[id].icon}</svg>
                {SCREENS[id].label}
                {id === "today" && count > 0 && <em>{count}</em>}
              </a>
            ))}
          </nav>
          <div className="side-foot"><span title={email}>{email}</span><button className="link" onClick={actions.signOut}>Sign out</button></div>
        </aside>
        <main className="main" key={screen}>
          {failed && <p className="warn">Couldn't update: {failed} <button className="link" onClick={refresh}>Try again</button></p>}
          <Screen />
        </main>
      </div>
      {dialogs.map((d) => <Dialog key={d.id} onClose={d.close}>{d.node}</Dialog>)}
      {note && <div key={note.id} className={`toast${note.bad ? " err" : ""}`} role="status" popover="manual" ref={showToast}>{note.text}</div>}
    </PanelContext>
  );
}
