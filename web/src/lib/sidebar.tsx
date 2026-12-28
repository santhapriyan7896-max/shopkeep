import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { Icon } from "@astryxdesign/core/Icon";
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { VStack } from "@astryxdesign/core/VStack";
import { ChevronsUpDown, CircleHelp, FlaskConical, House, Inbox, ListChecks, Package, Settings, ShoppingBag, UserRound, type LucideIcon } from "lucide-react";
import type { Stats } from "./api";
import { useSession } from "./app";
import { MODES, useAppearance } from "./appearance";
import { ShopLogo } from "./logo";
import { isSetupDone } from "./setup";

type Entry = { id: string; label: string; icon: LucideIcon; count?: (s: Stats) => number };
const SHOP: Entry[] = [
  { id: "home", label: "Home", icon: House },
  { id: "inbox", label: "Inbox", icon: Inbox, count: (s) => s.needs_human },
  { id: "orders", label: "Orders", icon: ShoppingBag, count: (s) => s.to_review },
  { id: "products", label: "Products", icon: Package },
  { id: "leads", label: "Enquiries", icon: UserRound, count: (s) => s.new_leads },
];
const ASSISTANT: Entry[] = [
  { id: "test", label: "Test chat", icon: FlaskConical },
  { id: "setup", label: "Shop setup", icon: ListChecks },
];

type Props = { screen: string; stats?: Stats; isTopBar: boolean; isSettings: boolean };

// `isTopBar`: on small screens the heading sits in a one-line bar and the rest in a drawer.
export function Sidebar({ screen, stats, isTopBar, isSettings }: Props) {
  const { me } = useSession();
  // Shop setup leaves the menu once everything on its list is done. Until the number of products is in,
  // that step counts as done, so the entry doesn't flash by in a finished shop.
  const hasSetup = !isSetupDone(me.shop, stats ? stats.products : 1);
  const item = (e: Entry) => {
    const count = stats && e.count?.(stats);
    return <SideNavItem key={e.id} label={e.label} icon={e.icon} href={`#${e.id}`} isSelected={e.id === screen} endContent={count ? <Badge label={count} /> : undefined} />;
  };
  return (
    <SideNav
      header={
        <SideNavHeading
          heading={me.shop.name}
          icon={me.shop.logo_url ? <ShopLogo size={isTopBar ? "sm" : 40} /> : undefined}
          superheading={isTopBar ? undefined : "shopkeep"}
          subheading={isTopBar ? undefined : !me.shop.billing.replies ? "Assistant stopped" : me.shop.bot_enabled ? "Assistant on" : "Assistant off"}
          headingHref="#home"
        />
      }
      footer={
        <VStack>
          <SideNavItem label="Settings" icon={Settings} href="#settings" isSelected={isSettings} />
          <Account isTopBar={isTopBar} />
        </VStack>
      }
    >
      <SideNavSection title="Shop">{SHOP.map(item)}</SideNavSection>
      <SideNavSection title="Assistant">{ASSISTANT.filter((e) => e.id !== "setup" || hasSetup).map(item)}</SideNavSection>
      <SideNavSection title="Support">
        <SideNavItem label="Help" icon={CircleHelp} href="#help" isSelected={screen === "help"} />
      </SideNavSection>
    </SideNav>
  );
}

function Account({ isTopBar }: { isTopBar: boolean }) {
  const { me, signOut } = useSession();
  const { mode, setMode } = useAppearance();
  const name = me.user.name || me.user.email;
  const avatar = <Avatar name={name} size="xsm" />;
  // In the phone drawer every tap closes the drawer, and a menu with it, so there it goes straight to the account page.
  if (isTopBar) return <SideNavItem label={name} icon={avatar} href="#settings/account" />;
  return (
    <DropdownMenu
      placement="above"
      renderTrigger={(trigger) => (
        <SideNavItem {...trigger} onClick={(e) => trigger.onClick(e as React.MouseEvent<HTMLElement>)} label={name} icon={avatar} endContent={<Icon icon={ChevronsUpDown} size="sm" color="secondary" />} />
      )}
      items={[
        { label: "Account settings", href: "#settings/account" },
        { label: "Appearance", items: MODES.map((m) => ({ label: m.label, endContent: m.id === mode ? "✓" : undefined, onClick: () => setMode(m.id) })) },
        { label: "Help", href: "#help" },
        { type: "divider" },
        { label: "Sign out", onClick: () => void signOut() },
      ]}
    />
  );
}
