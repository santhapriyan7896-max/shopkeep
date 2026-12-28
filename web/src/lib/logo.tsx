// The shop's logo: showing it, and choosing one. Used in shop setup, Settings and the side menu.
import { useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { FileInput } from "@astryxdesign/core/FileInput";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { VStack } from "@astryxdesign/core/VStack";
import type { ComponentProps } from "react";
import { api } from "./api";
import { useSession, useUi } from "./app";
import { ActionButton } from "./parts";

const SIDE = 512; // pixels; plenty for everywhere the logo is shown

export function ShopLogo({ size }: { size: ComponentProps<typeof Avatar>["size"] }) {
  const { shop } = useSession().me;
  return <Avatar name={shop.name} src={shop.logo_url ?? undefined} size={size} shape="rounded" tooltip={false} />;
}

// Any picture the browser can open becomes a small square one with the whole logo in it, so phone
// photos upload quickly and wide logos aren't cut off. The spare room gets the logo's own background,
// or, where that is see-through, whatever the logo stands out against.
async function squareLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error("That file isn't a picture we can open. Try a PNG or JPG."); });
    const w = img.naturalWidth || SIDE, h = img.naturalHeight || SIDE;
    const scale = SIDE / Math.max(w, h);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    const [dw, dh] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
    const [x, y] = [Math.floor((SIDE - dw) / 2), Math.floor((SIDE - dh) / 2)];
    c.drawImage(img, x, y, dw, dh);
    const corner = c.getImageData(Math.min(x + 2, SIDE - 1), Math.min(y + 2, SIDE - 1), 1, 1).data;
    let background = `rgb(${corner[0]} ${corner[1]} ${corner[2]})`;
    if (corner[3] < 250) {
      const px = c.getImageData(0, 0, SIDE, SIDE).data;
      let light = 0, weight = 0;
      for (let i = 0; i < px.length; i += 16) {
        light += (0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]) * px[i + 3];
        weight += px[i + 3];
      }
      background = weight && light / weight > 215 ? "black" : "white";
    }
    c.globalCompositeOperation = "destination-over"; // behind the logo
    c.fillStyle = background;
    c.fillRect(0, 0, SIDE, SIDE);
    // Browsers that can't write WebP give a PNG instead.
    return canvas.toDataURL("image/webp", 0.9).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Saves as soon as a picture is picked.
export function LogoPicker({ isLabelHidden }: { isLabelHidden?: boolean }) {
  const { me, refreshMe } = useSession();
  const { run, notify } = useUi();
  const [busy, setBusy] = useState(false);
  const hasLogo = !!me.shop.logo_url;
  const upload = async (file: File) => {
    setBusy(true);
    await run(async () => {
      await api("/shop/logo", { method: "PUT", body: { data: await squareLogo(file) } });
      await refreshMe();
      notify("Logo saved");
    });
    setBusy(false);
  };
  return (
    <HStack gap={4} vAlign="center">
      <ShopLogo size={72} />
      <StackItem size="fill">
        <VStack gap={2} hAlign="stretch">
          <FileInput
            label="Shop logo" isLabelHidden={isLabelHidden} isOptional={!isLabelHidden} accept="image/*" isLoading={busy} width="100%"
            placeholder={hasLogo ? "Choose another picture" : "Choose a picture, or drop it here"}
            mode={hasLogo ? "input" : "dropzone"} value={null}
            onChange={(f) => { const file = Array.isArray(f) ? f[0] : f; if (file) void upload(file); }}
          />
          {hasLogo && (
            <HStack>
              <ActionButton label="Remove logo" size="sm" variant="ghost" action={async () => (await api("/shop/logo", { method: "DELETE" }), await refreshMe())} />
            </HStack>
          )}
        </VStack>
      </StackItem>
    </HStack>
  );
}
