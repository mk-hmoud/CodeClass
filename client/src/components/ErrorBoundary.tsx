import React from "react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";

interface Props { resetKey: string; children: React.ReactNode }

class Boundary extends React.Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error("A page crashed:", error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold mb-2">Something went wrong</h1>
        <p className="text-muted-foreground mb-6 max-w-md">
          This page could not be shown. Reload it, or go back to the start page.
        </p>
        <div className="flex gap-2">
          <Button onClick={() => window.location.reload()}>Reload</Button>
          <Button variant="outline" onClick={() => window.location.assign("/")}>Start page</Button>
        </div>
      </div>
    );
  }
}

/** Shows a message instead of a blank screen when a page crashes, and recovers
 *  as soon as the user goes to another page. */
const ErrorBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Boundary resetKey={useLocation().pathname}>{children}</Boundary>
);

export default ErrorBoundary;
