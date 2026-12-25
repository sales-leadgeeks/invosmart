import { Tube } from "@/components/ui/Tube";

/** How much of the largest or total amount a row is; the number stands next to it. */
export const ShareBar = ({ share }: { share: number }) => (
  <span aria-hidden className="block w-full">
    <Tube share={Math.min(1, Math.max(0, share))} />
  </span>
);
