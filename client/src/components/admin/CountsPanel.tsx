import { BarChart } from "lucide-react";
import AdminPanel from "./AdminPanel";
import { cn } from "@/lib/utils";
import { PlatformCounts } from "@/services/AdminService";

const Count = ({ label, value, className }: { label: string; value?: number; className?: string }) => (
  <div className="p-6 border rounded-xl bg-card">
    <p className="text-sm text-muted-foreground mb-1">{label}</p>
    <p className={cn("text-3xl font-bold", className)}>{value}</p>
  </div>
);

const CountsPanel = ({ counts, loading }: { counts?: PlatformCounts; loading: boolean }) => (
  <AdminPanel icon={BarChart} title="Platform Analytics" description="High-level system statistics." loading={loading || !counts}>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <Count label="Total Users" value={counts?.totalUsers} />
      <Count label="Total Classrooms" value={counts?.totalClassrooms} />
      <Count label="Active Classrooms" value={counts?.activeClassrooms} className="text-primary" />
      <Count label="Total Submissions" value={counts?.totalSubmissions} />
    </div>
  </AdminPanel>
);

export default CountsPanel;
