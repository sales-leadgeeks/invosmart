import type { ReactNode } from "react";

import { Card, CardBody } from "./Card";

/** One figure with its name, for a row of them. */
export const StatCard = ({ label, children, note }: { label: ReactNode; children: ReactNode; note?: ReactNode }) => (
  <Card>
    <CardBody>
      <dl>
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="mt-1 text-base font-semibold tabular-nums sm:text-xl">{children}</dd>
        {note ? <dd className="mt-0.5 text-xs text-muted">{note}</dd> : null}
      </dl>
    </CardBody>
  </Card>
);
