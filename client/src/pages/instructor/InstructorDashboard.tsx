import { tint } from "@/lib/colors";
import type { LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { GraduationCap, Users, BookOpen, LayoutGrid, FolderOpen, Library as LibraryIcon, Database, ClipboardCheck } from "lucide-react";
import ClassroomsSection from "@/components/instructor/dashboard/ClassroomSection";
import ProblemsSection from "@/components/instructor/dashboard/ProblemsSection";
import LibrariesSection from "@/components/instructor/dashboard/LibrariesSection";
import SchemaLibrariesSection from "@/components/instructor/dashboard/SchemaLibrariesSection";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useClassrooms } from "@/hooks/queries";
import { greeting } from "@/lib/dates";
import { getCurrentUser } from "@/services/AuthService";
import { useTab } from "@/hooks/useAddress";
import LoadError from "@/components/LoadError";
import { usePageTitle } from "@/hooks/usePageTitle";

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  show: (i: number) => ({ opacity: 1, y: 0, transition: { delay: i * 0.06, duration: 0.38 } }),
};

const StatPill = ({ icon: Icon, label, value, color }: { icon: LucideIcon; label: string; value: number | string; color: string }) => (
  <motion.div variants={fadeUp} custom={0}
    className="bg-card border border-border rounded-xl p-4 flex items-center gap-3">
    <div className="rounded-lg p-2.5 shrink-0" style={{ backgroundColor: tint(color) }}>
      <Icon size={18} style={{ color }} />
    </div>
    <div>
      <p className="text-xs text-muted-foreground font-medium">{label}</p>
      <p className="text-xl font-bold tracking-tight">{value}</p>
    </div>
  </motion.div>
);

const InstructorDashboard = () => {
  usePageTitle("Dashboard");
  const { data, isPending: isLoading, error, refetch } = useClassrooms();
  const classrooms = data ?? [];
  const loadFailed = !data && error !== null;
  const [tab, setTab] = useTab(["classrooms", "problems", "libraries", "schema-libraries"]);
  const { user } = getCurrentUser();
  const firstName = user?.first_name || user?.name?.split(' ')[0] || "Instructor";

  const active = classrooms.filter(c => c.status !== "archived");
  const totalStudents = classrooms.reduce((s, c) => s + Number(c.students_num || 0), 0);
  const toGrade = active.reduce((s, c) => s + Number(c.toGrade || 0), 0);
  const totalAssignments = classrooms.reduce((s, c) => s + Number(c.totalAssignments || 0), 0);

  return (
    <div className="min-h-screen bg-background">
      {/* Hero */}
      <div className="relative overflow-hidden border-b border-border bg-gradient-to-br from-background via-primary/5 to-background">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 right-0 w-96 h-96 rounded-full opacity-[0.04] bg-primary blur-3xl translate-x-1/3 -translate-y-1/3" />
        </div>
        <div className="relative max-w-6xl mx-auto px-6 py-10">
          <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.08 } } }}>
            <motion.div variants={fadeUp} custom={0}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full border border-primary/30 text-primary bg-primary/10 mb-4">
              <GraduationCap size={12} />
              Instructor Dashboard
            </motion.div>
            <div className="flex justify-between items-center mb-1">
              <motion.h1 variants={fadeUp} custom={1} className="text-3xl font-bold tracking-tight">
                {greeting()}, {firstName}
              </motion.h1>
              <motion.div variants={fadeUp} custom={1}>
              </motion.div>
            </div>
            <motion.p variants={fadeUp} custom={2} className="text-muted-foreground mb-8">
              {isLoading || loadFailed ? "" : active.length > 0
                ? toGrade > 0
                  ? `${toGrade} submission${toGrade === 1 ? " waits" : "s wait"} for your grade.`
                  : "Nothing waits for your grade."
                : "Create your first class to get started."}
            </motion.p>

            {/* Stats row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatPill icon={ClipboardCheck} label="To grade" value={toGrade} color="hsl(var(--warning))" />
              <StatPill icon={LayoutGrid} label="Active classes" value={active.length} color="hsl(var(--primary))" />
              <StatPill icon={Users} label="Students" value={totalStudents} color="hsl(var(--info))" />
              <StatPill icon={BookOpen} label="Assignments" value={totalAssignments} color="hsl(var(--success))" />
            </div>
          </motion.div>
        </div>
      </div>

      {/* Main content */}
      <div className="max-w-6xl mx-auto px-6 py-8">
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="bg-muted/50 p-1">
            <TabsTrigger value="classrooms" className="gap-2">
              <FolderOpen size={16} />
              My classes
            </TabsTrigger>
            <TabsTrigger value="problems" className="gap-2">
              <BookOpen size={16} />
              Problems
            </TabsTrigger>
            <TabsTrigger value="libraries" className="gap-2">
              <LibraryIcon size={16} />
              Code libraries
            </TabsTrigger>
            <TabsTrigger value="schema-libraries" className="gap-2">
              <Database size={16} />
              Schema libraries
            </TabsTrigger>
          </TabsList>

          <TabsContent value="classrooms" className="m-0">
            {loadFailed ? (
              <LoadError what="your classes" error={error} onRetry={refetch} />
            ) : (
              <ClassroomsSection
                classrooms={classrooms}
                isLoading={isLoading}
              />
            )}
          </TabsContent>

          <TabsContent value="problems" className="m-0">
            <ProblemsSection activeTab="problems" />
          </TabsContent>

          <TabsContent value="libraries" className="m-0">
            <LibrariesSection />
          </TabsContent>

          <TabsContent value="schema-libraries" className="m-0">
            <SchemaLibrariesSection />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default InstructorDashboard;
