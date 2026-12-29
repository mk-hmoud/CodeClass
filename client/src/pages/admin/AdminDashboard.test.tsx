import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { choose, renderPage } from "@/test/page";

const admin = vi.hoisted(() => ({
  fetchAllUsers: vi.fn(), fetchAllClassroomsAdmin: vi.fn(), fetchPlatformAnalytics: vi.fn(), getMaintenanceStatus: vi.fn(),
  setMaintenanceStatus: vi.fn(), deleteUser: vi.fn(), deleteClassroomAdmin: vi.fn(), adminChangeUserPassword: vi.fn(),
  adminBulkCreateUsers: vi.fn(), adminResetStudentPasswords: vi.fn(), adminBulkEnrollStudents: vi.fn(),
  fetchLabAccess: vi.fn(), saveLabLimit: vi.fn(),
}));
vi.mock("@/services/AdminService", () => admin);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), warning: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const downloadCsv = vi.hoisted(() => vi.fn());
vi.mock("@/lib/roster", async (original) => ({ ...(await original<object>()), downloadCsv }));

import AdminDashboard from "./AdminDashboard";

const user = (user_id: number, role: string, first_name: string, email: string) =>
  ({ user_id, role, first_name, last_name: "X", email, created_at: "2026-01-01" });

beforeEach(() => {
  vi.clearAllMocks();
  admin.fetchAllUsers.mockResolvedValue([
    user(1, "admin", "Root", "root@x"), user(2, "instructor", "Ines", "ines@x"),
    user(3, "student", "Ada", "100@eul.edu.tr"), user(4, "student", "Bo", "101@eul.edu.tr"), user(5, "student", "Cy", "102@eul.edu.tr"),
  ]);
  admin.fetchAllClassroomsAdmin.mockResolvedValue([
    { classroom_id: 9, classroom_name: "Intro", classroom_code: "ABC", status: "active", instructor_email: "ines@x", instructor_name: "Ines X", student_count: "3", assignment_count: "1" },
  ]);
  admin.fetchPlatformAnalytics.mockResolvedValue({ totalUsers: 5, totalClassrooms: 41, activeClassrooms: 40, totalSubmissions: 999 });
  admin.getMaintenanceStatus.mockResolvedValue(false);
  admin.fetchLabAccess.mockResolvedValue({ networks: [], enforced: false, yourAddress: "192.0.2.1", visits: [{ address: "203.0.113.7", students: 24, lastSeen: "2026-12-25T11:00:00Z", inLabs: false }] });
});

const open = async () => { renderPage(<AdminDashboard />); await screen.findByText("ines@x"); };
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const pick = (input: Element, csv: string) =>
  fireEvent.change(input, { target: { files: [new File([csv], "roster.csv")] } });
const header = "first_name,last_name,student_number\n";
const credential = { first_name: "Di", last_name: "X", student_number: "103", email: "103@eul.edu.tr", password: "Pw-1" };

it("lists the users and never offers to delete an admin", async () => {
  await open();
  expect(within(screen.getByText("root@x").closest("tr")!).queryByTitle("Delete user")).toBeNull();
  const remove = within(screen.getByText("ines@x").closest("tr")!).getByTitle("Delete user");
  fireEvent.click(remove);
  expect(await screen.findByRole("dialog")).toHaveTextContent("ines@x and everything that belongs to them is deleted.");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(admin.deleteUser).not.toHaveBeenCalled();
  fireEvent.click(remove);
  fireEvent.click(await screen.findByRole("button", { name: "Delete user" }));
  await waitFor(() => expect(admin.fetchAllUsers).toHaveBeenCalledTimes(2));
  expect(admin.deleteUser).toHaveBeenCalledWith(2);
});

it("finds users by student number and role", async () => {
  await open();
  fireEvent.change(screen.getByLabelText("Search users"), { target: { value: "101" } });
  expect(screen.getByText("1 of 5 users")).toBeInTheDocument();
  expect(screen.getByText("101@eul.edu.tr")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Search users"), { target: { value: "" } });
  await choose(screen.getByRole("combobox", { name: "Role" }), "Students");
  expect(screen.getByText("3 of 5 users")).toBeInTheDocument();
});

it("changes a password only to one that fits the rules", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Change the password of ines@x" }));
  const save = () => screen.getByRole("button", { name: "Change password" });
  fireEvent.change(await screen.findByLabelText("New password"), { target: { value: "short" } });
  expect(save()).toBeDisabled();
  fireEvent.change(screen.getByLabelText("New password"), { target: { value: "Long-enough-1!" } });
  fireEvent.click(save());
  await waitFor(() => expect(admin.adminChangeUserPassword).toHaveBeenCalledWith(2, "Long-enough-1!"));
});

it("saves the one-time passwords of an import, and again on request", async () => {
  admin.adminBulkCreateUsers.mockResolvedValue({ credentials: [credential], skipped: ["100@eul.edu.tr"] });
  await open();
  const [importInput] = document.querySelectorAll('input[type="file"]');
  pick(importInput, `${header}Di,X,103\nAda,X,100`);
  fireEvent.click(await screen.findByRole("button", { name: /save list again \(1\)/i }));
  expect(downloadCsv).toHaveBeenCalledTimes(2);
  expect(downloadCsv.mock.calls[1][1]).toContain("Di,X,103,103@eul.edu.tr,Pw-1");
  expect(toast.success).toHaveBeenCalledWith("Imported 1 student; 1 already had an account.");
});

it("resets the passwords of a roster and says who has no account", async () => {
  admin.adminResetStudentPasswords.mockResolvedValue({ credentials: [credential], notFound: ["7@x"] });
  await open();
  pick(document.querySelectorAll('input[type="file"]')[1], `${header}Di,X,103`);
  await waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(1));
  expect(toast.warning).toHaveBeenCalledWith("1 student has no account.");
});

it("enrols the students picked by search, by hand and from a roster", async () => {
  admin.adminBulkEnrollStudents.mockResolvedValue({ enrolled: 2, notFound: 0 });
  await open();
  tab("Classes");
  fireEvent.click(await screen.findByTitle("Add students"));
  const dialog = within(await screen.findByRole("dialog"));

  // Select all only takes the ones found, and leaves earlier picks alone.
  fireEvent.click(dialog.getByRole("checkbox", { name: /^Cy X/ }));
  fireEvent.change(dialog.getByPlaceholderText("Search students..."), { target: { value: "ada" } });
  fireEvent.click(dialog.getByRole("checkbox", { name: "Select all 1 matching" }));
  expect(dialog.getByText("2 selected")).toBeInTheDocument();

  // A roster replaces the selection.
  pick(document.querySelector('[role="dialog"] input[type="file"]')!, `${header}Ada,X,100\nBo,X,101\nNew,X,999`);
  await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("Selected 2 of 3")));
  fireEvent.click(dialog.getByRole("button", { name: "Add 2 students" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(admin.adminBulkEnrollStudents).toHaveBeenCalledWith(9, ["100@eul.edu.tr", "101@eul.edu.tr"]);

  // The next time starts empty.
  fireEvent.click(await screen.findByTitle("Add students"));
  expect(await screen.findByRole("button", { name: "Add 0 students" })).toBeDisabled();
});

it("shows the counts and switches maintenance mode", async () => {
  admin.setMaintenanceStatus.mockImplementation(async (on: boolean) => { admin.getMaintenanceStatus.mockResolvedValue(on); return on; });
  await open();
  tab("Analytics");
  expect(await screen.findByText("999")).toBeInTheDocument();
  tab("Maintenance");
  fireEvent.click(await screen.findByRole("button", { name: "Enable Maintenance" }));
  expect(await screen.findByRole("button", { name: "Disable Maintenance" })).toBeInTheDocument();
  expect(admin.setMaintenanceStatus).toHaveBeenCalledWith(true);
});

it("takes a lab's address from the visits, and only then lets the limit be turned on", async () => {
  await open();
  tab("Labs");
  expect(await screen.findByText("The limit is off")).toBeInTheDocument();
  expect(screen.getByText("192.0.2.1")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Turn on" })).toBeDisabled();
  admin.fetchLabAccess.mockResolvedValue({ networks: ["203.0.113.7"], enforced: false, yourAddress: "192.0.2.1", visits: [] });
  fireEvent.click(screen.getByRole("button", { name: "Add 203.0.113.7 as a lab" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Turn on" })).toBeEnabled());
  expect(admin.saveLabLimit).toHaveBeenLastCalledWith({ networks: ["203.0.113.7"], enforced: false });

  fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
  await waitFor(() => expect(admin.saveLabLimit).toHaveBeenLastCalledWith({ networks: ["203.0.113.7"], enforced: true }));
  await waitFor(() => expect(screen.getByLabelText("Address or range")).toBeInTheDocument());

  admin.saveLabLimit.mockRejectedValueOnce({ response: { data: { message: "lab is not an address" } } });
  fireEvent.change(screen.getByLabelText("Address or range"), { target: { value: " lab " } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Add" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("lab is not an address"));
  expect(screen.getByLabelText("Address or range")).toHaveValue(" lab ");
});
