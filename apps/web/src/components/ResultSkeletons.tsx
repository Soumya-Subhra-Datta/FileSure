/** Decorative loading placeholders. The live "Searching" status lives in the results header. */
export function ResultSkeletons({ count = 3 }: { count?: number }) {
  return (
    <div aria-hidden="true" data-testid="result-skeletons" className="space-y-4">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="rounded-2xl border border-line bg-white p-5 shadow-card sm:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="skeleton h-6 w-36 rounded-full" />
            <div className="skeleton h-6 w-24 rounded-full" />
          </div>
          <div className="skeleton mt-4 h-6 w-2/3 max-w-sm" />
          <div className="skeleton mt-3 h-7 w-56 max-w-full" />
          <div className="mt-5 grid gap-4 border-t border-line/70 pt-4 sm:grid-cols-3">
            <div>
              <div className="skeleton h-3 w-14" />
              <div className="skeleton mt-2 h-4 w-24" />
            </div>
            <div>
              <div className="skeleton h-3 w-24" />
              <div className="skeleton mt-2 h-4 w-28" />
            </div>
            <div>
              <div className="skeleton h-3 w-28" />
              <div className="skeleton mt-2 h-4 w-32" />
            </div>
          </div>
          <div className="mt-5 flex justify-end border-t border-line/70 pt-4">
            <div className="skeleton h-9 w-28 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
