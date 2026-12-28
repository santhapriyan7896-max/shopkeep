import { createContext, useContext, useSyncExternalStore } from "react";

// Same addresses as the old owner app: #orders, #inbox/<id>, #settings/shop?ig=connected
const subscribe = (fn: () => void) => {
  addEventListener("hashchange", fn);
  return () => removeEventListener("hashchange", fn);
};
export function useAddress() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [path, query] = hash.slice(1).split("?");
  const [name, param] = path.split("/");
  return { name: name || "home", param: param || null, query: new URLSearchParams(query || ""), hash };
}
// The settings window has an address of its own (#settings/…). While it's open, the screen
// underneath keeps the one it had.
export const RouteContext = createContext<ReturnType<typeof useAddress> | null>(null);
export function useRoute() {
  const address = useAddress();
  return useContext(RouteContext) ?? address;
}
export const go = (hash: string) => void (location.hash = hash);
// Changes the address without adding a step to the Back button.
export function replaceHash(hash: string) {
  history.replaceState(null, "", location.pathname + hash);
  dispatchEvent(new HashChangeEvent("hashchange"));
}
