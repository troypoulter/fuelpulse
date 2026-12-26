import { Skeleton } from "@/components/ui/skeleton";

export function SearchLoading() {
  return (
    <div className="grid gap-3">
      {Array(5)
        .fill(0)
        .map((_, i) => (
          <div key={i} className="rounded-2xl border bg-white p-4 shadow-sm">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-2 h-3 w-64" />
            <Skeleton className="mt-4 h-8 w-28" />
          </div>
        ))}
    </div>
  );
}
