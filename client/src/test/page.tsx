import { ReactElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, Route, RouterProvider, Routes, useLocation } from "react-router-dom";
import { makeQueryClient } from "@/lib/queryClient";

// Browser features that jsdom lacks and the ui components call.
window.matchMedia ??= ((query: string) => ({
  matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {},
})) as unknown as typeof window.matchMedia;
window.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Blob.prototype.text ??= function (this: Blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(this);
  });
};

const Address = () => <output data-testid="address">{useLocation().pathname + useLocation().search}</output>;

/** Shows a page at `address`, with `path` as its route. */
export const renderPage = (page: ReactElement, address = "/", path = "*") => {
  const routes = (
    <>
      <Routes>
        <Route path={path} element={page} />
        {path !== "*" && <Route path="*" element={<p>Another page</p>} />}
      </Routes>
      <Address />
    </>
  );
  return render(
    <QueryClientProvider client={makeQueryClient()}>
      <RouterProvider router={createMemoryRouter([{ path: "*", element: routes }], { initialEntries: [address] })} />
    </QueryClientProvider>
  );
};

/** The address the page has gone to. */
export const address = () => screen.getByTestId("address").textContent;

/** Opens a dropdown and picks an option, which needs the keyboard in jsdom. */
export const choose = async (dropdown: HTMLElement, option: string | RegExp) => {
  dropdown.focus();
  fireEvent.keyDown(dropdown, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
};
