import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  perspectiveCookieName,
  schemaType,
  urlSearchParamPreviewPathname,
  urlSearchParamPreviewPerspective,
  urlSearchParamPreviewSecret,
} from "@sanity/preview-url-secret/constants";
import { getCliClient } from "sanity/cli";

import { documentIdForSlug, draftIdFor, stableKey } from "../lib/cms/ids";
import { dataset, projectId, studioUrl } from "../sanity/project";

const SLUG = "m2-draft-isolation-check";
const PATH = `/${SLUG}`;
const ORIGIN = "http://localhost:3002";
const STUDIO = `${ORIGIN}/studio`;
const TITLE = "Synthetic draft isolation";
const DESCRIPTION = "Labeled development fixture. Not a Total Health Supply offer.";
const EYEBROW = "Development fixture";
const SUMMARY = "Synthetic HTTP draft isolation check. Not a business claim.";
const SOURCE_HASH = "m2-draft-isolation-check";
const PUBLISHED_HEADING = "Synthetic published isolation heading";
const DRAFT_HEADINGS = [
  "Synthetic draft isolation heading alpha",
  "Synthetic draft isolation heading beta",
] as const;
const HERO_KEY = stableKey("m2-draft-isolation-hero");
const SECRET_ID = "drafts.m2-draft-isolation-preview-secret";
const BYPASS_COOKIE = "__prerender_bypass";
const PUBLISHED_ID = documentIdForSlug(SLUG);
const DRAFT_ID = draftIdFor(PUBLISHED_ID);

const STEGA_CHARS =
  /[\u200b\u200c\u200d\u2060\u2061\u2062\u2063\ufeff\u{1d173}-\u{1d17a}]/u;

const FIXTURE_QUERY = `*[_id in $ids]{
  _id,
  _type,
  _rev,
  title,
  "slug": slug.current,
  "noIndex": seo.noIndex,
  "description": seo.description,
  "heroCount": count(sections[_type == "hero"]),
  "sectionCount": count(sections),
  "heroKey": sections[_type == "hero"][0]._key,
  "heading": sections[_type == "hero"][0].heading,
  "eyebrow": sections[_type == "hero"][0].eyebrow,
  "summary": sections[_type == "hero"][0].summary,
  provenance
}`;

type DraftHeading = (typeof DRAFT_HEADINGS)[number];

type FixtureDoc = {
  _id: string;
  _type: string;
  _rev: string;
  title: string | null;
  slug: string | null;
  noIndex: boolean | null;
  description: string | null;
  heroCount: number | null;
  sectionCount: number | null;
  heroKey: string | null;
  heading: string | null;
  eyebrow: string | null;
  summary: string | null;
  provenance: { sourcePath?: string | null; sourceHash?: string | null } | null;
};

type CheckResult = {
  ok: true;
  origin: string;
  projectId: string;
  dataset: string;
  slug: string;
  publishedId: string;
  draftId: string;
  secretId: string;
  studioUrl: string;
  publishedHeading: string;
  draftHeadingBefore: string;
  draftHeadingAfter: string;
  anonymousStatus: number;
  missingStatus: number;
  invalidStatus: number;
  disallowedStatus: number;
  foreignStatus: number;
  enableStatus: number;
  draftStatus: number;
  refreshStatus: number;
  disableStatus: number;
  draftCacheControl: string;
  anonymousNoindex: true;
  draftNoindex: true;
  refreshNoindex: true;
  anonymousStega: false;
  draftStega: true;
  sitemapListsSlug: false;
  bypassCleared: true;
  residualDraftIsolated: true;
  viewerLeakChecked: boolean;
  cliLeakChecked: boolean;
  tokensDistinct: boolean;
  scriptCount: number;
  leakFound: false;
};

function fail(stage: string): never {
  console.error(stage);
  process.exit(1);
}

function statusCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const status = error.statusCode;
    if (typeof status === "number") return String(status);
  }
  return "error";
}

function cookieNames(response: Response): string[] {
  return response.headers.getSetCookie().flatMap((line) => {
    const pair = line.split(";", 1)[0] ?? "";
    const name = pair.split("=", 1)[0]?.trim() ?? "";
    return name ? [name] : [];
  });
}

function applySetCookies(jar: Map<string, string>, response: Response): Set<string> {
  const cleared = new Set<string>();
  for (const line of response.headers.getSetCookie()) {
    const semi = line.indexOf(";");
    const pair = (semi === -1 ? line : line.slice(0, semi)).trim();
    const eq = pair.indexOf("=");
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1);
    const attrs = line.slice(Math.max(semi, 0)).toLowerCase();
    const expiresPast = /expires=thu, 01 jan 1970/.test(attrs);
    const maxAgeZero = /max-age=0(?:\D|$)/.test(attrs);
    if (value.length === 0 || expiresPast || maxAgeZero) {
      jar.delete(name);
      cleared.add(name);
      continue;
    }
    jar.set(name, value);
    cleared.delete(name);
  }
  return cleared;
}

function cookieHeader(jar: Map<string, string>): string {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function redirectPath(response: Response, stage: string): string {
  const location = response.headers.get("location");
  if (!location) fail(`${stage}: missing-location`);
  let url: URL;
  try {
    url = new URL(location, ORIGIN);
  } catch {
    fail(`${stage}: bad-location`);
  }
  if (url.origin !== ORIGIN) fail(`${stage}: origin`);
  if (url.search !== "" || url.hash !== "") fail(`${stage}: query`);
  return url.pathname;
}

function hasRobotsNoindex(html: string): boolean {
  const meta = html.match(/<meta\b[^>]*>/gi) ?? [];
  return meta.some((tag) => {
    const robots = /name=["']robots["']/i.test(tag) || /name=["']googlebot["']/i.test(tag);
    return robots && /content=["'][^"']*noindex/i.test(tag);
  });
}

function cacheAllowsDraft(header: string | null): header is string {
  if (!header) return false;
  const value = header.toLowerCase();
  if (/\bpublic\b/.test(value)) return false;
  if (/s-maxage=[1-9]/.test(value)) return false;
  return /no-store|no-cache|private/.test(value);
}

function readViewerToken(): string | null {
  try {
    const text = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("SANITY_API_READ_TOKEN=")) continue;
      let value = trimmed.slice("SANITY_API_READ_TOKEN=".length).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      return value.length >= 20 ? value : null;
    }
  } catch {
    return null;
  }
  return null;
}

function scriptUrls(html: string): string[] {
  const urls = new Set<string>();
  for (const match of html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)) {
    const src = match[1];
    if (!src || src.startsWith("data:") || src.startsWith("blob:")) continue;
    let url: URL;
    try {
      url = new URL(src, ORIGIN);
    } catch {
      continue;
    }
    if (url.origin !== ORIGIN) continue;
    urls.add(url.href);
  }
  return [...urls];
}

function containsNeedle(haystack: string, needle: string): boolean {
  return needle.length >= 20 && haystack.includes(needle);
}

async function request(stage: string, url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(30_000),
      ...init,
    });
  } catch {
    fail(`${stage}: network`);
  }
}

function pageFields(heading: string) {
  return {
    title: TITLE,
    slug: { _type: "slug", current: SLUG },
    seo: {
      _type: "seo",
      title: TITLE,
      description: DESCRIPTION,
      noIndex: true,
    },
    sections: [
      {
        _type: "hero",
        _key: HERO_KEY,
        eyebrow: EYEBROW,
        heading,
        summary: SUMMARY,
      },
    ],
    provenance: {
      _type: "provenance",
      sourcePath: PATH,
      sourceHash: SOURCE_HASH,
    },
  };
}

function matchesShape(doc: FixtureDoc, heading: string): boolean {
  return (
    doc._type === "landingPage" &&
    doc.title === TITLE &&
    doc.slug === SLUG &&
    doc.noIndex === true &&
    doc.description === DESCRIPTION &&
    doc.heroCount === 1 &&
    doc.sectionCount === 1 &&
    doc.heroKey === HERO_KEY &&
    doc.heading === heading &&
    doc.eyebrow === EYEBROW &&
    doc.summary === SUMMARY &&
    doc.provenance?.sourcePath === PATH &&
    doc.provenance?.sourceHash === SOURCE_HASH
  );
}

function isDraftHeading(heading: string | null): heading is DraftHeading {
  return DRAFT_HEADINGS.some((candidate) => candidate === heading);
}

async function main(): Promise<void> {
  if (projectId !== "ls1p5cep" || dataset !== "development" || studioUrl !== STUDIO) {
    fail("project-boundary");
  }
  if (PUBLISHED_ID.includes(".") || !DRAFT_ID.startsWith("drafts.")) fail("fixture-id");

  const client = getCliClient({ apiVersion: "2026-02-01", perspective: "raw", useCdn: false });
  const configured = client.config();
  const cliToken = configured.token ?? "";
  if (configured.projectId !== projectId || configured.dataset !== dataset) fail("client-boundary");
  if (cliToken.length < 20) fail("cli-token-missing");

  const probe = await request("origin-probe", new URL("/api/draft-mode/enable", ORIGIN).href);
  const probeText = (await probe.text()).trim();
  if (probe.headers.getSetCookie().length > 0) fail("origin-probe: cookie");
  if (probe.status === 503 && probeText === "Draft preview is not configured.") {
    fail("origin-probe: preview-not-configured");
  }
  if (probe.status !== 401 || probeText !== "Invalid secret.") fail(`origin-probe: ${probe.status}`);

  const loaded = await loadFixtures(client);
  const published = loaded.find((doc) => doc._id === PUBLISHED_ID) ?? null;
  const draft = loaded.find((doc) => doc._id === DRAFT_ID) ?? null;
  if (published && !matchesShape(published, PUBLISHED_HEADING)) fail(`fixture-shape: ${PUBLISHED_ID}`);
  if (draft && (!isDraftHeading(draft.heading) || !matchesShape(draft, draft.heading))) {
    fail(`fixture-shape: ${DRAFT_ID}`);
  }

  try {
    if (!published) {
      await client.createIfNotExists(
        { _id: PUBLISHED_ID, _type: "landingPage", ...pageFields(PUBLISHED_HEADING) },
        { visibility: "sync" },
      );
    }
    if (!draft) {
      await client.createIfNotExists(
        { _id: DRAFT_ID, _type: "landingPage", ...pageFields(DRAFT_HEADINGS[0]) },
        { visibility: "sync" },
      );
    }
  } catch (error) {
    fail(`fixture-create: ${statusCode(error)}`);
  }

  const ready = await loadFixtures(client);
  const readyPublished = ready.find((doc) => doc._id === PUBLISHED_ID);
  const readyDraft = ready.find((doc) => doc._id === DRAFT_ID);
  if (!readyPublished || !matchesShape(readyPublished, PUBLISHED_HEADING)) {
    fail(`fixture-shape: ${PUBLISHED_ID}`);
  }
  if (!readyDraft || !isDraftHeading(readyDraft.heading) || !matchesShape(readyDraft, readyDraft.heading)) {
    fail(`fixture-shape: ${DRAFT_ID}`);
  }
  const draftHeadingBefore = readyDraft.heading;

  const secretDoc = await client.fetch<{ _id: string; _type: string } | null>(
    "*[_id == $id][0]{_id,_type}",
    { id: SECRET_ID },
  );
  if (secretDoc && secretDoc._type !== schemaType) fail(`secret-shape: ${SECRET_ID}`);
  const secret = randomBytes(32).toString("base64url");
  try {
    await client.createOrReplace(
      {
        _id: SECRET_ID,
        _type: schemaType,
        secret,
        studioUrl: STUDIO,
        source: SOURCE_HASH,
      },
      { visibility: "sync" },
    );
  } catch (error) {
    fail(`secret-create: ${statusCode(error)}`);
  }

  const anonymous = await readPage("anonymous-published", PATH);
  assertPublished(anonymous.html, anonymous.response, "anonymous-published");
  const sitemap = await request("sitemap", new URL("/sitemap.xml", ORIGIN).href);
  if (sitemap.status !== 200) fail(`sitemap: ${sitemap.status}`);
  const sitemapText = await sitemap.text();
  if (sitemapText.includes(SLUG)) fail("sitemap: lists-fixture");

  const missing = await request("missing-capability", new URL("/api/draft-mode/enable", ORIGIN).href);
  assertRejected(missing, "missing-capability", [401, 503]);
  const invalidUrl = previewUrl("not-the-owned-capability", PATH);
  const invalid = await request("invalid-capability", invalidUrl);
  assertRejected(invalid, "invalid-capability", [401, 503]);
  const disallowed = await request("disallowed-path", previewUrl(secret, "/contact"));
  assertRejected(disallowed, "disallowed-path", [400]);
  const foreign = await request(
    "foreign-path",
    previewUrl(secret, "https://evil.example/steal"),
  );
  assertRejected(foreign, "foreign-path", [400, 404]);
  if (foreign.headers.get("location")) fail("foreign-path: location");

  const enabled = await request("enable", previewUrl(secret, PATH));
  if (enabled.status !== 307 && enabled.status !== 308) {
    fail(`enable: ${enabled.status}`);
  }
  if (redirectPath(enabled, "enable") !== PATH) fail("enable: path");
  const jar = new Map<string, string>();
  applySetCookies(jar, enabled);
  if (!jar.has(BYPASS_COOKIE)) fail("enable: bypass-missing");

  const drafted = await readPage("draft-read", PATH, cookieHeader(jar));
  assertDraft(drafted.html, drafted.response, "draft-read", draftHeadingBefore);
  if (!cacheAllowsDraft(drafted.response.headers.get("cache-control"))) fail("draft-cache");
  const draftCacheControl = drafted.response.headers.get("cache-control") ?? "";

  const nextHeading: DraftHeading =
    draftHeadingBefore === DRAFT_HEADINGS[0] ? DRAFT_HEADINGS[1] : DRAFT_HEADINGS[0];
  try {
    await client
      .patch(DRAFT_ID)
      .set({ [`sections[_key=="${HERO_KEY}"].heading`]: nextHeading })
      .ifRevisionId(readyDraft._rev)
      .commit({ visibility: "sync" });
  } catch (error) {
    fail(`draft-heading-guard: ${statusCode(error)}`);
  }
  const changed = await loadFixtures(client);
  const changedDraft = changed.find((doc) => doc._id === DRAFT_ID);
  const changedPublished = changed.find((doc) => doc._id === PUBLISHED_ID);
  if (!changedDraft || changedDraft.heading !== nextHeading || changedDraft._rev === readyDraft._rev) {
    fail("draft-heading-guard: unchanged");
  }
  if (!changedPublished || changedPublished.heading !== PUBLISHED_HEADING) {
    fail("draft-heading-guard: published");
  }

  const refreshed = await readPage("draft-refresh", PATH, cookieHeader(jar));
  assertDraft(refreshed.html, refreshed.response, "draft-refresh", nextHeading);
  const anonymousAgain = await readPage("anonymous-during-draft", PATH);
  assertPublished(anonymousAgain.html, anonymousAgain.response, "anonymous-during-draft");

  const disabled = await request("disable", new URL(`/api/draft-mode/disable?path=${PATH}`, ORIGIN).href, {
    headers: { cookie: cookieHeader(jar) },
  });
  if (disabled.status !== 307 && disabled.status !== 308) fail(`disable: ${disabled.status}`);
  if (redirectPath(disabled, "disable") !== PATH) fail("disable: path");
  const cleared = applySetCookies(jar, disabled);
  if (!cleared.has(BYPASS_COOKIE) || jar.has(BYPASS_COOKIE)) fail("disable: bypass");

  const residual = await readPage(
    "residual-cookie",
    PATH,
    jar.size > 0 ? cookieHeader(jar) : undefined,
  );
  assertPublished(residual.html, residual.response, "residual-cookie");
  const anonymousFinal = await readPage("anonymous-final", PATH);
  assertPublished(anonymousFinal.html, anonymousFinal.response, "anonymous-final");

  const viewerToken = readViewerToken();
  if (!viewerToken) fail("viewer-token-unavailable");
  const tokensDistinct = viewerToken !== cliToken;
  if (!tokensDistinct) fail("token-separation");
  const surfaces = [
    anonymous.html,
    drafted.html,
    refreshed.html,
    anonymousAgain.html,
    anonymousFinal.html,
  ];
  const scripts = scriptUrls(drafted.html);
  for (const url of scripts) {
    const script = await request("script-fetch", url);
    if (script.status !== 200) fail(`script-fetch: ${script.status}`);
    surfaces.push(await script.text());
  }
  for (const surface of surfaces) {
    if (containsNeedle(surface, viewerToken)) fail("token-leak-viewer");
    if (containsNeedle(surface, cliToken)) fail("token-leak-cli");
  }

  const result: CheckResult = {
    ok: true,
    origin: ORIGIN,
    projectId,
    dataset,
    slug: SLUG,
    publishedId: PUBLISHED_ID,
    draftId: DRAFT_ID,
    secretId: SECRET_ID,
    studioUrl: STUDIO,
    publishedHeading: PUBLISHED_HEADING,
    draftHeadingBefore,
    draftHeadingAfter: nextHeading,
    anonymousStatus: anonymous.response.status,
    missingStatus: missing.status,
    invalidStatus: invalid.status,
    disallowedStatus: disallowed.status,
    foreignStatus: foreign.status,
    enableStatus: enabled.status,
    draftStatus: drafted.response.status,
    refreshStatus: refreshed.response.status,
    disableStatus: disabled.status,
    draftCacheControl,
    anonymousNoindex: true,
    draftNoindex: true,
    refreshNoindex: true,
    anonymousStega: false,
    draftStega: true,
    sitemapListsSlug: false,
    bypassCleared: true,
    residualDraftIsolated: true,
    viewerLeakChecked: true,
    cliLeakChecked: true,
    tokensDistinct: true,
    scriptCount: scripts.length,
    leakFound: false,
  };
  console.log(JSON.stringify(result));
}

async function loadFixtures(client: ReturnType<typeof getCliClient>): Promise<FixtureDoc[]> {
  try {
    const rows = await client.fetch<FixtureDoc[] | null>(FIXTURE_QUERY, {
      ids: [PUBLISHED_ID, DRAFT_ID],
    });
    return rows ?? [];
  } catch (error) {
    fail(`fixture-read: ${statusCode(error)}`);
  }
}

function previewUrl(secret: string, pathname: string): string {
  const url = new URL("/api/draft-mode/enable", ORIGIN);
  url.searchParams.set(urlSearchParamPreviewSecret, secret);
  url.searchParams.set(urlSearchParamPreviewPathname, pathname);
  url.searchParams.set(urlSearchParamPreviewPerspective, "drafts");
  return url.href;
}

async function readPage(
  stage: string,
  pathname: string,
  cookie?: string,
): Promise<{ response: Response; html: string }> {
  const response = await request(stage, new URL(pathname, ORIGIN).href, {
    headers: cookie ? { cookie } : undefined,
  });
  const html = await response.text();
  if (response.status !== 200) fail(`${stage}: ${response.status}`);
  return { response, html };
}

function assertPublished(html: string, response: Response, stage: string): void {
  if (!html.includes(PUBLISHED_HEADING)) fail(`${stage}: published-heading`);
  for (const heading of DRAFT_HEADINGS) {
    if (html.includes(heading)) fail(`${stage}: draft-heading`);
  }
  if (STEGA_CHARS.test(html)) fail(`${stage}: stega`);
  if (html.includes("visual-editing")) fail(`${stage}: visual-editing`);
  if (!hasRobotsNoindex(html)) fail(`${stage}: noindex`);
  const robotsHeader = response.headers.get("x-robots-tag");
  if (robotsHeader && !/noindex/i.test(robotsHeader)) fail(`${stage}: robots-header`);
}

function assertDraft(html: string, response: Response, stage: string, heading: DraftHeading): void {
  if (!html.includes(heading)) fail(`${stage}: draft-heading`);
  if (html.includes(PUBLISHED_HEADING)) fail(`${stage}: published-heading`);
  const other = DRAFT_HEADINGS.find((candidate) => candidate !== heading);
  if (other && html.includes(other)) fail(`${stage}: other-heading`);
  if (!STEGA_CHARS.test(html)) fail(`${stage}: stega-missing`);
  if (!hasRobotsNoindex(html)) fail(`${stage}: noindex`);
  const robotsHeader = response.headers.get("x-robots-tag");
  if (robotsHeader && !/noindex/i.test(robotsHeader)) fail(`${stage}: robots-header`);
}

function assertRejected(response: Response, stage: string, allowed: number[]): void {
  if (!allowed.includes(response.status)) fail(`${stage}: ${response.status}`);
  if (response.headers.getSetCookie().length > 0) fail(`${stage}: cookie`);
  if (cookieNames(response).includes(BYPASS_COOKIE)) fail(`${stage}: bypass`);
  if (cookieNames(response).includes(perspectiveCookieName)) fail(`${stage}: perspective`);
}

await main();
