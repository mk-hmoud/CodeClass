import { useId } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useLabLimitOn } from "@/hooks/queries";

/** Limits an assignment to the lab computers. Says so when the site does not refuse anyone yet. */
const LabsOnlySwitch = ({ checked, onChange }: { checked: boolean; onChange: (checked: boolean) => void }) => {
  const id = useId();
  const limitOn = useLabLimitOn(checked);
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1">
        <Label htmlFor={id}>Labs only</Label>
        <p id={`${id}-about`} className="text-sm text-muted-foreground">
          Students can open, run and submit it only on the lab computers. Their grades stay visible everywhere.
        </p>
        {checked && limitOn === false && (
          <p role="status" className="text-sm text-warning">
            Not active yet: an admin still has to turn on the lab limit. Until then, students can work from anywhere.
          </p>
        )}
      </div>
      <Switch id={id} aria-describedby={`${id}-about`} checked={checked} onCheckedChange={onChange} />
    </div>
  );
};

export default LabsOnlySwitch;
