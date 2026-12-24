import { Card, CardBody } from "@/components/ui/Card";
import { Skeleton, SkeletonText } from "@/components/ui/Skeleton";

/** Shown while the operator pages read their data. */
export default function Loading() {
  return (
    <div aria-busy>
      <Skeleton className="mb-3 h-8 w-64" rounded="lg" />
      <Skeleton className="mb-6 h-4 w-96 max-w-full" rounded="lg" />
      <Card>
        <CardBody>
          <SkeletonText lines={8} />
        </CardBody>
      </Card>
    </div>
  );
}
