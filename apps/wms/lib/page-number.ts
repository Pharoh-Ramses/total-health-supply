/**
 * A position in a list already held in memory, kept in the URL as a 1-based
 * page number. `?page=3` is the third page; page 1 leaves the parameter out.
 */
export type PageSpot = {
  number: number;
  start: number;
  first: string;
  previous: string | null;
  next: string | null;
};

type Params = Pick<URLSearchParams, "get" | "toString">;

/**
 * The page the URL asks for, clamped to the pages `total` rows fill. With no
 * `total` yet, the asked page stands and there is no Next.
 */
export function pageAt({
  pathname,
  params,
  key,
  size,
  total,
}: {
  pathname: string;
  params: Params;
  key: string;
  size: number;
  total: number | undefined;
}): PageSpot {
  const raw = params.get(key) ?? "";
  const asked = /^\d+$/.test(raw) ? Math.max(1, Number(raw)) : 1;
  const last =
    total === undefined ? asked : Math.max(1, Math.ceil(total / size));
  const number = Math.min(asked, last);
  const href = (page: number) => pageHref({ pathname, params, key, page });
  return {
    number,
    start: (number - 1) * size,
    first: href(1),
    previous: number === 1 ? null : href(number - 1),
    next: number < last ? href(number + 1) : null,
  };
}

/** The same URL at another page of this list, every other parameter kept. */
export function pageHref({
  pathname,
  params,
  key,
  page,
}: {
  pathname: string;
  params: Pick<URLSearchParams, "toString">;
  key: string;
  page: number;
}): string {
  const next = new URLSearchParams(params.toString());
  next.delete(key);
  if (page > 1) next.set(key, String(page));
  const query = next.toString();
  return query === "" ? pathname : `${pathname}?${query}`;
}
