import { Outlet } from "react-router-dom";
import Navbar from "@/components/Navbar";

/** The navigation bar with a page under it, for every signed-in role. */
const AppLayout = () => (
  <div className="min-h-screen bg-background text-foreground flex flex-col">
    <a
      href="#main"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
    >
      Skip to the page
    </a>
    <Navbar />
    <main id="main" tabIndex={-1} className="flex-grow flex flex-col min-w-0 focus:outline-none">
      <Outlet />
    </main>
  </div>
);

export default AppLayout;
