import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/apiError";

/** Stands in for something that could not be loaded, so that a failed request
 *  is never mistaken for an empty list. */
const LoadError: React.FC<{ what: string; error?: unknown; onRetry: () => void }> = ({ what, error, onRetry }) => (
  <div role="alert" className="flex flex-col items-center justify-center rounded-xl border border-dashed border-destructive/40 p-8 text-center">
    <AlertTriangle size={24} className="mb-3 text-destructive" />
    <p className="text-sm font-medium mb-1">Could not load {what}</p>
    <p className="text-sm text-muted-foreground mb-4">{apiErrorMessage(error, "Check your connection and try again.")}</p>
    <Button size="sm" variant="outline" className="gap-2" onClick={onRetry}>
      <RotateCcw size={14} /> Try again
    </Button>
  </div>
);

export default LoadError;
