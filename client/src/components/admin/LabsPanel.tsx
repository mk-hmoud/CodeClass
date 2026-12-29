import { useState } from "react";
import { FlaskConical, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AdminPanel, { AdminTable } from "./AdminPanel";
import { keys, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { formatDateTime } from "@/lib/dates";
import { LabAccess, LabLimit, saveLabLimit } from "@/services/AdminService";

/** Where the labs are, for assignments that students may only do there. */
const LabsPanel = ({ access }: { access: LabAccess | undefined }) => {
  const reload = useReload();
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const { networks = [], enforced = false, yourAddress = "", visits = [] } = access ?? {};

  const save = async (change: Partial<LabLimit>, done: string): Promise<boolean> => {
    setSaving(true);
    try {
      await saveLabLimit({ networks, enforced, ...change });
      await reload(keys.labAccess);
      toast.success(done);
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to save the lab settings"));
      return false;
    } finally {
      setSaving(false);
    }
  };
  const add = (network: string) => save({ networks: [...networks, network] }, `${network} now counts as a lab`);

  return (
    <AdminPanel icon={FlaskConical} title="Lab access" description="Teachers can limit an assignment to the labs. Here you say which internet addresses are the labs." loading={!access}>
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 border rounded-xl">
          <div>
            <h3 className="font-medium text-lg mb-1">The limit is {enforced ? "on" : "off"}</h3>
            <p className="text-muted-foreground text-sm">
              {enforced
                ? "Students outside these addresses cannot open, run or submit labs-only assignments. If a lab is refused by mistake, turn this off."
                : "Nobody is refused yet. Visits to labs-only assignments are only recorded below, so you can check the addresses first."}
            </p>
          </div>
          <Button
            variant={enforced ? "destructive" : "default"}
            disabled={saving || (!enforced && networks.length === 0)}
            onClick={() => save({ enforced: !enforced }, `The lab limit is ${enforced ? "off" : "on"}`)}
          >
            Turn {enforced ? "off" : "on"}
          </Button>
        </div>

        <section className="space-y-3">
          <h3 className="font-medium text-lg">Lab addresses</h3>
          {networks.length === 0 && <p className="text-sm text-muted-foreground">None yet. Add at least one before you turn the limit on.</p>}
          <ul className="flex flex-wrap gap-2">
            {networks.map((network) => (
              <li key={network} className="flex items-center gap-1 rounded-md border pl-3 pr-1 py-1 text-sm font-mono">
                {network}
                <Button
                  variant="ghost" size="icon" className="h-7 w-7" aria-label={`Remove ${network}`} disabled={saving}
                  onClick={() => save({ networks: networks.filter((n) => n !== network) }, `${network} no longer counts as a lab`)}
                >
                  <X size={14} />
                </Button>
              </li>
            ))}
          </ul>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (e) => { e.preventDefault(); if (await add(address.trim())) setAddress(""); }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="lab-address">Address or range</Label>
              <Input id="lab-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="203.0.113.7 or 203.0.113.0/24" className="w-72 font-mono" />
            </div>
            <Button type="submit" variant="outline" disabled={saving || !address.trim()}>Add</Button>
          </form>
          <p className="text-sm text-muted-foreground">
            You are at <span className="font-mono text-foreground">{yourAddress}</span> now. An address belongs to a network, not to one
            computer: if the campus Wi-Fi has the same one, laptops there count as the labs too.
          </p>
        </section>

        <section className="space-y-3">
          <h3 className="font-medium text-lg">Where students opened labs-only assignments</h3>
          {visits.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing in the last 90 days.</p>
          ) : (
            <AdminTable columns={["Address", "Students", "Last visit", "Counts as"]}>
              {visits.map((visit) => (
                <tr key={visit.address}>
                  <td className="px-4 py-3 font-mono">{visit.address}</td>
                  <td className="px-4 py-3">{visit.students}</td>
                  <td className="px-4 py-3">{formatDateTime(visit.lastSeen)}</td>
                  <td className="px-4 py-3">{visit.inLabs ? "Lab" : "Outside"}</td>
                  <td className="px-4 py-3 text-right">
                    {!visit.inLabs && (
                      <Button variant="outline" size="sm" disabled={saving} aria-label={`Add ${visit.address} as a lab`} onClick={() => add(visit.address)}>Add as lab</Button>
                    )}
                  </td>
                </tr>
              ))}
            </AdminTable>
          )}
        </section>
      </div>
    </AdminPanel>
  );
};

export default LabsPanel;
