export function Footer({ commitSha }: { commitSha: string }) {
  return (
    <footer className="border-t border-border bg-background py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-foreground shadow-sm md:py-0 md:pb-[env(safe-area-inset-bottom)]">
      <div className="container flex flex-col items-center justify-between gap-4 md:h-24 md:flex-row">
        <div className="flex flex-col items-center gap-4 px-8 md:flex-row md:gap-2 md:px-0">
          <p className="text-center text-sm leading-loose text-muted-foreground md:text-left">
            © 2023-{new Date().getFullYear()} Troy Poulter. Built by{" "}
            <a
              href="https://www.troypoulter.com/"
              target="_blank"
              rel="noreferrer"
              className="font-medium underline underline-offset-4"
            >
              troypoulter
            </a>
            . The source code is available on{" "}
            <a
              href="https://github.com/troypoulter/fuelpulse"
              target="_blank"
              rel="noreferrer"
              className="font-medium underline underline-offset-4"
            >
              GitHub
            </a>
            . Version:{" "}
            <a
              href={`https://github.com/troypoulter/fuelpulse/commit/${commitSha}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium underline underline-offset-4"
            >
              {commitSha.substring(0, 7)}
            </a>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}
