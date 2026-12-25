import { it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import ErrorBoundary from "./ErrorBoundary";

const Broken = () => { throw new Error("boom"); };

it("shows a message for a crashed page and recovers on another page", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  render(
    <MemoryRouter initialEntries={["/broken"]}>
      <Link to="/fine">leave</Link>
      <ErrorBoundary>
        <Routes>
          <Route path="/broken" element={<Broken />} />
          <Route path="/fine" element={<p>fine</p>} />
        </Routes>
      </ErrorBoundary>
    </MemoryRouter>
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong");
  fireEvent.click(screen.getByText("leave"));
  expect(screen.getByText("fine")).toBeInTheDocument();
});
