export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-auto border-t border-line/80 bg-white/45">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-10">
        <div className="flex items-center gap-3">
          <img
            src="/brand/filesure-mark.png"
            alt=""
            width={308}
            height={293}
            className="h-9 w-auto"
          />
          <div>
            <p className="font-display text-lg font-medium italic leading-none text-ink">Filesure</p>
            <p className="mt-1.5 text-xs text-ink-muted">Company search workspace</p>
          </div>
        </div>

        <div className="space-y-2 text-xs leading-relaxed text-ink-muted">
          <p>
            <strong className="font-semibold text-ink-soft">Disclaimer:</strong> Company details are
            shown as recorded in the supplied dataset and may not reflect the latest official records.
            Verify details with official sources before making decisions.
          </p>
          <p>
            AI suggestions are unverified search ideas only — never company records. Every company
            shown here is retrieved from our company database after you run a search. Optional AI
            assistance is powered by Cerebras and may be unavailable at times.
          </p>
          <p>© {year} Filesure.in. Brand assets belong to their respective owner.</p>
        </div>
      </div>
    </footer>
  );
}
