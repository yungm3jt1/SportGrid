"use client";

import { useSession } from "@/components/auth/Session";
import { PageHeader } from "@/components/layout/StaffShell";
import { ScheduleBoard } from "@/components/schedule/ScheduleBoard";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function SchoolSchedulePage() {
  const { user } = useSession();
  const catalog = useCatalog();
  const own = catalog.data?.facilities.filter((f) => f.schoolId === user.schoolId) ?? [];
  const school = user.schoolId ? catalog.data?.schoolById.get(user.schoolId) : undefined;

  return (
    <>
      <PageHeader
        title="Harmonogram obiektów"
        description={
          school
            ? `${school.name}. Zajęcia szkoły mają pierwszeństwo — mieszkańcy widzą tylko wolne terminy w oknach MOSiR.`
            : "Zajęcia szkoły mają pierwszeństwo — mieszkańcy widzą tylko wolne terminy w oknach MOSiR."
        }
      />
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <ScheduleBoard facilities={own} allowedTypes={["SCHOOL", "MAINTENANCE"]} />
      )}
    </>
  );
}
