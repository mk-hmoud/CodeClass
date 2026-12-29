import React, { useState } from "react";
import { Link } from "react-router-dom";
import { BarChart, BookOpen, Download, FlaskConical, Key, PlusCircle, Settings, Upload, Users as UsersIcon } from "lucide-react";
import { toast } from "sonner";
import ClassroomsPanel from "@/components/admin/ClassroomsPanel";
import CountsPanel from "@/components/admin/CountsPanel";
import LabsPanel from "@/components/admin/LabsPanel";
import MaintenancePanel from "@/components/admin/MaintenancePanel";
import UsersPanel from "@/components/admin/UsersPanel";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import RosterButton from "@/components/RosterButton";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTab } from "@/hooks/useAddress";
import { keys, useAllClassrooms, useAllUsers, useLabAccess, useMaintenance, usePlatformCounts, useReload } from "@/hooks/queries";
import { apiErrorMessage } from "@/lib/apiError";
import { localDateIso } from "@/lib/localDate";
import { credentialsCsv, downloadCsv, RosterRow } from "@/lib/roster";
import { adminBulkCreateUsers, adminResetStudentPasswords, StudentCredential } from "@/services/AdminService";
import { usePageTitle } from "@/hooks/usePageTitle";

const AdminDashboard: React.FC = () => {
  usePageTitle("Admin");
  const usersQuery = useAllUsers();
  const classroomsQuery = useAllClassrooms();
  const countsQuery = usePlatformCounts();
  const maintenanceQuery = useMaintenance();
  const labsQuery = useLabAccess();
  const queries = [usersQuery, classroomsQuery, countsQuery, maintenanceQuery, labsQuery];
  const users = usersQuery.data ?? [];
  const loadError = queries.find((q) => !q.data && q.error)?.error;
  const reload = useReload();
  const reloadAll = () => reload(keys.admin);
  const [tab, setTab] = useTab(["users", "classrooms", "analytics", "labs", "maintenance"]);
  const [isWorking, setIsWorking] = useState(false); // on a roster
  const isLoading = isWorking || queries.some((q) => q.isPending);
  const [lastCredentials, setLastCredentials] = useState<StudentCredential[]>([]);

  /**
   * The server generates one password per student and returns them exactly
   * once; nothing but the hash is kept. So the download happens here, straight
   * away, and the list is also held in state in case the save dialog is
   * dismissed -- losing it means re-running a reset, not looking it up.
   */
  const deliverCredentials = (credentials: StudentCredential[], verb: string) => {
    if (credentials.length === 0) return;
    const filename = `student-passwords-${localDateIso()}.csv`;
    downloadCsv(filename, credentialsCsv(credentials));
    setLastCredentials(credentials);
    toast.success(
      `${credentials.length} password${credentials.length === 1 ? "" : "s"} ${verb} and saved to ${filename}. This list cannot be shown again.`,
      { duration: 12000 }
    );
  };

  const handleImport = async (students: RosterRow[]) => {
    setIsWorking(true);
    try {
      const { credentials, skipped } = await adminBulkCreateUsers(students);
      toast.success(`Imported ${credentials.length} student${credentials.length === 1 ? "" : "s"}` +
        (skipped.length > 0 ? `; ${skipped.length} already had an account.` : "."));
      deliverCredentials(credentials, "imported");
      void reloadAll();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to import the CSV file"));
    }
    setIsWorking(false);
  };

  // Re-issues a password to students who already have accounts. The cohort
  // comes from the same roster CSV, so the instructor gets one list per course
  // rather than a platform-wide reset.
  const handlePasswordReset = async (students: RosterRow[]) => {
    setIsWorking(true);
    try {
      const { credentials, notFound } = await adminResetStudentPasswords(students);
      if (notFound.length > 0) toast.warning(`${notFound.length} student${notFound.length === 1 ? " has" : "s have"} no account.`);
      deliverCredentials(credentials, "reset");
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to reset the passwords"));
    }
    setIsWorking(false);
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 w-full">
      <PageHeader
        title="Admin dashboard"
        description="Manage users and platform settings"
        className="mb-8"
        actions={
          <>
            <RosterButton variant="outline" className="gap-2" onStudents={handleImport} disabled={isLoading}>
              <Upload size={16} />
              Import CSV
            </RosterButton>
            <RosterButton
              variant="outline"
              className="gap-2"
              onStudents={handlePasswordReset}
              disabled={isLoading}
              title="Issue a new generated password to every student in a roster CSV and download the list"
            >
              <Key size={16} />
              Reset passwords
            </RosterButton>
            {lastCredentials.length > 0 && (
              <Button
                variant="ghost"
                className="gap-2"
                onClick={() => downloadCsv(`student-passwords-${localDateIso()}.csv`, credentialsCsv(lastCredentials))}
                title="Save the list from the last import or reset again (lost when this page reloads)"
              >
                <Download size={16} />
                Save list again ({lastCredentials.length})
              </Button>
            )}
            <Button asChild className="gap-2">
              <Link to="/admin/users/create"><PlusCircle size={16} />Create user</Link>
            </Button>
          </>
        }
      />

      {loadError ? (
        <LoadError what="the platform data" error={loadError} onRetry={reloadAll} />
      ) : (
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList>
            <TabsTrigger value="users" className="gap-2"><UsersIcon size={16}/> Users</TabsTrigger>
            <TabsTrigger value="classrooms" className="gap-2"><BookOpen size={16}/> Classes</TabsTrigger>
            <TabsTrigger value="analytics" className="gap-2"><BarChart size={16}/> Analytics</TabsTrigger>
            <TabsTrigger value="labs" className="gap-2"><FlaskConical size={16}/> Labs</TabsTrigger>
            <TabsTrigger value="maintenance" className="gap-2"><Settings size={16}/> Maintenance</TabsTrigger>
          </TabsList>
          <TabsContent value="users">
            <UsersPanel users={users} loading={isLoading} />
          </TabsContent>
          <TabsContent value="classrooms">
            <ClassroomsPanel classrooms={classroomsQuery.data ?? []} users={users} loading={isLoading} />
          </TabsContent>
          <TabsContent value="analytics">
            <CountsPanel counts={countsQuery.data} loading={isLoading} />
          </TabsContent>
          <TabsContent value="labs">
            <LabsPanel access={labsQuery.data} />
          </TabsContent>
          <TabsContent value="maintenance">
            <MaintenancePanel enabled={maintenanceQuery.data ?? false} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
};

export default AdminDashboard;
