import { type ComponentType, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@astryxdesign/core/AppShell";
import { Center } from "@astryxdesign/core/Center";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Spinner } from "@astryxdesign/core/Spinner";
import { api, whenSignedOut, type Me, type Stats } from "./lib/api";
import { useBillingBanner } from "./lib/billing";
import { SessionContext, useLoad, useSession, useUi } from "./lib/app";
import { ScreenLoading } from "./lib/loading";
import { COMPACT } from "./lib/parts";
import { replaceHash, RouteContext, useAddress } from "./lib/route";
import { screen, ScreenGuard } from "./lib/screens";
import { Sidebar } from "./lib/sidebar";
import { Auth } from "./screens/Auth";

// Each screen is downloaded when it is first opened.
const Home = screen(() => import("./screens/Home").then((m) => m.Home));
const Inbox = screen(() => import("./screens/Inbox").then((m) => m.Inbox));
const Orders = screen(() => import("./screens/Orders").then((m) => m.Orders));
const Products = screen(() => import("./screens/Products").then((m) => m.Products));
const Leads = screen(() => import("./screens/Leads").then((m) => m.Leads));
const TestChat = screen(() => import("./screens/TestChat").then((m) => m.TestChat));
const Settings = screen(() => import("./screens/Settings").then((m) => m.Settings));
const Help = screen(() => import("./screens/Help").then((m) => m.Help));
const Setup = screen(() => import("./screens/Setup").then((m) => m.Setup));

const SCREENS: Record<string, ComponentType> = {
  home: Home, inbox: Inbox, orders: Orders, products: Products, leads: Leads, test: TestChat, setup: Setup, help: Help,
};

const HOME: ReturnType<typeof useAddress> = { name: "home", param: null, query: new URLSearchParams(), hash: "#home" };

export function App() {
  const { run } = useUi();
  // undefined = still checking, null = signed out
  const [me, setMe] = useState<Me | null>();
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const refreshMe = useCallback(async () => setMe(await api<Me>("/me")), []);
  const isLink = /^#(reset|join)=|^#google=(link|signup)$/.test(location.hash);

  useEffect(() => {
    whenSignedOut(() => setMe(null));
    if (isLink) setMe(null);
    else
      refreshMe().then(
        () => location.hash.startsWith("#google=") && replaceHash("#home"), // e.g. Back after signing in
        () => setMe(null),
      );
    // An invite or reset link opened in a tab that already has the app
    const onHash = () => /^#(reset|join)=/.test(location.hash) && location.reload();
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const signOut = () => run(async () => (await api("/auth/logout", { method: "POST" }), setMe(null)));

  if (me === undefined) return <Center minHeight="100dvh"><Spinner aria-label="Loading Shopkeep" /></Center>;
  if (me === null) return <Auth onDone={refreshMe} />;
  return (
    <SessionContext value={{ me, refreshMe, version, signOut, refresh }}>
      <Shell key={me.shop.id} />
    </SessionContext>
  );
}

// The server says when something changed (a new DM, a payment…).
function useLiveUpdates() {
  const { refresh, refreshMe } = useSession();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const events = new EventSource("/api/v1/events");
    let settingsChanged = false;
    events.onmessage = (e) => {
      if (JSON.parse(e.data).kind === "settings") settingsChanged = true;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (settingsChanged) refreshMe().catch(() => {});
        settingsChanged = false;
        refresh();
      }, 250);
    };
    return () => {
      clearTimeout(timer.current);
      events.close();
    };
  }, [refresh, refreshMe]);
}

function Shell() {
  const address = useAddress();
  const isSettings = address.name === "settings";
  // The screen under the settings window: the last one that was open.
  const under = useRef(address);
  if (!isSettings) under.current = address;
  const route = isSettings && under.current.name === "settings" ? HOME : under.current;
  useLiveUpdates();
  const billing = useBillingBanner();
  const hasTopBar = useMediaQuery(COMPACT); // on phones and small tablets the heading sits in a one-line bar
  const { data: stats } = useLoad(() => api<Stats>("/stats"), [route.name]);
  // A phone on its side has little height: an open chat gets all of it (it has its own Back button).
  const isShort = useMediaQuery("(max-width: 1023.98px) and (max-height: 500px)");
  const name = SCREENS[route.name] ? route.name : "home";
  const Screen = SCREENS[name];
  const settings = <ScreenGuard key={`settings-${isSettings}`}><Suspense fallback={null}>{isSettings && <Settings onClose={() => replaceHash(route.hash || "#home")} />}</Suspense></ScreenGuard>;
  // Shop setup has the whole screen to itself.
  if (name === "setup")
    return (
      <RouteContext value={route}>
        <ScreenGuard><Suspense fallback={<ScreenLoading />}><Setup /></Suspense></ScreenGuard>
        {settings}
      </RouteContext>
    );
  return (
    <RouteContext value={route}>
      <AppShell
        variant="section"
        banner={billing}
        mobileNav={{ breakpoint: "lg" }}
        sideNav={isShort && name === "inbox" && route.param ? undefined :
          <Sidebar screen={name} stats={stats} isTopBar={hasTopBar} isSettings={isSettings} />
        }
      >
        <ScreenGuard key={name}>
          <Suspense fallback={<ScreenLoading />}>
            <Screen />
          </Suspense>
        </ScreenGuard>
      </AppShell>
      {settings}
    </RouteContext>
  );
}
