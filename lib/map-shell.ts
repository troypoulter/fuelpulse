export type RouterMatchShellHint = {
  _notFound?: boolean;
  status?: "pending" | "success" | "error" | "notFound";
};

/** Paths that render the full-screen fuel map chrome (not analytics or static status pages). */
export function isMapShellPath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/search" ||
    pathname.startsWith("/stations/")
  );
}

/** Map shell is disabled on router-level not-found views (404 panels). */
export function usesMapShellLayout(
  pathname: string,
  matches: readonly RouterMatchShellHint[],
): boolean {
  const notFoundView = matches.some(
    (match) => match._notFound || match.status === "notFound",
  );
  if (notFoundView) return false;
  return isMapShellPath(pathname);
}