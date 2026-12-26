import { LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  icon: LucideIcon;
  title: string;
  description: string;
  loading?: boolean;
  /** Shown instead of the content when there is nothing to list. */
  empty?: string | false;
  children: React.ReactNode;
}

/** The frame around each tab of the admin page. */
const AdminPanel = ({ icon: Icon, title, description, loading, empty, children }: Props) => (
  <Card>
    <CardHeader>
      <div className="flex items-center gap-2">
        <Icon className="text-primary" />
        <CardTitle>{title}</CardTitle>
      </div>
      <CardDescription>{description}</CardDescription>
    </CardHeader>
    <CardContent>
      {loading ? (
        <div className="flex justify-center p-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
        </div>
      ) : empty ? (
        <div className="text-center p-8 text-muted-foreground border rounded-lg bg-muted/20">{empty}</div>
      ) : (
        children
      )}
    </CardContent>
  </Card>
);

/** The table inside a panel; the last column holds the buttons. */
export const AdminTable = ({ columns, children }: { columns: string[]; children: React.ReactNode }) => (
  <div role="region" aria-label="Table" tabIndex={0} className="rounded-md border overflow-x-auto">
    <table className="w-full text-sm text-left">
      <thead className="bg-muted/50 text-muted-foreground">
        <tr>
          {columns.map((column) => <th key={column} className="px-4 py-3 font-medium">{column}</th>)}
          <th className="px-4 py-3 font-medium text-right">Actions</th>
        </tr>
      </thead>
      <tbody className="divide-y">{children}</tbody>
    </table>
  </div>
);

export default AdminPanel;
