import type { ReactNode } from "react";

export function FormSuccess({ message }: { message?: ReactNode }) {
  if (!message) {
    return null;
  }

  return (
    <div
      role="status"
      className="rounded-md border border-success/40 bg-success/10 px-3 py-2 text-sm text-success"
    >
      {message}
    </div>
  );
}
