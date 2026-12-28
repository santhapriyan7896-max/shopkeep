// Fills in "City or area" from the phone's or computer's own location, in one tap.
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { Link } from "@astryxdesign/core/Link";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { LocateFixed } from "lucide-react";
import { api } from "./api";

const position = () =>
  new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser can't share your location. Type your area instead."));
    navigator.geolocation.getCurrentPosition(resolve, (e) => reject(new Error(
      e.code === e.PERMISSION_DENIED ? "Location is blocked. Allow it for this site in your browser, or type your area."
        : "Couldn't find your location. Try again, or type your area.",
    )), { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5 * 60_000 });
  });

export function LocationField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [isFound, setFound] = useState(false);
  const change = (v: string) => { setError(""); onChange(v); };
  const locate = async () => {
    setBusy(true);
    setError("");
    try {
      const { latitude, longitude } = (await position()).coords;
      const { name } = await api<{ name: string }>("/location", { method: "POST", body: { latitude, longitude } });
      onChange(name);
      setFound(true);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <VStack gap={2}>
      <TextInput
        label="City or area" size="lg" isOptional placeholder="e.g. Andheri West, Mumbai" value={value} onChange={change} width="100%"
        status={error ? { type: "error", message: error } : undefined}
      />
      <HStack gap={3} vAlign="center" wrap="wrap">
        <Button label="Use my location" icon={<Icon icon={LocateFixed} />} isLoading={busy} onClick={locate} />
        {isFound && <Text type="supporting" color="secondary">Place name from <Link href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</Link></Text>}
      </HStack>
    </VStack>
  );
}
