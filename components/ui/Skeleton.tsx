import { cn } from "@/lib/cn";

/** An empty well, for something that has not arrived yet; size it with `className`. */
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("ls-well", className)} />;

export const SkeletonText = ({ lines = 3 }: { lines?: number }) => (
  <div className="flex flex-col gap-2">
    {Array.from({ length: lines }, (_, index) => (
      <Skeleton key={index} className="h-3" />
    ))}
  </div>
);
