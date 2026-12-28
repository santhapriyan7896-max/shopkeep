// Light, dark, or whatever the computer or phone is set to. Remembered on this device.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Theme } from "@astryxdesign/core/theme";
import { shopkeepTheme } from "../theme/shopkeep.js"; // built from theme/shopkeep.ts

export const MODES = [
  { id: "system", label: "Auto" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;
export type Mode = (typeof MODES)[number]["id"];

const KEY = "shopkeep-appearance";
const read = (): Mode => {
  try {
    return MODES.find((m) => m.id === localStorage.getItem(KEY))?.id ?? "system";
  } catch {
    return "system"; // storage is blocked in this browser
  }
};

// The page background (--color-background-body), for the phone's status bar and the installed app's title bar.
const BAR = { light: "#f1f1f1", dark: "#1b1b1b" };

const AppearanceContext = createContext<{ mode: Mode; setMode: (m: Mode) => void } | null>(null);
export const useAppearance = () => useContext(AppearanceContext)!;

export function Appearance({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState(read);
  useEffect(() => {
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'))
      meta.content = BAR[mode !== "system" ? mode : meta.media.includes("dark") ? "dark" : "light"];
  }, [mode]);
  const choose = (m: Mode) => {
    setMode(m);
    try {
      localStorage.setItem(KEY, m);
    } catch {}
  };
  return (
    <AppearanceContext value={{ mode, setMode: choose }}>
      <Theme theme={shopkeepTheme} mode={mode}>{children}</Theme>
    </AppearanceContext>
  );
}

export function AppearancePicker() {
  const { mode, setMode } = useAppearance();
  return (
    <SegmentedControl label="Appearance" value={mode} onChange={(m) => setMode(m as Mode)}>
      {MODES.map((m) => <SegmentedControlItem key={m.id} value={m.id} label={m.label} />)}
    </SegmentedControl>
  );
}
