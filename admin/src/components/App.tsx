import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/theme-neutral/fonts.css";
import "../../../web/src/theme/shopkeep.css";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Center } from "@astryxdesign/core/Center";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { LayerProvider } from "@astryxdesign/core/Layer";
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { Spinner } from "@astryxdesign/core/Spinner";
import { VStack } from "@astryxdesign/core/VStack";
import { ChevronsUpDown, IndianRupee, ListTodo, LogOut, Store, UsersRound, Wrench, type LucideIcon } from "lucide-react";
import { loadAll, post } from "../lib/api";
import { api, Appearance, COMPACT, MODES, UiProvider, useAppearance, useUi, whenSignedOut } from "../lib/shared";
import { todos } from "../lib/todos";
import type { Data } from "../lib/types";
import { Leads } from "./Leads";
import { Login } from "./Login";
import { Payments } from "./Payments";
import { Shops } from "./Shops";
import { Today } from "./Today";
import { Tools } from "./Tools";
import { PanelContext, usePanel } from "./ui";

const SCREENS: Record<string, { label: string; icon: LucideIcon; Screen: ComponentType }> = {
  today: { label: "Today", icon: ListTodo, Screen: Today },
  leads: { label: "Leads", icon: UsersRound, Screen: Leads },
  shops: { label: "Shops", icon: Store, Screen: Shops },
  payments: { label: "Payments", icon: IndianRupee, Screen: Payments },
  tools: { label: "Tools", icon: Wrench, Screen: Tools },
};
const fromHash = () => {
  const id = location.hash.slice(1);
  return Object.hasOwn(SCREENS, id) ? id : "today";
};

export function App() {
  return (
    <Appearance>
      <LayerProvider>
        <UiProvider>
          <Gate />
        </UiProvider>
      </LayerProvider>
    </Appearance>
  );
}

const Loading = () => <Center minHeight="100dvh"><Spinner aria-label="Loading" /></Center>;

/** Signed out → sign-in form. Signed in as an admin → the panel. */
function Gate() {
  const [auth, setAuth] = useState<{ state: "checking" | "out" | "in"; email?: string; message?: string }>({ state: "checking" });
  const check = useCallback(async () => {
    try {
      const me = await api<{ user: { email: string; is_admin: boolean } }>("/me");
      setAuth(me.user.is_admin ? { state: "in", email: me.user.email } : { state: "out", message: "This account isn't a Shopkeep admin." });
    } catch (err) {
      // Not signed in: whenSignedOut below has already shown the form.
      setAuth((a) => (a.state === "out" ? a : { state: "out", message: (err as Error).message }));
    }
  }, []);
  useEffect(() => {
    whenSignedOut(() => setAuth({ state: "out" }));
    void check();
  }, [check]);
  if (auth.state === "checking") return <Loading />;
  if (auth.state === "out") return <Login message={auth.message} onSignedIn={check} />;
  return <Panel email={auth.email ?? ""} onSignedOut={() => setAuth({ state: "out" })} />;
}

function Panel({ email, onSignedOut }: { email: string; onSignedOut: () => void }) {
  const { run } = useUi();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState("");
  const [screen, setScreen] = useState(fromHash);
  const [windows, setWindows] = useState<{ id: number; node: ReactNode }[]>([]);
  const isTopBar = useMediaQuery(COMPACT);
  const seq = useRef(0);
  const latest = useRef(0);
  const loadedAt = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const next = await loadAll();
      if (mine !== latest.current) return; // a newer load is on its way
      loadedAt.current = Date.now();
      setData(next);
      setFailed("");
    } catch (err) {
      if (mine === latest.current) setFailed((err as Error).message);
    }
  }, []);

  // Changing screens shows what we have at once and updates it in the background.
  useEffect(() => {
    const go = () => {
      setScreen(fromHash());
      void refresh();
    };
    const back = () => document.visibilityState === "visible" && Date.now() - loadedAt.current > 60_000 && void refresh();
    void refresh();
    addEventListener("hashchange", go);
    document.addEventListener("visibilitychange", back);
    return () => {
      latest.current++;
      removeEventListener("hashchange", go);
      document.removeEventListener("visibilitychange", back);
    };
  }, [refresh]);

  const actions = useMemo(
    () => ({
      refresh,
      open: (render: (close: () => void) => ReactNode) => {
        const id = ++seq.current;
        setWindows((list) => [...list, { id, node: render(() => setWindows((l) => l.filter((d) => d.id !== id))) }]);
      },
      signOut: () => run(async () => (await post("/auth/logout"), onSignedOut())),
    }),
    [refresh, run, onSignedOut],
  );

  const problem = failed && <Banner status="error" title={`${data ? "Couldn't update" : "Couldn't load the panel"}: ${failed}`} endContent={<Button label="Try again" size="sm" onClick={refresh} />} />;
  if (!data) return problem ? <Center minHeight="100dvh" padding={4}>{problem}</Center> : <Loading />;
  const { Screen } = SCREENS[screen]!;
  return (
    <PanelContext value={{ ...actions, data, email }}>
      <AppShell variant="section" banner={problem || undefined} mobileNav={{ breakpoint: "lg" }} sideNav={<Sidebar screen={screen} isTopBar={isTopBar} />}>
        <Screen key={screen} />
      </AppShell>
      {windows.map((d) => <WindowSlot key={d.id}>{d.node}</WindowSlot>)}
    </PanelContext>
  );
}
const WindowSlot = ({ children }: { children: ReactNode }) => children;

function Sidebar({ screen, isTopBar }: { screen: string; isTopBar: boolean }) {
  const { data, signOut } = usePanel();
  const count = todos(data).length;
  return (
    <SideNav
      header={<SideNavHeading heading={isTopBar ? "Shopkeep admin" : "Admin"} superheading={isTopBar ? undefined : "shopkeep"} headingHref="#today" />}
      footer={
        <VStack>
          {isTopBar ? <SideNavItem label="Sign out" icon={LogOut} onClick={() => void signOut()} /> : <Account />}
        </VStack>
      }
    >
      <SideNavSection title="Screens" isHeaderHidden>
        {Object.entries(SCREENS).map(([id, s]) => (
          <SideNavItem key={id} label={s.label} icon={s.icon} href={`#${id}`} isSelected={id === screen} endContent={id === "today" && count > 0 ? <Badge label={count} /> : undefined} />
        ))}
      </SideNavSection>
    </SideNav>
  );
}

function Account() {
  const { email, signOut } = usePanel();
  const { mode, setMode } = useAppearance();
  return (
    <DropdownMenu
      placement="above"
      renderTrigger={(trigger) => (
        <SideNavItem {...trigger} onClick={(e) => trigger.onClick(e as React.MouseEvent<HTMLElement>)} label={email} icon={<Avatar name={email} size="xsm" />} endContent={<Icon icon={ChevronsUpDown} size="sm" color="secondary" />} />
      )}
      items={[
        { label: "Appearance", items: MODES.map((m) => ({ label: m.label, endContent: m.id === mode ? "✓" : undefined, onClick: () => setMode(m.id) })) },
        { type: "divider" },
        { label: "Sign out", onClick: () => void signOut() },
      ]}
    />
  );
}
