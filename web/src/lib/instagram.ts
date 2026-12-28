import { useEffect, useState } from "react";
import { api } from "./api";
import { useUi } from "./app";
import { replaceHash, useAddress } from "./route";

export async function connectInstagram(returnTo?: "setup") {
  const { url } = await api<{ url: string }>("/instagram/connect", { method: "POST", body: { return_to: returnTo } });
  location.href = url;
}

// Meta sends people back with ?ig=… in the address. Says how it went, once, and returns any error.
export function useInstagramResult(cleanHash: string) {
  const { query } = useAddress();
  const { notify } = useUi();
  const [error, setError] = useState<string | null>(null);
  const ig = query.get("ig");
  const reason = query.get("reason");
  useEffect(() => {
    if (!ig) return;
    if (ig === "connected") notify("Instagram connected");
    if (ig === "cancelled") notify("Instagram connection cancelled");
    if (ig === "need_id") notify("Almost there: enter your Instagram account ID");
    setError(ig === "error" ? reason || "Couldn't connect" : null);
    replaceHash(cleanHash);
  }, [ig]);
  return error;
}
