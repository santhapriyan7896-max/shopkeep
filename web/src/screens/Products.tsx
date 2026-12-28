import { useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Selector } from "@astryxdesign/core/Selector";
import { pixel } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Token } from "@astryxdesign/core/Token";
import { Folder, Plus, Search } from "lucide-react";
import { productsToCsv } from "../../../app/sheet.js";
import { SpotArt } from "../lib/art";
import { api, type Product } from "../lib/api";
import { useLoad, useSession, useUi } from "../lib/app";
import { downloadCsv, num, rupees, sortSizes } from "../lib/format";
import { atLeast, ListPanel, Loaded, Page, RecordName, Records, Status } from "../lib/parts";
import { photoUrl } from "../lib/photos";
import { ImportDialog, ProductDialog } from "../lib/products";

const priceText = (p: Product) => {
  const e = Object.entries(p.prices);
  return e.map(([k, v]) => (e.length > 1 ? `${k} ${rupees(v)}` : rupees(v))).join(" · ");
};
const isLow = (p: Product) => p.active && Object.values(p.sizes).some((left) => left <= 2);

// Each category keeps its own tag colour.
const TAG_COLORS = ["blue", "green", "yellow", "purple", "teal", "orange", "pink", "cyan"] as const;
const tagColor = (category: string, all: string[]) => TAG_COLORS[all.indexOf(category) % TAG_COLORS.length];

export function Products() {
  const { me, refresh } = useSession();
  const { run, notify } = useUi();
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [isImporting, setImporting] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const products = useLoad(async () => (await api<{ products: Product[] }>("/products")).products);
  const list = products.data ?? [];
  const categories = [...new Set(list.map((p) => p.category || "").filter(Boolean))].sort();
  const words = query.trim().toLowerCase();
  const shown = list.filter((p) => (!category || p.category === category) && (!words || [p.name, p.category, p.description, ...p.keywords].join(" ").toLowerCase().includes(words)));
  const low = list.filter(isLow).length;
  const hasPhotos = list.some((p) => p.photos.length > 0);

  const setActive = (p: Product, active: boolean) => run(async () => {
    await api(`/products/${p.id}`, { method: "PUT", body: { ...p, active } });
    notify(active ? "Customers can see it" : "Hidden from customers");
    refresh();
  });

  return (
    <Page
      title="Products"
      sub="What the assistant can sell, with prices and sizes."
      actions={
        <>
          {list.length > 0 && <Button label="Download sheet" onClick={() => downloadCsv(`${me.shop.name} products.csv`, productsToCsv(list))} />}
          <Button label="Import from sheet" onClick={() => setImporting(true)} isDisabled={!products.data} />
          <Button label="Add product" variant="primary" icon={<Icon icon={Plus} size="sm" />} onClick={() => setEditing("new")} />
        </>
      }
    >
      <ListPanel
        toolbar={list.length > 0 && (
          <HStack gap={2} vAlign="center" wrap="wrap">
            <TextInput label="Search products" isLabelHidden placeholder="Search products" startIcon={<Icon icon={Search} size="sm" />} value={query} onChange={setQuery} width="18rem" />
            {categories.length > 0 && <Selector label="Category" isLabelHidden placeholder="Categories" startIcon={<Icon icon={Folder} size="sm" />} options={categories} value={category} onChange={setCategory} hasClear />}
          </HStack>
        )}
      >
        {low > 0 && <Banner status="warning" title={low === 1 ? "1 product is running low" : `${num(low)} products are running low`} />}
        <Loaded from={products}>
          {() => (
            <Records
              data={shown}
              empty={
                list.length
                  ? <EmptyState icon={<SpotArt name="search" />} title="No matching products" description="Try another word or category." />
                  : <EmptyState icon={<SpotArt name="products" />} title="No products yet" description="Add what you sell, with prices and stock per size. The assistant only ever quotes what's here." />
              }
              columns={[
                { key: "name", header: "Product", width: atLeast(200), renderCell: (p) => (
                  <HStack gap={3} vAlign="center">
                    {hasPhotos && <Avatar shape="rounded" size={40} name={p.name} alt="" tooltip={false} src={p.photos[0] && photoUrl(p.photos[0])} />}
                    <RecordName name={p.name} label={`Edit ${p.name}`} sub={p.description} onClick={() => setEditing(p)} />
                  </HStack>
                ) },
                { key: "prices", header: "Price", width: atLeast(120), renderCell: (p) => <Text hasTabularNumbers>{priceText(p)}</Text> },
                {
                  key: "sizes", header: "Sizes and stock", width: atLeast(190),
                  renderCell: (p) => Object.keys(p.sizes).length ? (
                    <HStack gap={1} wrap="wrap">
                      {sortSizes(p.sizes).map(([k, v]) => <Token key={k} size="sm" label={v === 0 ? `${k} · sold out` : `${k} · ${v}`} color={v === 0 ? "red" : v <= 2 ? "orange" : "default"} />)}
                    </HStack>
                  ) : <Text color="secondary">No sizes</Text>,
                },
                { key: "category", header: "Category", width: atLeast(110), renderCell: (p) => p.category ? <Badge label={p.category} variant={tagColor(p.category, categories)} /> : <Text color="secondary">–</Text> },
                { key: "active", header: "Customers", width: pixel(110), renderCell: (p) => <Status variant={p.active ? "success" : "neutral"} label={p.active ? "Shown" : "Hidden"} /> },
                {
                  key: "id", header: "", width: pixel(64), align: "end",
                  renderCell: (p) => (
                    <MoreMenu
                      label={`Actions for ${p.name}`}
                      size="sm"
                      alignment="end"
                      items={[
                        { label: "Edit", onClick: () => setEditing(p) },
                        { label: p.active ? "Hide from customers" : "Show to customers", onClick: () => void setActive(p, !p.active) },
                      ]}
                    />
                  ),
                },
              ]}
            />
          )}
        </Loaded>
      </ListPanel>
      <ProductDialog product={editing} onClose={() => setEditing(null)} />
      <ImportDialog isOpen={isImporting} onClose={() => setImporting(false)} current={list} />
    </Page>
  );
}
