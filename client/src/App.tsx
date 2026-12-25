import { lazy, Suspense } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/shared/Home";
import Login from "./pages/shared/Login";

import InstructorLayout from "./layouts/InstructorLayout";

import StudentLayout from "./layouts/StudentLayout";

import AdminLayout from "./layouts/AdminLayout";
import ForcePasswordChangeGate from "./components/ForcePasswordChangeGate";
import ErrorBoundary from "./components/ErrorBoundary";
import RequireRole from "./components/RequireRole";
import { QUIZZES_ENABLED } from "./lib/features";

// Each page is its own download, so signing in does not fetch the code editor.
const NotFound = lazy(() => import("./pages/shared/NotFound"));
const MaintenancePage = lazy(() => import("./pages/shared/MaintenancePage"));
const Profile = lazy(() => import("./pages/shared/Profile"));
const InstructorDashboard = lazy(() => import("./pages/instructor/InstructorDashboard"));
const InstructorClassroom = lazy(() => import("./pages/instructor/InstructorClassroom"));
const InstructorAssignment = lazy(() => import("./pages/instructor/InstructorAssignment"));
const ProblemCreation = lazy(() => import("./pages/instructor/ProblemCreation"));
const ProblemSetCreation = lazy(() => import("./pages/instructor/ProblemSetCreation"));
const LibraryCreation = lazy(() => import("./pages/instructor/LibraryCreation"));
const SchemaLibraryCreation = lazy(() => import("./pages/instructor/SchemaLibraryCreation"));
const AttendanceReport = lazy(() => import("./pages/instructor/AttendanceReport"));
const AssignmentCreation = lazy(() => import("./pages/instructor/AssignmentCreation"));
const LiveQuizCreator = lazy(() => import("./pages/instructor/QuizCreation"));
const InstructorQuiz = lazy(() => import("./pages/instructor/InstructorQuiz"));
const StudentDashboard = lazy(() => import("./pages/student/StudentDashboard"));
const StudentClassroom = lazy(() => import("./pages/student/StudentClassroom"));
const StudentAssignment = lazy(() => import("./pages/student/StudentAssignment"));
const CodeEditor = lazy(() => import("@/pages/student/CodeEditorPage"));
const QuizTakingPage = lazy(() => import("./pages/student/QuizTakingPage"));
const QuizResultsPage = lazy(() => import("./pages/student/QuizResultsPage"));
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminCreateUser = lazy(() => import("./pages/admin/AdminCreateUser"));

const PageLoading = () => (
  <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Loading">
    <div className="w-8 h-8 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
  </div>
);

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider>
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        <ErrorBoundary>
        <ForcePasswordChangeGate />
        <Suspense fallback={<PageLoading />}>
        <Routes>
          {/* Shared Routes */}
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/profile" element={<RequireRole><Profile /></RequireRole>} />
          <Route path="/maintenance" element={<MaintenancePage />} />

          {/* Admin Routes */}
          <Route path="/admin" element={<RequireRole roles={["admin"]}><AdminLayout /></RequireRole>}>
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="users/create" element={<AdminCreateUser />} />
          </Route>

          {/* Instructor Routes */}
          <Route path="/instructor" element={<RequireRole roles={["instructor", "admin"]}><InstructorLayout /></RequireRole>}>
            <Route path="dashboard" element={<InstructorDashboard />} />
            <Route path="classrooms/:classroomId">
              <Route path="view" element={<InstructorClassroom />} />
              <Route path="assignments">
                <Route path="create" element={<AssignmentCreation />} />
                <Route path=":assignmentId">
                  <Route path="view" element={<InstructorAssignment />} />
                  <Route path="attendance" element={<AttendanceReport />} />
                </Route>
              </Route>
              {QUIZZES_ENABLED && (
                <Route path="quizes">
                  <Route path="create" element={<LiveQuizCreator />} />
                  <Route path=":quizId">
                    <Route path="view" element={<InstructorQuiz />} />
                    <Route path="edit" element={<LiveQuizCreator />} />
                  </Route>
                </Route>
              )}
            </Route>
            <Route path="problems">
              <Route path="create" element={<ProblemCreation />} />
              <Route path="draft-set" element={<ProblemSetCreation />} />
            </Route>
            <Route path="libraries">
              <Route path="create" element={<LibraryCreation />} />
            </Route>
            <Route path="schema-libraries">
              <Route path="create" element={<SchemaLibraryCreation />} />
            </Route>
          </Route>

          {/* Student Routes */}
          <Route path="/student" element={<RequireRole roles={["student"]}><StudentLayout /></RequireRole>}>
            <Route path="dashboard" element={<StudentDashboard />} />
            <Route path="classrooms/:classroomId">
              <Route path="view" element={<StudentClassroom />} />
              <Route path="assignments/:assignmentId">
                <Route path="view" element={<StudentAssignment />} />
              </Route>
              {QUIZZES_ENABLED && (
                <Route path="quizes/:quizId">
                  <Route path="take" element={<QuizTakingPage />} />
                  <Route path="results" element={<QuizResultsPage />} />
                </Route>
              )}
            </Route>
          </Route>

          <Route
            path="/student/classrooms/:classroomId/assignments/:assignmentId/solve"
            element={<RequireRole roles={["student"]}><CodeEditor /></RequireRole>}
          />

          {/* Instructor "preview as student" — the same student pages rendered
              full-screen in preview mode (no student layout chrome). */}
          <Route
            path="/instructor/classrooms/:classroomId/assignments/:assignmentId/preview"
            element={<RequireRole roles={["instructor", "admin"]}><StudentAssignment preview /></RequireRole>}
          />
          <Route
            path="/instructor/classrooms/:classroomId/assignments/:assignmentId/preview/solve"
            element={<RequireRole roles={["instructor", "admin"]}><CodeEditor preview /></RequireRole>}
          />

          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </ThemeProvider>
);

export default App;
