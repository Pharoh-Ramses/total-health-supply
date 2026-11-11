/**
 * A position in a cursor-paged list, kept in the URL. The trail holds the
 * Convex cursor that starts each page after the first, so `?after=a&after=b`
 * is page 3 starting at `b`, and Previous drops the last cursor. One bounded
 * `paginate` call reads any page, and a reload or shared link reads the same
 * rows again.
 */
export type Cursor = string & { readonly __brand: "Cursor" };

export type PageTrail = readonly Cursor[];

type Params = Pick<URLSearchParams, "getAll" | "toString">;

export function isCursor(raw: string): raw is Cursor {
  return raw !== "";
}

export function readTrail(params: Params, key: string): PageTrail {
  return params.getAll(key).filter(isCursor);
}

/** The same URL with this list's trail replaced, every other parameter kept. */
export function trailHref({
  pathname,
  params,
  key,
  trail,
}: {
  pathname: string;
  params: Params;
  key: string;
  trail: PageTrail;
}): string {
  const next = new URLSearchParams(params.toString());
  next.delete(key);
  for (const cursor of trail) next.append(key, cursor);
  const query = next.toString();
  return query === "" ? pathname : `${pathname}?${query}`;
}
