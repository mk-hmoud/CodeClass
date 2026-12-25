import { useState } from "react";
import { Settings } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import AdminPanel from "./AdminPanel";
import { keys, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { setMaintenanceStatus } from "@/services/AdminService";

const MaintenancePanel = ({ enabled }: { enabled: boolean }) => {
  const reload = useReload();
  const [updating, setUpdating] = useState(false);

  const handleToggle = async () => {
    setUpdating(true);
    try {
      const nowEnabled = await setMaintenanceStatus(!enabled);
      await reload(keys.maintenance);
      toast.success(`Maintenance mode ${nowEnabled ? "enabled" : "disabled"}`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to change maintenance mode"));
    }
    setUpdating(false);
  };

  return (
    <AdminPanel icon={Settings} title="Maintenance Mode" description="Enable maintenance mode to prevent non-admins from logging in.">
      <div className="flex items-center justify-between p-6 border rounded-xl">
        <div>
          <h3 className="font-medium text-lg mb-1">System Maintenance</h3>
          <p className="text-muted-foreground text-sm">When enabled, students and instructors will see a maintenance page.</p>
        </div>
        <Button variant={enabled ? "destructive" : "default"} onClick={handleToggle} disabled={updating}>
          {updating ? "Updating…" : enabled ? "Disable Maintenance" : "Enable Maintenance"}
        </Button>
      </div>
    </AdminPanel>
  );
};

export default MaintenancePanel;
