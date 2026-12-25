import { cn } from "@/lib/cn";

/** Placeholder for something that is loading; size it with `className`. */
export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn("animate-pulse rounded-lg bg-overlay/10", className)} />;

export const SkeletonText = ({ lines = 3 }: { lines?: number }) => (
  <div className="flex flex-col gap-2">
    {Array.from({ length: lines }, (_, index) => (
      <Skeleton key={index} className="h-3" />
    ))}
  </div>
);
