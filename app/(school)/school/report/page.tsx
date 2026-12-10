"use client";

import { useSession } from "@/components/auth/Session";
import { PageHeader } from "@/components/layout/StaffShell";
import { ReportView } from "@/components/reports/ReportView";
import { ErrorState, SkeletonList } from "@/components/ui/States";
import { useCatalog } from "@/lib/client/catalog";

export default function SchoolReportPage() {
  const { user } = useSession();
  const catalog = useCatalog();
  return (
    <>
      <PageHeader title="Raport wykorzystania" description="Jak mieszkańcy korzystają z obiektów Twojej szkoły po lekcjach." />
      {catalog.loading ? (
        <SkeletonList rows={4} />
      ) : catalog.error ? (
        <ErrorState error={catalog.error} onRetry={catalog.refetch} />
      ) : (
        <ReportView facilities={catalog.data!.facilities.filter((f) => f.schoolId === user.schoolId)} />
      )}
    </>
  );
}
