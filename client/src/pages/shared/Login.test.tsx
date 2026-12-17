import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";

const loginUser = vi.hoisted(() => vi.fn());
vi.mock("@/services/AuthService", () => ({ loginUser }));
vi.mock("@/contexts/ThemeContext", () => ({ useTheme: () => ({ theme: "light", toggleTheme: () => {} }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import Login from "./Login";

const renderLogin = () =>
  render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/student/dashboard" element={<p>student dashboard</p>} />
      </Routes>
    </MemoryRouter>
  );

const fillAndSubmit = (email: string, password: string) => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: /sign in|log in|login/i }));
};

describe("Login", () => {
  it("shows the server's message when login is throttled", async () => {
    loginUser.mockResolvedValueOnce({
      success: false,
      message: "Too many failed login attempts. Try again in 12 minute(s).",
    });
    renderLogin();
    fillAndSubmit("student@uni.edu", "wrong");
    expect(await screen.findByText(/Too many failed login attempts/)).toBeInTheDocument();
  });

  it("goes to the dashboard for the user's role", async () => {
    loginUser.mockResolvedValueOnce({ success: true, user: { role: "student" } });
    renderLogin();
    fillAndSubmit("student@uni.edu", "right");
    await waitFor(() => expect(screen.getByText("student dashboard")).toBeInTheDocument());
  });
});
