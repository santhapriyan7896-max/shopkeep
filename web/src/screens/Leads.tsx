import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Link } from "@astryxdesign/core/Link";
import { Selector } from "@astryxdesign/core/Selector";
import { pixel } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { SpotArt } from "../lib/art";
import { api, type Lead } from "../lib/api";
import { useLoad, useSession, useUi } from "../lib/app";
import { ago } from "../lib/format";
import { atLeast, ListPanel, Loaded, Page, Records, TwoLines } from "../lib/parts";

const STATUSES = [["new", "New"], ["contacted", "Contacted"], ["won", "Won"], ["lost", "Lost"]].map(([value, label]) => ({ value, label }));

export function Leads() {
  const { me, refresh } = useSession();
  const { run, notify } = useUi();
  const leads = useLoad(async () => (await api<{ leads: Lead[] }>("/leads")).leads);
  const isOn = !!me.shop.settings.bulk_orders;
  const setStatus = (l: Lead, status: string) => run(async () => (await api(`/leads/${l.id}`, { method: "POST", body: { status } }), notify("Saved"), refresh()));
  return (
    <Page title="Enquiries" sub="Bulk and custom orders the assistant collected for you.">
      <ListPanel><Loaded from={leads}>
        {(list) => (
          <Records
            data={list}
            empty={
              isOn ? <EmptyState icon={<SpotArt name="enquiries" />} title="No enquiries yet" /> : (
                <EmptyState
                  icon={<SpotArt name="enquiries" />}
                  title="Bulk and custom orders are off"
                  description="Describe what you offer and the assistant will collect enquiries."
                  actions={<Button label="Open Answers & policies" href="#settings/knowledge" />}
                />
              )
            }
            columns={[
              { key: "summary", header: "Enquiry", width: atLeast(180), renderCell: ({ data: d, created_at }) => <TwoLines top={d.summary} sub={`${d.quantity ? d.quantity + " pcs · " : ""}by ${d.deadline || "—"} · ${ago(created_at)}`} /> },
              { key: "details", header: "Details", width: atLeast(180), renderCell: ({ data: d }) => <Text>{d.details}</Text> },
              {
                key: "contact", header: "Contact", width: atLeast(140),
                renderCell: (l) => (
                  <VStack gap={0.5}>
                    <TwoLines top={l.data.contact_name} sub={l.data.phone} />
                    {l.conversation_id && <Link href={`#inbox/${l.conversation_id}`}>Open chat</Link>}
                  </VStack>
                ),
              },
              { key: "status", header: "Status", width: pixel(160), renderCell: (l) => <Selector label={`Status of ${l.data.summary}`} isLabelHidden size="sm" options={STATUSES} value={l.status} onChange={(v) => v && setStatus(l, v)} width="100%" /> },
            ]}
          />
        )}
      </Loaded></ListPanel>
    </Page>
  );
}
