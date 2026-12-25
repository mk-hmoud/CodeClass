import { it, expect, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const getClassroomById = vi.hoisted(() => vi.fn());
vi.mock("@/services/ClassroomService", () => ({
  getClassroomById,
  importClassroomStudents: async () => ({
    credentials: [{ first_name: "Ada", last_name: "Lovelace", student_number: "1", email: "1@x", password: "One-Time-9" }],
    createdCount: 1, alreadyExisted: 0, newlyEnrolled: 1, total: 1,
  }),
  resetClassroomStudentPassword: vi.fn(),
}));

import InstructorClassroom from "./InstructorClassroom";

it("keeps the new students' one-time passwords on screen while the class reloads", async () => {
  getClassroomById.mockResolvedValue({ id: 1, name: "Class", students: [], assignments: [], created_at: "2026-12-01T10:00:00Z", totalAssignments: 0 });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/instructor/classrooms/1/view"]}>
        <Routes><Route path="/instructor/classrooms/:classroomId/view" element={<InstructorClassroom />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
  const tab = await screen.findByRole("tab", { name: /students/i });
  fireEvent.mouseDown(tab, { button: 0 });
  fireEvent.click((await screen.findAllByRole("button", { name: /add students/i }))[0]);
  fireEvent.click(screen.getByRole("button", { name: "Add one" }));
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Ada" } });
  fireEvent.change(screen.getByLabelText("Last name"), { target: { value: "Lovelace" } });
  fireEvent.change(screen.getByLabelText("Student number"), { target: { value: "1" } });
  fireEvent.click(screen.getByRole("button", { name: /^add student$/i }));
  await waitFor(() => expect(getClassroomById).toHaveBeenCalledTimes(2));
  await new Promise((r) => setTimeout(r, 50));
  expect(screen.getByText("One-Time-9")).toBeInTheDocument();
});
