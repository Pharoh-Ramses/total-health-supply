"use client";

import {
  useQueries,
  type PaginatedQueryArgs,
  type PaginatedQueryItem,
  type PaginatedQueryReference,
  type RequestForQueries,
} from "convex/react";
import {
  getFunctionName,
  makeFunctionReference,
  type FunctionReturnType,
} from "convex/server";
import { usePathname, useSearchParams } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { pageAt } from "@/lib/page-number";
import {
  isCursor,
  readTrail,
  trailHref,
  type PageTrail,
} from "@/lib/page-trail";
import { secondaryButton } from "@/components/ui";

type Nav = { number: number; first: string; previous: string | null };

/**
 * While a page loads, `rows` and `more` hold the last page read in the same
 * scope so the table and pager do not flash. `next` exists only once the page
 * is read, because it is the cursor Convex returned for it.
 */
export type PagedList<Row> = Nav &
  (
    | { status: "loading"; rows: readonly Row[] | undefined; more: boolean }
    | { status: "ready"; rows: readonly Row[]; next: string | null }
  );

/**
 * One page of a paginated Convex query, positioned by the cursor trail under
 * `key` in the URL. Lists on one screen use different keys so each pages on
 * its own. A cursor Convex rejects, from an old or edited link, drops the
 * trail and shows the first page. Rows stay held across page turns, or across
 * any change that keeps `scope`.
 */
export function usePagedQuery<Query extends PaginatedQueryReference>(
  query: Query,
  args: PaginatedQueryArgs<Query> | "skip",
  {
    size,
    key = "after",
    scope,
  }: { size: number; key?: string; scope?: string },
): PagedList<PaginatedQueryItem<Query>> {
  type Row = PaginatedQueryItem<Query>;
  const params = useSearchParams();
  const pathname = usePathname();
  const trail = readTrail(params, key);
  const href = (to: PageTrail) =>
    trailHref({ pathname, params, key, trail: to });
  const cursor = trail.at(-1) ?? null;

  const name = getFunctionName(query);
  const request =
    args === "skip"
      ? null
      : JSON.stringify({ ...args, paginationOpts: { numItems: size, cursor } });
  const loaded: FunctionReturnType<Query> | Error | undefined = useQueries(
    useRequest(name, request),
  ).page;

  const rejected = loaded instanceof Error;
  if (rejected && cursor === null) throw loaded;
  const first = href([]);
  useEffect(() => {
    if (rejected) window.history.replaceState(null, "", first);
  }, [rejected, first]);

  const within = scope ?? (args === "skip" ? "skip" : JSON.stringify(args));
  const [last, setLast] = useState<{
    within: string;
    rows: Row[];
    more: boolean;
  } | null>(null);
  const page = loaded === undefined || rejected ? null : loaded;
  if (page !== null && (last?.rows !== page.page || last.within !== within))
    setLast({ within, rows: page.page, more: !page.isDone });

  const nav: Nav = {
    number: trail.length + 1,
    first,
    previous: trail.length === 0 ? null : href(trail.slice(0, -1)),
  };
  if (page === null) {
    const kept = last?.within === within ? last : null;
    return {
      ...nav,
      status: "loading",
      rows: kept?.rows,
      more: kept?.more ?? false,
    };
  }
  const after = page.continueCursor;
  return {
    ...nav,
    status: "ready",
    rows: page.page,
    next: page.isDone || !isCursor(after) ? null : href([...trail, after]),
  };
}

/**
 * One page of rows the screen already holds, positioned by the page number
 * under `key` in the URL. A number past the end shows the last page.
 */
export function usePagedRows<Row>(
  rows: readonly Row[] | undefined,
  { size, key = "page" }: { size: number; key?: string },
): PagedList<Row> {
  const params = useSearchParams();
  const pathname = usePathname();
  const { number, start, first, previous, next } = pageAt({
    pathname,
    params,
    key,
    size,
    total: rows?.length,
  });
  const nav: Nav = { number, first, previous };
  if (rows === undefined)
    return { ...nav, status: "loading", rows: undefined, more: false };
  return {
    ...nav,
    status: "ready",
    rows: rows.slice(start, start + size),
    next,
  };
}

/** Same text, same object, so Convex keeps one subscription across renders. */
function useRequest(name: string, request: string | null): RequestForQueries {
  return useMemo(
    (): RequestForQueries =>
      request === null
        ? {}
        : {
            page: {
              query: makeFunctionReference<"query">(name),
              args: JSON.parse(request),
            },
          },
    [name, request],
  );
}

/**
 * Previous and Next are real links, so a page opens in a new tab and copies as
 * a link. A plain click turns the page in place without a server round trip.
 */
export function Pager({
  list,
  noun,
  top,
  children,
}: {
  list: PagedList<unknown>;
  noun: readonly [one: string, many: string];
  top?: RefObject<HTMLElement | null>;
  children?: ReactNode;
}) {
  const next = list.status === "ready" ? list.next : null;
  const alone =
    list.number === 1 && (list.status === "ready" ? next === null : !list.more);
  if (list.rows === undefined || (alone && children === undefined)) return null;
  const count = list.rows.length;

  function turn(event: MouseEvent<HTMLAnchorElement>) {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    window.history.pushState(null, "", event.currentTarget.href);
    const box = top?.current?.getBoundingClientRect();
    if (box && box.top < 0) top?.current?.scrollIntoView({ block: "start" });
  }

  return (
    <nav
      aria-label={`Pages of ${noun[1]}`}
      className="flex flex-wrap items-center justify-between gap-3 font-display text-sm"
    >
      {children ?? <span />}
      <div className="flex items-center gap-2">
        <p className="mr-2 tabular-nums text-ink-secondary" aria-live="polite">
          Page {list.number.toLocaleString()}
          <span className="text-muted">
            {" "}
            · {count.toLocaleString()} {count === 1 ? noun[0] : noun[1]}
          </span>
        </p>
        {list.number > 2 ? (
          <PageLink href={list.first} onClick={turn}>
            First
          </PageLink>
        ) : null}
        <PageLink href={list.previous} onClick={turn}>
          <Chevron d="M10 3.5L5.5 8l4.5 4.5" />
          Previous
        </PageLink>
        <PageLink href={next} onClick={turn}>
          Next
          <Chevron d="M6 3.5L10.5 8 6 12.5" />
        </PageLink>
      </div>
    </nav>
  );
}

function PageLink({
  href,
  onClick,
  children,
}: {
  href: string | null;
  onClick: (event: MouseEvent<HTMLAnchorElement>) => void;
  children: ReactNode;
}) {
  const className = `${secondaryButton} gap-1 px-3`;
  if (href === null)
    return (
      <a aria-disabled="true" className={`${className} opacity-60`}>
        {children}
      </a>
    );
  return (
    <a href={href} onClick={onClick} className={className}>
      {children}
    </a>
  );
}

function Chevron({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * A search box's text, typed locally so the input never waits on the router,
 * and read back from the URL when Back or Forward changes it. The list itself
 * queries the URL value, which trails typing like a deferred value.
 */
export function useUrlDraft(param: string): [string, (text: string) => void] {
  const params = useSearchParams();
  const [draft, setDraft] = useState(() => params.get(param) ?? "");
  useEffect(() => {
    function restore() {
      setDraft(new URLSearchParams(window.location.search).get(param) ?? "");
    }
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, [param]);
  return [draft, setDraft];
}
