import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderPage } from "@/test/page";
import { Classroom } from "@/types/Classroom";

const deleteAssignment = vi.hoisted(() => vi.fn());
vi.mock("@/services/AssignmentService", () => ({ deleteAssignment }));

import AssignmentsTab from "./AssignmentsTab";

const classroom = { id: 1, name: "Class", assignments: [{ assignmentId: 7, title: "Week 4", points: 10 }] } as unknown as Classroom;

beforeEach(() => {
  deleteAssignment.mockReset().mockResolvedValue(undefined);
  renderPage(<AssignmentsTab classroom={classroom} />);
});

const askToDelete = async () => {
  fireEvent.keyDown(screen.getByRole("button", { name: "Actions for Week 4" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  return screen.findByRole("dialog");
};

it("asks before it deletes an assignment, and says what goes with it", async () => {
  expect(await askToDelete()).toHaveTextContent('"Week 4" will be deleted. All its submissions and grades are deleted too.');
  expect(deleteAssignment).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Delete assignment" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(deleteAssignment).toHaveBeenCalledWith(7);
});

it("deletes nothing on cancel", async () => {
  await askToDelete();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(deleteAssignment).not.toHaveBeenCalled();
});
