import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RequireRole from "./RequireRole";
import { makeToken } from "@/test/token";

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>login</p>} />
        <Route path="/student/dashboard" element={<p>student home</p>} />
        <Route path="/admin" element={<RequireRole roles={["admin"]} />}>
          <Route path="dashboard" element={<p>admin home</p>} />
        </Route>
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => localStorage.clear());

describe("RequireRole", () => {
  it("sends visitors to the login page", () => {
    open("/admin/dashboard");
    expect(screen.getByText("login")).toBeInTheDocument();
  });
  it("treats a broken token as signed out", () => {
    localStorage.setItem("token", "broken");
    open("/admin/dashboard");
    expect(screen.getByText("login")).toBeInTheDocument();
  });
  it("sends a student to their own dashboard", () => {
    localStorage.setItem("token", makeToken({ id: 1, role: "student" }));
    open("/admin/dashboard");
    expect(screen.getByText("student home")).toBeInTheDocument();
  });
  it("lets the right role in", () => {
    localStorage.setItem("token", makeToken({ id: 1, role: "admin" }));
    open("/admin/dashboard");
    expect(screen.getByText("admin home")).toBeInTheDocument();
  });
});
