import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/shared/Home";
import Login from "./pages/shared/Login";
import NotFound from "./pages/shared/NotFound";
import MaintenancePage from "./pages/shared/MaintenancePage";
import Profile from "./pages/shared/Profile";

import InstructorLayout from "./layouts/InstructorLayout";
import InstructorDashboard from "./pages/instructor/InstructorDashboard";
import InstructorClassroom from "./pages/instructor/InstructorClassroom";
import ClassroomAnalytics from "./pages/instructor/ClassroomAnalytics";
import InstructorAssignment from "./pages/instructor/InstructorAssignment";
import AssignmentAnalytics from "./pages/instructor/AssignmentAnalytics";
import ProblemCreation from "./pages/instructor/ProblemCreation";
import ProblemSetCreation from "./pages/instructor/ProblemSetCreation";
import LibraryCreation from "./pages/instructor/LibraryCreation";
import SchemaLibraryCreation from "./pages/instructor/SchemaLibraryCreation";
import AttendanceReport from "./pages/instructor/AttendanceReport";
import AssignmentCreation from "./pages/instructor/AssignmentCreation";
import LiveQuizCreator from "./pages/instructor/QuizCreation";
import InstructorQuiz from "./pages/instructor/InstructorQuiz";

import StudentLayout from "./layouts/StudentLayout";
import StudentDashboard from "./pages/student/StudentDashboard";
import StudentClassroom from "./pages/student/StudentClassroom";
import StudentAssignment from "./pages/student/StudentAssignment";
import CodeEditor from "@/pages/student/CodeEditorPage";
import QuizTakingPage from "./pages/student/QuizTakingPage";
import QuizResultsPage from "./pages/student/QuizResultsPage";

import AdminLayout from "./layouts/AdminLayout";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminCreateUser from "./pages/admin/AdminCreateUser";
import ForcePasswordChangeGate from "./components/ForcePasswordChangeGate";

const queryClient = new QueryClient();

const App = () => (
  <ThemeProvider>
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ForcePasswordChangeGate />
        <Routes>
          {/* Shared Routes */}
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/maintenance" element={<MaintenancePage />} />

          {/* Admin Routes */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="dashboard" element={<AdminDashboard />} />
            <Route path="users/create" element={<AdminCreateUser />} />
          </Route>

          {/* Instructor Routes */}
          <Route path="/instructor" element={<InstructorLayout />}>
            <Route path="dashboard" element={<InstructorDashboard />} />
            <Route path="classrooms/:classroomId">
              <Route path="view" element={<InstructorClassroom />} />
              <Route path="assignments">
                <Route path="create" element={<AssignmentCreation />} />
                <Route path=":assignmentId">
                  <Route path="view" element={<InstructorAssignment />} />
                  <Route path="analytics" element={<AssignmentAnalytics />} />
                  <Route path="attendance" element={<AttendanceReport />} />
                </Route>
              </Route>
              <Route path="quizes">
                <Route path="create" element={<LiveQuizCreator />} />
                <Route path=":quizId">
                  <Route path="view" element={<InstructorQuiz />} />
                  <Route path="edit" element={<LiveQuizCreator />} />
                </Route>
              </Route>
              <Route path="analytics" element={<ClassroomAnalytics />} />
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
          <Route path="/student" element={<StudentLayout />}>
            <Route path="dashboard" element={<StudentDashboard />} />
            <Route path="classrooms/:classroomId">
              <Route path="view" element={<StudentClassroom />} />
              <Route path="assignments/:assignmentId">
                <Route path="view" element={<StudentAssignment />} />
              </Route>
              <Route path="quizes/:quizId">
                <Route path="take" element={<QuizTakingPage />} />
                <Route path="results" element={<QuizResultsPage />} />
              </Route>
            </Route>
          </Route>

          <Route
            path="/student/classrooms/:classroomId/assignments/:assignmentId/solve"
            element={<CodeEditor />}
          />

          {/* Instructor "preview as student" — the same student pages rendered
              full-screen in preview mode (no student layout chrome). */}
          <Route
            path="/instructor/classrooms/:classroomId/assignments/:assignmentId/preview"
            element={<StudentAssignment preview />}
          />
          <Route
            path="/instructor/classrooms/:classroomId/assignments/:assignmentId/preview/solve"
            element={<CodeEditor preview />}
          />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </ThemeProvider>
);

export default App;
