import { cn } from "@/lib/utils";

/** A grey block in the place of something that is still loading. */
const Skeleton = ({ className }: { className?: string }) => (
  <div className={cn("animate-pulse rounded-lg bg-muted", className)} />
);

export default Skeleton;
