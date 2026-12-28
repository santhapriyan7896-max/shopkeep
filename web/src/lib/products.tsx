// The add/edit and import windows, used by Products and by shop setup.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { FileInput } from "@astryxdesign/core/FileInput";
import { HStack } from "@astryxdesign/core/HStack";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Icon } from "@astryxdesign/core/Icon";
import { Layout, LayoutContent, LayoutFooter } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { StackItem } from "@astryxdesign/core/Stack";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Thumbnail } from "@astryxdesign/core/Thumbnail";
import { VStack } from "@astryxdesign/core/VStack";
import { Minus, Plus } from "lucide-react";
import { parseTable, productsToCsv, rowsToProducts, TEMPLATE_ROWS } from "../../../app/sheet.js";
import { api, type Product } from "./api";
import { useSession, useUi } from "./app";
import { downloadCsv, sortSizes } from "./format";
import { ActionButton } from "./parts";
import { MAX_PHOTOS, photoUrl, shrinkPhoto, toBase64 } from "./photos";

type Row = { id: number; key: string; value: string };
let nextId = 0;
const toRows = (pairs: [string, number | string][]): Row[] => pairs.map(([key, value]) => ({ id: nextId++, key, value: String(value) }));
const toObject = (rows: Row[]) => Object.fromEntries(rows.map((r) => [r.key.trim(), r.value]).filter(([k]) => k));

function PairRows({ rows, onChange, keyLabel, valueLabel }: { rows: Row[]; onChange: (r: Row[]) => void; keyLabel: string; valueLabel: string }) {
  const edit = (id: number, patch: Partial<Row>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return rows.map((r) => (
    <HStack key={r.id} gap={2} vAlign="center">
      <TextInput label={keyLabel} isLabelHidden placeholder={keyLabel} value={r.key} onChange={(key) => edit(r.id, { key })} width="100%" />
      <TextInput label={`${valueLabel} for ${r.key || "this row"}`} isLabelHidden placeholder={valueLabel} inputMode="numeric" value={r.value} onChange={(v) => edit(r.id, { value: digits(v) })} width="100%" />
      <IconButton label={`Remove ${r.key || "row"}`} variant="ghost" icon={<Icon icon="close" />} onClick={() => onChange(rows.filter((x) => x.id !== r.id))} />
    </HStack>
  ));
}

const digits = (v: string) => v.replace(/[^\d.]/g, "");
const wholeNumber = (v: string) => v.replace(/\D/g, "").slice(0, 6);
const SIZE_SET = ["S", "M", "L", "XL", "XXL"];

// Something only some products need: a switch, and its fields once it's on.
function Extra({ label, description, isOn, onChange, children }: { label: string; description: string; isOn: boolean; onChange: (on: boolean) => void; children?: ReactNode }) {
  return (
    <VStack gap={3}>
      <Switch label={label} description={description} labelPosition="start" labelSpacing="spread" width="100%" value={isOn} onChange={onChange} />
      {isOn && children}
    </VStack>
  );
}

// What's wrong with the filled-in rows, in words, or "" if nothing is.
function rowsProblem(rows: Row[], { what, amount, min }: { what: string; amount: string; min: number }) {
  const used = rows.filter((x) => x.key.trim() || x.value);
  if (!used.length) return `Add at least one ${what}, or turn this off.`;
  if (used.some((x) => !x.key.trim())) return `Every ${what} needs a name.`;
  const bad = used.find((x) => x.value === "" || !(Number(x.value) >= min));
  if (bad) return `Add the ${amount} for ${bad.key.trim()}.`;
  const names = used.map((x) => x.key.trim().toLowerCase());
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  return twice ? `${twice} is there twice.` : "";
}

// `id`: already on the server. `blob`: picked here, uploaded when the product is saved.
type Photo = { url: string; id?: string; blob?: Blob };

function PhotoPicker({ photos, onChange }: { photos: Photo[]; onChange: (change: (old: Photo[]) => Photo[]) => void }) {
  const [problem, setProblem] = useState("");
  const [isBusy, setBusy] = useState(false);
  const room = MAX_PHOTOS - photos.length;
  const add = async (picked: File | File[] | null) => {
    const files = picked ? [picked].flat() : [];
    if (!files.length) return;
    setBusy(true);
    let trouble = files.length > room ? `Only ${MAX_PHOTOS} photos fit, so the rest were left out.` : "";
    const added: Photo[] = [];
    for (const file of files.slice(0, room)) {
      try {
        const blob = await shrinkPhoto(file);
        added.push({ blob, url: URL.createObjectURL(blob) });
      } catch (e) {
        trouble = (e as Error).message;
      }
    }
    onChange((old) => [...old, ...added]);
    setProblem(trouble);
    setBusy(false);
  };
  return (
    <VStack gap={2}>
      <FileInput
        label="Photos"
        description={`Your assistant sends these when customers ask. Up to ${MAX_PHOTOS}, best one first.`}
        placeholder={room > 0 ? "Add photos" : "No room for more photos"}
        accept="image/*"
        isMultiple
        value={[]}
        onChange={(files) => void add(files)}
        isLoading={isBusy}
        isDisabled={room <= 0}
        status={problem ? { type: "warning", message: problem } : undefined}
        statusVariant="detached"
        width="100%"
      />
      {photos.length > 0 && (
        <HStack gap={2} wrap="wrap">
          {photos.map((photo, i) => (
            <Thumbnail key={photo.url} src={photo.url} alt={`Photo ${i + 1}`} label={`Photo ${i + 1}`} showRemoveOn="always" onRemove={() => { setProblem(""); onChange((old) => old.filter((x) => x.url !== photo.url)); }} />
          ))}
        </HStack>
      )}
    </VStack>
  );
}

// Saves changes to a product that is already there. It tells the server which stock was on screen,
// so orders that came in meanwhile still count.
export const updateProduct = (p: Product, patch: object) =>
  api<{ product: Product }>(`/products/${p.id}`, { method: "PUT", body: { ...p, ...patch, seen: { sizes: p.sizes, stock: p.stock } } });

// Just the stock of one product, for when new pieces arrive or something sells in the shop.
export function StockDialog({ product, onClose }: { product: Product | null; onClose: () => void }) {
  return (
    <Dialog isOpen={!!product} onOpenChange={(o) => !o && onClose()} purpose="form" width="26rem" maxHeight="90dvh">
      {product && <StockForm product={product} onClose={onClose} />}
    </Dialog>
  );
}

function StockForm({ product: p, onClose }: { product: Product; onClose: () => void }) {
  const { refresh } = useSession();
  const { notify } = useUi();
  const [error, setError] = useState("");
  const [rows, setRows] = useState(() => {
    const sizes = sortSizes(p.sizes);
    return sizes.length ? toRows(sizes) : toRows([["", p.stock ?? ""]]);
  });
  const hasSizes = rows[0].key !== "";
  const set = (id: number, value: string) => setRows((old) => old.map((r) => (r.id === id ? { ...r, value } : r)));
  const save = async () => {
    const empty = rows.find((r) => r.value === "");
    if (empty) return setError(hasSizes ? `Add how many are left in ${empty.key}, or 0 if it's sold out.` : "Add how many are left, or 0 if it's sold out.");
    try {
      await updateProduct(p, hasSizes ? { sizes: toObject(rows) } : { stock: rows[0].value });
    } catch (e) {
      return setError((e as Error).message);
    }
    notify("Stock updated");
    onClose();
    refresh();
  };
  return (
    <Layout
      header={<DialogHeader title="Update stock" onOpenChange={onClose} />}
      content={
        <LayoutContent>
          <VStack gap={3}>
            <HStack gap={3} vAlign="center">
              {p.photos.length > 0 && <Avatar shape="rounded" size={64} name={p.name} alt="" tooltip={false} src={photoUrl(p.photos[0])} />}
              <StackItem size="fill">
                <VStack gap={0.5}>
                  <Text weight="bold">{p.name}</Text>
                  <Text type="supporting" color="secondary">How many are left now. Orders in Shopkeep are taken off for you.</Text>
                </VStack>
              </StackItem>
            </HStack>
            {rows.map((r) => {
              const of = r.key ? ` in ${r.key}` : "";
              return (
                <HStack key={r.id} gap={2} vAlign="center">
                  <StackItem size="fill"><Text weight="semibold">{r.key || "In stock"}</Text></StackItem>
                  <IconButton label={`One less${of}`} icon={<Icon icon={Minus} size="sm" />} isDisabled={!Number(r.value)} onClick={() => set(r.id, String(Number(r.value) - 1))} />
                  <TextInput label={`How many left${of}`} isLabelHidden inputMode="numeric" placeholder="0" value={r.value} onChange={(v) => set(r.id, wholeNumber(v))} width="6rem" />
                  <IconButton label={`One more${of}`} icon={<Icon icon={Plus} size="sm" />} onClick={() => set(r.id, String(Number(r.value) + 1))} />
                </HStack>
              );
            })}
          </VStack>
        </LayoutContent>
      }
      footer={
        <LayoutFooter hasDivider>
          <VStack gap={2}>
            {error && <Banner status="error" title={error} />}
            <HStack gap={2} hAlign="end" wrap="wrap">
              <Button label="Cancel" onClick={onClose} />
              <ActionButton label="Save" variant="primary" action={save} />
            </HStack>
          </VStack>
        </LayoutFooter>
      }
    />
  );
}

// `product`: the one to edit, "new" to add one, or null when closed.
export function ProductDialog({ product, onClose }: { product: Product | "new" | null; onClose: () => void }) {
  return (
    <Dialog isOpen={!!product} onOpenChange={(o) => !o && onClose()} purpose="form" width="40rem" maxHeight="90dvh">
      {product && <ProductForm product={product === "new" ? null : product} onClose={onClose} />}
    </Dialog>
  );
}

function ProductForm({ product: p, onClose }: { product: Product | null; onClose: () => void }) {
  const { refresh } = useSession();
  const { notify, confirm } = useUi();
  const [error, setError] = useState("");
  const [f, setF] = useState({
    name: p?.name ?? "", category: p?.category ?? "", description: p?.description ?? "",
    personalization_price: String(p?.personalization_price ?? ""),
    keywords: (p?.keywords ?? []).join(", "), post_urls: (p?.post_urls ?? []).join("\n"),
  });
  const [isActive, setActive] = useState(p ? p.active : true);
  const oldPrices = Object.entries(p?.prices ?? {});
  const [price, setPrice] = useState(String(oldPrices[0]?.[1] || "")); // 0 was never a real price, so ask again
  const [prices, setPrices] = useState(() => toRows(oldPrices));
  const [stock, setStock] = useState(String(p?.stock ?? ""));
  const [sizes, setSizes] = useState(() => toRows(p ? sortSizes(p.sizes) : []));
  // Which extras are on. Switching one off keeps what was typed until the form is saved.
  const [on, setOn] = useState({
    versions: oldPrices.length > 1 || (oldPrices.length === 1 && oldPrices[0][0] !== "standard"),
    sizes: sizes.length > 0,
    personal: p?.personalization_price != null,
    more: !!(p?.category || p?.keywords.length || p?.post_urls.length),
  });
  const [wrong, setWrong] = useState<{ name?: string; price?: string; versions?: string; sizes?: string; personal?: string }>({});
  const form = useRef<HTMLDivElement>(null);
  // After a Save that found problems, once they're on screen: bring the first one into view.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (tries) form.current?.querySelector('[aria-invalid="true"], [data-problem]')?.scrollIntoView({ block: "center" });
  }, [tries]);
  const toggle = (k: keyof typeof on) => (value: boolean) => {
    setOn((old) => ({ ...old, [k]: value }));
    setWrong((old) => ({ ...old, [k]: undefined }));
    if (k === "versions" && value && !prices.some((x) => x.key.trim() && x.key !== "standard")) setPrices(toRows([["", price], ["", ""]]));
    if (k === "versions" && !value) setPrice(price || prices.find((x) => x.value)?.value || "");
    if (k === "sizes" && value && !sizes.length) setSizes(toRows([["", ""]]));
  };
  const status = (message?: string) => (message ? { type: "error" as const, message } : undefined);
  const [photos, setPhotos] = useState<Photo[]>(() => (p?.photos ?? []).map((id) => ({ id, url: photoUrl(id) })));
  // What the server has so far, so pressing Save again after a failed upload carries on instead of adding a second product.
  const saved = useRef({ id: p?.id, photos: p?.photos ?? [], seen: p && { sizes: p.sizes, stock: p.stock } });
  const field = (k: keyof typeof f) => ({ value: f[k], onChange: (v: string) => setF((old) => ({ ...old, [k]: v })), width: "100%" });

  const save = async () => {
    setError("");
    const found = {
      name: f.name.trim() ? "" : "Give the product a name.",
      price: on.versions || Number(price) > 0 ? "" : "Add a price above 0.",
      versions: on.versions ? rowsProblem(prices, { what: "version", amount: "price", min: 1 }) : "",
      sizes: on.sizes ? rowsProblem(sizes, { what: "size", amount: "stock", min: 0 }) : "",
      personal: on.personal && f.personalization_price === "" ? "Add the extra price, or 0 if it's free." : "",
    };
    setWrong(found);
    if (Object.values(found).some(Boolean)) return setTries((n) => n + 1);
    const body = {
      ...f, active: isActive,
      personalization_price: on.personal ? f.personalization_price : "",
      prices: on.versions ? toObject(prices) : { standard: price },
      sizes: on.sizes ? toObject(sizes) : {},
      stock: on.sizes ? "" : stock,
      ...(on.more ? {} : { category: "", keywords: "", post_urls: "" }),
    };
    try {
      const now = saved.current;
      const { product } = await api<{ product: Product }>(now.id ? `/products/${now.id}` : "/products", { method: now.id ? "PUT" : "POST", body: { ...body, seen: now.seen } });
      now.id = product.id;
      now.seen = { sizes: product.sizes, stock: product.stock };
      for (const id of now.photos.filter((x) => !photos.some((photo) => photo.id === x))) {
        await api(`/products/${now.id}/photos/${id}`, { method: "DELETE" });
        now.photos = now.photos.filter((x) => x !== id);
      }
      for (const photo of photos) {
        if (photo.id || !photo.blob) continue;
        photo.id = (await api<{ photo: string }>(`/products/${now.id}/photos`, { method: "POST", body: { data: await toBase64(photo.blob) } })).photo;
        now.photos = [...now.photos, photo.id];
      }
    } catch (e) {
      return setError((e as Error).message);
    }
    notify("Saved");
    onClose();
    refresh();
  };
  const remove = async () => {
    if (!(await confirm({ title: "Delete this product?", text: "Orders already placed keep their details.", action: "Delete", isDanger: true }))) return;
    await api(`/products/${p!.id}`, { method: "DELETE" });
    onClose();
    refresh();
  };

  return (
    <Layout
      header={<DialogHeader title={p ? "Edit product" : "Add product"} onOpenChange={onClose} />}
      content={
        <LayoutContent>
          <VStack gap={5} ref={form}>
            <VStack gap={4}>
              <TextInput label="Name" isRequired placeholder="e.g. Ferrari F1 Jersey 2026" hasAutoFocus={!p} status={status(wrong.name)} {...field("name")} />
              {!on.versions && <TextInput label="Price (₹)" isRequired placeholder="e.g. 599" inputMode="numeric" status={status(wrong.price)} value={price} onChange={(v) => setPrice(digits(v))} width="100%" />}
              {!on.sizes && <TextInput label="How many in stock" isOptional description="Orders are taken off, and at 0 the assistant says it's sold out. Leave it empty if you don't count this product." placeholder="e.g. 20" inputMode="numeric" value={stock} onChange={(v) => setStock(wholeNumber(v))} width="100%" />}
              <PhotoPicker photos={photos} onChange={setPhotos} />
              <TextArea label="Description" isOptional rows={2} placeholder="Material, fit, what's included…" {...field("description")} />
            </VStack>
            <Divider />
            <VStack gap={5}>
              <Text type="supporting" color="secondary">Turn on only what this product needs.</Text>
              <Extra label="Sizes and stock" description="Track how many are left in each size." isOn={on.sizes} onChange={toggle("sizes")}>
                <PairRows rows={sizes} onChange={setSizes} keyLabel="Size, e.g. M" valueLabel="How many left" />
                {wrong.sizes && <VStack data-problem><Banner status="error" title={wrong.sizes} /></VStack>}
                <HStack gap={2} wrap="wrap">
                  <Button label="Add a size" size="sm" onClick={() => setSizes([...sizes, ...toRows([["", ""]])])} />
                  {!sizes.some((x) => x.key.trim()) && <Button label="Use S to XXL" size="sm" onClick={() => setSizes(toRows(SIZE_SET.map((x) => [x, ""])))} />}
                </HStack>
              </Extra>
              <Extra label="More than one price" description="For versions, like fan and player." isOn={on.versions} onChange={toggle("versions")}>
                <PairRows rows={prices} onChange={setPrices} keyLabel="Version, e.g. fan" valueLabel="Price in ₹" />
                {wrong.versions && <VStack data-problem><Banner status="error" title={wrong.versions} /></VStack>}
                <HStack><Button label="Add a version" size="sm" onClick={() => setPrices([...prices, ...toRows([["", ""]])])} /></HStack>
              </Extra>
              <Extra label="Personalisation" description="Print a name, number or text on it." isOn={on.personal} onChange={toggle("personal")}>
                <TextInput label="Extra price (₹)" description="Added to the product's price. Use 0 if it's free." placeholder="e.g. 150" inputMode="numeric" status={status(wrong.personal)} value={f.personalization_price} onChange={(v) => setF((old) => ({ ...old, personalization_price: digits(v) }))} width="100%" />
              </Extra>
              <Extra label="Help the assistant recognise it" description="Category, other names and Instagram posts." isOn={on.more} onChange={toggle("more")}>
                <TextInput label="Category" placeholder="e.g. F1 jerseys" {...field("category")} />
                <TextInput label="Other words customers use" placeholder="e.g. scuderia, leclerc, red jersey" {...field("keywords")} />
                <TextArea label="Instagram post links" rows={2} description="One per line. When a customer shares one of these posts, the assistant knows which product it is." {...field("post_urls")} />
              </Extra>
            </VStack>
            <Divider />
            <Switch label="Show to customers" description="Turn off to hide it without deleting it." labelPosition="start" labelSpacing="spread" width="100%" value={isActive} onChange={setActive} />
          </VStack>
        </LayoutContent>
      }
      footer={
        <LayoutFooter hasDivider>
          <VStack gap={2}>
            {error && <Banner status="error" title={error} />}
            <HStack gap={2} hAlign="end" wrap="wrap">
              {p && <ActionButton label="Delete" variant="destructive" action={remove} />}
              <Button label="Cancel" onClick={onClose} />
              <ActionButton label="Save" variant="primary" action={save} />
            </HStack>
          </VStack>
        </LayoutFooter>
      }
    />
  );
}

export function ImportDialog({ isOpen, onClose, current }: { isOpen: boolean; onClose: () => void; current: Product[] }) {
  return (
    <Dialog isOpen={isOpen} onOpenChange={(o) => !o && onClose()} purpose="form" width="40rem" maxHeight="90dvh">
      {isOpen && <ImportForm onClose={onClose} current={current} />}
    </Dialog>
  );
}

function ImportForm({ onClose, current }: { onClose: () => void; current: Product[] }) {
  const { refresh } = useSession();
  const { notify } = useUi();
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    let live = true;
    file?.text().then((t) => live && setText(t));
    return () => void (live = false);
  }, [file]);

  const { products, problems } = text.trim() ? (rowsToProducts(parseTable(text)) as { products: { name: string }[]; problems: string[] }) : { products: [], problems: [] };
  const known = new Set(current.map((p) => p.name.trim().toLowerCase()));
  const fresh = products.filter((p) => !known.has(p.name.trim().toLowerCase())).length;

  return (
    <Layout
      header={<DialogHeader title="Import products from a sheet" onOpenChange={onClose} />}
      content={
        <LayoutContent>
          <VStack gap={4}>
            <Text>
              One product per row, with a heading row. The columns <Text weight="semibold">name</Text> and <Text weight="semibold">price</Text> are needed. You can also add category, sizes, description, other words, personalisation price, instagram posts and show.
            </Text>
            <Text>Write prices like <Text type="code">599</Text> or <Text type="code">fan 599; player 899</Text>, and sizes with stock like <Text type="code">S 5; M 3; L 0</Text>. Without sizes, write just the stock, like <Text type="code">12</Text>.</Text>
            <HStack><Button label="Download a sample sheet" size="sm" onClick={() => downloadCsv("shopkeep-products-sample.csv", productsToCsv(TEMPLATE_ROWS))} /></HStack>
            <FileInput
              label="Choose a .csv file"
              description="Google Sheets: File → Download → Comma-separated values. Excel: File → Save as → CSV."
              accept=".csv,.tsv,.txt,text/csv"
              value={file}
              onChange={(f) => setFile(Array.isArray(f) ? f[0] : f)}
              width="100%"
            />
            <TextArea label="Or paste the cells here" description="Select the cells in your sheet, with the heading row, and copy them." rows={5} value={text} onChange={setText} width="100%" />
            {products.length > 0 && <Banner status="success" title={`${products.length} product${products.length === 1 ? "" : "s"} ready: ${fresh} new, ${products.length - fresh} to update (same name)`} />}
            {problems.length > 0 && (
              <Banner status="warning" title="Some rows can't be read" collapsible={false}>
                <List>
                  {problems.slice(0, 12).map((x, i) => <ListItem key={i} label={<Text>{x}</Text>} />)}
                  {problems.length > 12 && <ListItem label={`…and ${problems.length - 12} more`} />}
                </List>
              </Banner>
            )}
          </VStack>
        </LayoutContent>
      }
      footer={
        <LayoutFooter hasDivider>
          <HStack gap={2} hAlign="end" wrap="wrap">
            <Button label="Cancel" onClick={onClose} />
            <ActionButton
              label="Import"
              variant="primary"
              isDisabled={!products.length}
              action={async () => {
                const { added, updated } = await api<{ added: number; updated: number }>("/products/import", { method: "POST", body: { products } });
                notify(`Imported: ${added} added, ${updated} updated`);
                onClose();
                refresh();
              }}
            />
          </HStack>
        </LayoutFooter>
      }
    />
  );
}
