import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { choose, renderPage } from "@/test/page";

const groups = vi.hoisted(() => ({
  getGroups: vi.fn(), createGroup: vi.fn(), updateGroup: vi.fn(), deleteGroup: vi.fn(), setGroupRoster: vi.fn(), importGroupRosters: vi.fn(),
}));
vi.mock("@/services/GroupService", () => groups);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import GroupsTab from "./GroupsTab";
import { ClassroomStudent } from "@/types/Classroom";

const students = [1, 2, 3].map((n) => ({ student_id: n, name: `Student ${n}`, email: `10${n}@eul.edu.tr` })) as ClassroomStudent[];

beforeEach(() => {
  vi.clearAllMocks();
  groups.getGroups.mockResolvedValue([
    { groupId: 5, classroomId: 4, name: "Group-1", dayOfWeek: 1, startTime: "09:00", endTime: "11:00", roster: [1] },
  ]);
});
const open = async () => { renderPage(<GroupsTab classroomId={4} students={students} />); await screen.findByText("Group-1"); };
const dialog = async () => within(await screen.findByRole("dialog"));

it("creates a group, with its day and times", async () => {
  await open();
  expect(screen.getByText("Monday 09:00–11:00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Create Group" }));
  const form = await dialog();
  fireEvent.click(form.getByRole("button", { name: "Create Group" }));
  expect(toast.error).toHaveBeenCalledWith("Group name is required");
  fireEvent.change(form.getByLabelText(/name/i), { target: { value: " Late " } });
  await choose(form.getByRole("combobox"), "Friday");
  fireEvent.change(form.getByLabelText("Start time"), { target: { value: "14:00" } });
  fireEvent.click(form.getByRole("button", { name: "Create Group" }));
  await waitFor(() => expect(groups.getGroups).toHaveBeenCalledTimes(2));
  expect(groups.createGroup).toHaveBeenCalledWith({ classroomId: 4, name: "Late", dayOfWeek: 5, startTime: "14:00", endTime: undefined });
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("changes a group, starting from what it is", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Edit Group" }));
  const form = await dialog();
  expect(form.getByLabelText(/name/i)).toHaveValue("Group-1");
  await choose(form.getByRole("combobox"), "Not set");
  fireEvent.click(form.getByRole("button", { name: "Save Changes" }));
  await waitFor(() => expect(groups.updateGroup).toHaveBeenCalledWith(5, { classroomId: 4, name: "Group-1", dayOfWeek: undefined, startTime: "09:00", endTime: "11:00" }));
});

it("keeps the form open when saving fails", async () => {
  groups.updateGroup.mockRejectedValue({ response: { status: 409, data: { message: "Name taken" } } });
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Edit Group" }));
  fireEvent.click((await dialog()).getByRole("button", { name: "Save Changes" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Name taken"));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
});

it("sets who is in a group", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Manage Roster" }));
  const roster = await dialog();
  fireEvent.click(roster.getByText("Student 1"));
  fireEvent.click(roster.getByText("Student 3"));
  fireEvent.click(roster.getByRole("button", { name: "Save Roster" }));
  await waitFor(() => expect(groups.setGroupRoster).toHaveBeenCalledWith(5, [3]));
});

it("deletes a group only after asking", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Delete Group" }));
  expect(groups.deleteGroup).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  await waitFor(() => expect(groups.deleteGroup).toHaveBeenCalledWith(5));
});

it("shows what a CSV will do before doing it", async () => {
  groups.importGroupRosters.mockResolvedValue({ created: ["Group-2"], assignments: [{ name: "Group-1", count: 1 }, { name: "Group-2", count: 2 }] });
  await open();
  const csv = "first_name,last_name,student_number,lab_group\nA,X,103,Lab 2\nB,X,102,2\nC,X,101,1\nD,X,999,1\nE,X,101,\n";
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [new File([csv], "r.csv")] } });
  const preview = await dialog();
  expect(preview.getByText("1 new")).toBeInTheDocument();
  expect(preview.getByText("1 row(s) skipped — not enrolled in this classroom · 1 row(s) had no lab_group value")).toBeInTheDocument();
  expect(groups.importGroupRosters).not.toHaveBeenCalled();
  fireEvent.click(preview.getByRole("button", { name: "Import" }));
  await waitFor(() => expect(groups.importGroupRosters).toHaveBeenCalledWith(4, [
    { groupNumber: 1, studentIds: [1] }, { groupNumber: 2, studentIds: [3, 2] },
  ]));
  await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Assigned 3 students across 2 groups (created 1 new group; 1 not enrolled)"));
});
