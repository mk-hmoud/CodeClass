import { Key, Trash2, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import AdminPanel, { AdminTable } from "./AdminPanel";
import { keys, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { cn } from "@/lib/utils";
import { adminChangeUserPassword, deleteUser, UserSummary } from "@/services/AdminService";

const roleColors = {
  admin: "bg-primary/10 text-primary",
  instructor: "bg-info/10 text-info",
  student: "bg-success/10 text-success",
};

const UsersPanel = ({ users, loading }: { users: UserSummary[]; loading: boolean }) => {
  const reload = useReload();

  const handleDelete = async ({ user_id, email }: UserSummary) => {
    if (!window.confirm(`Are you sure you want to delete user ${email}?`)) return;
    try {
      await deleteUser(user_id);
      toast.success(`User ${email} deleted successfully`);
      void reload(keys.admin);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to delete user"));
    }
  };

  const handleChangePassword = async ({ user_id, email }: UserSummary) => {
    const newPassword = window.prompt(`Enter a new password for ${email}:\n(Note: You cannot view their current password because it is securely hashed)`);
    if (!newPassword) return;
    try {
      await adminChangeUserPassword(user_id, newPassword);
      toast.success(`Password for ${email} has been changed.`);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to change the password"));
    }
  };

  return (
    <AdminPanel
      icon={UserCog}
      title="All Users"
      description="A list of all users currently registered on the platform."
      loading={loading}
      empty={users.length === 0 && "No users found."}
    >
      <AdminTable columns={["Name", "Email", "Role"]}>
        {users.map((user) => (
          <tr key={user.user_id} className="hover:bg-muted/50 transition-colors">
            <td className="px-4 py-3 font-medium">{(user.first_name || '') + ' ' + (user.last_name || '')}</td>
            <td className="px-4 py-3 text-muted-foreground">{user.email}</td>
            <td className="px-4 py-3">
              <span className={cn("inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium capitalize", roleColors[user.role])}>
                {user.role}
              </span>
            </td>
            <td className="px-4 py-3 text-right">
              {user.role !== 'admin' && (
                <div className="flex justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleChangePassword(user)}
                    className="h-8 w-8 text-info hover:text-info hover:bg-info/10"
                    title="Change password"
                    aria-label={`Change the password of ${user.email}`}
                  >
                    <Key size={16} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDelete(user)}
                    className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                    title="Delete user"
                    aria-label={`Delete ${user.email}`}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              )}
            </td>
          </tr>
        ))}
      </AdminTable>
    </AdminPanel>
  );
};

export default UsersPanel;
