import { useState } from "react";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { passwordMeetsAllRules } from "@/lib/passwordRules";
import { Key, Trash2, UserCog, Search } from "lucide-react";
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

const PasswordForm = ({ user, onClose }: { user: UserSummary; onClose: () => void }) => {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const allowed = passwordMeetsAllRules(password);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allowed) return;
    setSaving(true);
    try {
      await adminChangeUserPassword(user.user_id, password);
      toast.success(`Password for ${user.email} has been changed.`);
      onClose();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to change the password"));
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="admin-new-password">New password</Label>
        <PasswordInput
          id="admin-new-password"
          initiallyShown
          autoComplete="new-password"
          aria-describedby="admin-password-rules"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p id="admin-password-rules" className="text-xs text-muted-foreground">
          At least 8 characters, with a lowercase and an uppercase letter, a number and a special character.
        </p>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" disabled={saving || !allowed}>{saving ? "Changing…" : "Change password"}</Button>
      </DialogFooter>
    </form>
  );
};

const ROLES = ["all", "student", "instructor", "admin"] as const;

const UsersPanel = ({ users, loading }: { users: UserSummary[]; loading: boolean }) => {
  const reload = useReload();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<(typeof ROLES)[number]>("all");
  const [toDelete, setToDelete] = useState<UserSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [passwordOf, setPasswordOf] = useState<UserSummary | null>(null);

  const wanted = query.trim().toLowerCase();
  const found = users.filter((u) =>
    (role === "all" || u.role === role) &&
    `${u.first_name ?? ""} ${u.last_name ?? ""} ${u.email}`.toLowerCase().includes(wanted));

  const handleDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await deleteUser(toDelete.user_id);
      toast.success(`User ${toDelete.email} deleted`);
      setToDelete(null);
      void reload(keys.admin);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to delete user"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
    <AdminPanel
      icon={UserCog}
      title="All Users"
      description="A list of all users currently registered on the platform."
      loading={loading}
      empty={users.length === 0 && "No users found."}
    >
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input aria-label="Search users" placeholder="Name, email or student number…" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
        </div>
        <Select value={role} onValueChange={(value) => setRole(value as typeof role)}>
          <SelectTrigger aria-label="Role" className="sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All roles</SelectItem>
            <SelectItem value="student">Students</SelectItem>
            <SelectItem value="instructor">Instructors</SelectItem>
            <SelectItem value="admin">Admins</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <p role="status" className="mb-2 text-xs text-muted-foreground">{found.length} of {users.length} users</p>
      <AdminTable columns={["Name", "Email", "Role"]}>
        {found.map((user) => (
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
                    onClick={() => setPasswordOf(user)}
                    className="h-8 w-8 text-info hover:text-info hover:bg-info/10"
                    title="Change password"
                    aria-label={`Change the password of ${user.email}`}
                  >
                    <Key size={16} />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setToDelete(user)}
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
    <ConfirmDialog
      open={toDelete !== null}
      title="Delete this user?"
      description={toDelete ? `${toDelete.email} and everything that belongs to them is deleted. This cannot be undone.` : ""}
      confirmLabel={deleting ? "Deleting…" : "Delete user"}
      loading={deleting}
      onCancel={() => { if (!deleting) setToDelete(null); }}
      onConfirm={() => void handleDelete()}
    />
    <Dialog open={passwordOf !== null} onOpenChange={(open) => !open && setPasswordOf(null)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>{passwordOf?.email}</DialogDescription>
        </DialogHeader>
        {passwordOf && <PasswordForm user={passwordOf} onClose={() => setPasswordOf(null)} />}
      </DialogContent>
    </Dialog>
    </>
  );
};

export default UsersPanel;
