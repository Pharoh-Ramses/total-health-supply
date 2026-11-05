import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createWriteStream, readFileSync, type WriteStream } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { parseIntakeAck } from "@ths/backend/intake";

const exec = promisify(execFile);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "../../..");
const backendDir = path.join(repoRoot, "packages/backend");
const marketingDir = path.join(repoRoot, "apps/marketing");
const evidenceDir = path.join(repoRoot, "docs/marketing-evidence/M3");
const privateDir = "/tmp/m3-loopback";
const bun = "/tmp/bun-1.3.14/bin/bun";
const convexBin = path.join(repoRoot, "node_modules/.bin/convex");
const nextBin = path.join(repoRoot, "node_modules/.bin/next");
const cloudPort = 3220;
const sitePort = 3221;
const appPort = 3003;
const origin = `http://127.0.0.1:${appPort}`;
const blockedEnv = [
  "CONVEX_DEPLOYMENT",
  "CONVEX_DEPLOY_KEY",
  "CONVEX_DEPLOYMENT_TOKEN",
  "CONVEX_SELF_HOSTED_URL",
  "CONVEX_SELF_HOSTED_ADMIN_KEY",
  "CONVEX_URL",
  "CONVEX_SITE_URL",
  "SENDGRID_API_KEY",
  "INTAKE_BEARER",
  "INTAKE_SITE_URL",
  "INTAKE_ALLOWED_ORIGINS",
] as const;

const contactEmail = "m3-loopback@example.com";
const quoteEmail = "m3-quote@example.com";
const contactMessage = "Synthetic contact for local intake proof.";
const changedMessage = "Synthetic contact changed after the first record.";
const concurrentMessage = "Synthetic concurrent contact for local intake proof.";
const quoteMessage = "Synthetic quote for local intake proof.";

type TargetInfo = {
  deployment: string;
  deploymentName: string;
  cloudUrl: string;
  siteUrl: string;
  envKeys: string[];
};

type Obs = {
  name: string;
  status: number;
  body: unknown;
};

const children: ChildProcess[] = [];
let bearer = "";
let backend: ChildProcess | null = null;
let web: ChildProcess | null = null;

function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of blockedEnv) delete env[key];
  env.CONVEX_AGENT_MODE = "anonymous";
  env.NEXT_TELEMETRY_DISABLED = "1";
  for (const [key, value] of Object.entries(extra)) env[key] = value;
  return env;
}

function redact(text: string): string {
  return text
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/INTAKE_BEARER=\S+/g, "INTAKE_BEARER=[redacted]")
    .replace(/[A-Za-z0-9_.:|-]{8,}\|[A-Za-z0-9+/=_-]{8,}/g, "[redacted-admin-key]");
}

async function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

async function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" });
    const finish = (open: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
  });
}

function parseEnvFile(text: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function isAnonymousDeployment(value: string): boolean {
  const name = value.split(":").at(-1) ?? "";
  return /^anonymous-[A-Za-z0-9_-]+$/.test(name);
}

function isLoopbackUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "http:" &&
      (url.hostname === "127.0.0.1" || url.hostname === "localhost")
    );
  } catch {
    return false;
  }
}

function assertSafeTargetText(output: string, label: string): void {
  if (/cheerful-crow|convex\.cloud|Provisioned a (dev|prod|preview)/i.test(output)) {
    throw new Error(`${label} selected a cloud target. Stopped before trusting it.`);
  }
}

async function readBackendEnv(): Promise<Record<string, string> | null> {
  const file = path.join(backendDir, ".env.local");
  try {
    return parseEnvFile(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function refuseCloudFile(values: Record<string, string> | null, label: string): void {
  if (!values) return;
  const deployment = values.CONVEX_DEPLOYMENT ?? "";
  if (!deployment || !isAnonymousDeployment(deployment)) {
    throw new Error(`${label} does not name an anonymous local deployment. Refusing to continue.`);
  }
  for (const key of ["CONVEX_URL", "CONVEX_SITE_URL"] as const) {
    const value = values[key];
    if (value && !isLoopbackUrl(value)) {
      throw new Error(`${label} ${key} is not a loopback URL. Refusing to continue.`);
    }
  }
  const allowed = new Set(["CONVEX_DEPLOYMENT", "CONVEX_URL", "CONVEX_SITE_URL"]);
  for (const key of Object.keys(values)) {
    if (!allowed.has(key)) {
      throw new Error(`${label} contains unexpected key ${key}. Refusing to continue.`);
    }
  }
}

function attachLog(child: ChildProcess, log: WriteStream, bucket: string[]): void {
  const append = (chunk: Buffer) => {
    const text = chunk.toString();
    bucket.push(text);
    log.write(text);
  };
  child.stdout?.on("data", append);
  child.stderr?.on("data", append);
}

async function stopChild(child: ChildProcess | null): Promise<void> {
  if (!child?.pid || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
  const exited = await Promise.race([
    new Promise<boolean>((resolve) => child.once("exit", () => resolve(true))),
    delay(8_000).then(() => false),
  ]);
  if (!exited && child.pid) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
    await Promise.race([
      new Promise((resolve) => child.once("exit", resolve)),
      delay(2_000),
    ]);
  }
}

function startLogged(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  logName: string,
): { child: ChildProcess; output: string[] } {
  const output: string[] = [];
  const log = createWriteStream(path.join(privateDir, logName), { flags: "a" });
  const child = spawn(command, args, {
    cwd,
    env,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  attachLog(child, log, output);
  child.once("exit", () => log.end());
  children.push(child);
  return { child, output };
}

async function runLogged(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  logName: string,
  timeoutMs: number,
): Promise<{ code: number; output: string }> {
  const { child, output } = startLogged(command, args, cwd, env, logName);
  const code = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => {
      void stopChild(child).then(() => reject(new Error(`${logName} timed out`)));
    }, timeoutMs);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("exit", (status) => {
      clearTimeout(timer);
      resolve(status ?? 1);
    });
  });
  return { code, output: output.join("") };
}

async function waitForLog(output: string[], pattern: RegExp, timeoutMs: number, label: string): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const text = output.join("");
    assertSafeTargetText(text, label);
    if (pattern.test(text)) return;
    await delay(250);
  }
  throw new Error(`timed out waiting for ${label}`);
}

function isolatedEnvFile(): string {
  return path.join(backendDir, ".env.m3-local");
}

function devArgs(): string[] {
  return [
    "dev",
    "--env-file",
    isolatedEnvFile(),
    "--typecheck",
    "disable",
    "--codegen",
    "disable",
    "--tail-logs",
    "disable",
    "--local-cloud-port",
    String(cloudPort),
    "--local-site-port",
    String(sitePort),
  ];
}

async function waitUntilClosed(port: number): Promise<void> {
  const start = Date.now();
  while (await portOpen(port)) {
    if (Date.now() - start > 20_000) throw new Error(`port ${port} stayed open`);
    await delay(200);
  }
}

async function listener(port: number): Promise<{ name: string; pid: number } | null> {
  const { stdout } = await exec("ss", ["-ltnp", `sport = :${port}`]);
  const match = stdout.match(/users:\(\("([^"]+)",pid=(\d+)/);
  if (!match?.[1] || !match[2]) return null;
  return { name: match[1], pid: Number(match[2]) };
}

async function stopOwnedBackend(): Promise<void> {
  const owner = await listener(cloudPort);
  if (!owner) return;
  if (!owner.name.startsWith("convex-local")) {
    throw new Error(`port ${cloudPort} is held by ${owner.name}`);
  }
  const response = await fetch(`http://127.0.0.1:${cloudPort}/instance_name`);
  const instance = (await response.text()).trim();
  if (!instance.startsWith("anonymous-")) {
    throw new Error("port 3220 is not an anonymous local Convex backend");
  }
  process.kill(owner.pid, "SIGTERM");
  const start = Date.now();
  while (await portOpen(cloudPort)) {
    if (Date.now() - start > 8_000) {
      process.kill(owner.pid, "SIGKILL");
      break;
    }
    await delay(200);
  }
  await waitUntilClosed(cloudPort);
  await waitUntilClosed(sitePort);
}

async function ensureAnonymousTarget(existedBefore: boolean): Promise<TargetInfo> {
  let current = await readBackendEnv();
  refuseCloudFile(current, "packages/backend/.env.local");
  if (!current) {
    const probe = await runLogged(
      convexBin,
      [
        "dev",
        "--once",
        "--skip-push",
        "--typecheck",
        "disable",
        "--codegen",
        "disable",
        "--tail-logs",
        "disable",
        "--local-cloud-port",
        String(cloudPort),
        "--local-site-port",
        String(sitePort),
      ],
      backendDir,
      childEnv(),
      "convex-skip-push.log",
      180_000,
    );
    assertSafeTargetText(probe.output, "anonymous provisioning");
    if (probe.code !== 0) {
      throw new Error(`anonymous provisioning failed (${probe.code}): ${redact(probe.output).slice(-800)}`);
    }
    if (!probe.output.includes("No Convex account") || !probe.output.includes("127.0.0.1")) {
      throw new Error("provisioning did not announce an anonymous loopback deployment");
    }
    await stopOwnedBackend();
    current = await readBackendEnv();
    if (!current) throw new Error("provisioning did not write packages/backend/.env.local");
    if (!existedBefore) refuseCloudFile(current, "packages/backend/.env.local");
  }
  refuseCloudFile(current, "packages/backend/.env.local");
  const deployment = current?.CONVEX_DEPLOYMENT ?? "";
  const cloudUrl = current?.CONVEX_URL ?? `http://127.0.0.1:${cloudPort}`;
  const siteUrl = current?.CONVEX_SITE_URL ?? `http://127.0.0.1:${sitePort}`;
  if (!isLoopbackUrl(cloudUrl) || !isLoopbackUrl(siteUrl)) {
    throw new Error("local Convex URLs are not loopback");
  }
  if (new URL(cloudUrl).port !== String(cloudPort) || new URL(siteUrl).port !== String(sitePort)) {
    throw new Error(`local Convex ports were ${cloudUrl} and ${siteUrl}, expected ${cloudPort}/${sitePort}`);
  }
  await writeFile(isolatedEnvFile(), `CONVEX_DEPLOYMENT=${deployment}\n`, { mode: 0o600 });
  const deploymentName = deployment.split(":").at(-1) ?? "";
  return {
    deployment,
    deploymentName,
    cloudUrl,
    siteUrl,
    envKeys: Object.keys(current ?? {}).sort(),
  };
}

async function startDev(): Promise<void> {
  const running = startLogged(convexBin, devArgs(), backendDir, childEnv(), "convex-dev.log");
  backend = running.child;
  await waitForLog(running.output, /Convex functions ready/, 180_000, "convex dev");
  const text = running.output.join("");
  if (!text.includes("No Convex account") || !text.includes("127.0.0.1")) {
    throw new Error("convex dev did not announce an anonymous loopback deployment");
  }
}

async function setFixtureBearer(): Promise<string[]> {
  bearer = randomBytes(32).toString("hex");
  const file = path.join(privateDir, "bearer.txt");
  await writeFile(file, bearer, { mode: 0o600 });
  const set = await runLogged(
    convexBin,
    ["env", "--env-file", isolatedEnvFile(), "set", "INTAKE_BEARER", "--from-file", file],
    backendDir,
    childEnv(),
    "convex-env-set.log",
    90_000,
  );
  assertSafeTargetText(set.output, "env set");
  if (set.code !== 0 || !set.output.includes("Successfully set") || !set.output.includes("anonymous")) {
    throw new Error(`could not set the fixture bearer on the anonymous deployment (${set.code})`);
  }
  if (set.output.includes(bearer)) {
    throw new Error("convex env set printed the fixture bearer");
  }
  const list = await runLogged(
    convexBin,
    ["env", "--env-file", isolatedEnvFile(), "list"],
    backendDir,
    childEnv(),
    "convex-env-list.log",
    90_000,
  );
  assertSafeTargetText(list.output, "env list");
  if (list.code !== 0) throw new Error("convex env list failed");
  const names = list.output
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => line.slice(0, line.indexOf("=")));
  if (!names.includes("INTAKE_BEARER")) throw new Error("fixture bearer was not present after env set");
  if (names.includes("SENDGRID_API_KEY")) {
    const removed = await runLogged(
      convexBin,
      ["env", "--env-file", isolatedEnvFile(), "remove", "SENDGRID_API_KEY"],
      backendDir,
      childEnv(),
      "convex-env-remove-sendgrid.log",
      90_000,
    );
    if (removed.code !== 0) throw new Error("local deployment had SENDGRID_API_KEY and removal failed");
    throw new Error("local deployment had SENDGRID_API_KEY; removed it and stopped");
  }
  return names;
}

async function rebuildMarketingIfNeeded(): Promise<"reused" | "rebuilt"> {
  const sources = [
    path.join(marketingDir, "lib/intake-server.ts"),
    path.join(marketingDir, "lib/post-intake.ts"),
    path.join(backendDir, "convex/intakePayload.ts"),
    path.join(marketingDir, "app/api/intake/route.ts"),
  ];
  let newest = 0;
  for (const source of sources) newest = Math.max(newest, (await stat(source)).mtimeMs);
  const stamp = `${origin}\nhttp://127.0.0.1:3000\n${newest}\n`;
  const stampPath = path.join(privateDir, "build-origin");
  let built = 0;
  try {
    built = (await stat(path.join(marketingDir, ".next/BUILD_ID"))).mtimeMs;
  } catch {
    built = 0;
  }
  let stamped = "";
  try {
    stamped = await readFile(stampPath, "utf8");
  } catch {
    stamped = "";
  }
  if (built >= newest && stamped === stamp) return "reused";
  const build = await runLogged(
    bun,
    ["run", "build"],
    marketingDir,
    childEnv({
      NEXT_PUBLIC_MARKETING_URL: origin,
      NEXT_PUBLIC_SHOP_URL: "http://127.0.0.1:3000",
    }),
    "marketing-build.log",
    300_000,
  );
  if (build.code !== 0) {
    throw new Error(`marketing build failed: ${redact(build.output).slice(-800)}`);
  }
  await writeFile(stampPath, stamp);
  return "rebuilt";
}

async function startMarketing(siteUrl: string): Promise<void> {
  const running = startLogged(
    nextBin,
    ["start", "--hostname", "127.0.0.1", "--port", String(appPort)],
    marketingDir,
    childEnv({
      INTAKE_ALLOWED_ORIGINS: origin,
      INTAKE_BEARER: bearer,
      INTAKE_LOCAL_NETWORK_ID: "m3-loopback",
      INTAKE_SITE_URL: siteUrl,
      NEXT_PUBLIC_MARKETING_URL: origin,
      NEXT_PUBLIC_SHOP_URL: "http://127.0.0.1:3000",
    }),
    "marketing-start.log",
  );
  web = running.child;
  const start = Date.now();
  while (Date.now() - start < 60_000) {
    if (running.child.exitCode !== null) {
      throw new Error(`marketing server exited: ${redact(running.output.join("")).slice(-800)}`);
    }
    try {
      const response = await fetch(`${origin}/contact`);
      if (response.status > 0) {
        await response.arrayBuffer();
        return;
      }
    } catch {
      await delay(250);
    }
  }
  throw new Error("marketing server did not accept connections");
}

async function readJsonResponse(response: Response): Promise<{ status: number; body: unknown; text: string }> {
  const text = await response.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: response.status, body, text };
}

async function postMarketing(
  payload: unknown,
  headers: Record<string, string>,
  raw?: string,
): Promise<{ status: number; body: unknown; text: string }> {
  const response = await fetch(`${origin}/api/intake`, {
    method: "POST",
    headers,
    body: raw ?? JSON.stringify(payload),
  });
  return readJsonResponse(response);
}

function contactBody(attemptId: string, message: string, subject = "M3 loopback contact") {
  return {
    attemptId,
    website: "",
    intake: {
      kind: "contact",
      name: "M3 Loopback",
      email: contactEmail,
      subject,
      message,
    },
  };
}

function quoteBody(attemptId: string) {
  return {
    attemptId,
    website: "",
    intake: {
      kind: "quote",
      organization: "M3 Loopback Clinic",
      name: "M3 Loopback",
      email: quoteEmail,
      message: quoteMessage,
      practiceContext: "urgent care",
      productContext: "exam gloves",
      lines: [{ label: "Exam gloves", quantity: "2", unit: "box" }],
    },
  };
}

function marketingHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return { "content-type": "application/json", origin, ...extra };
}

async function postConvex(
  url: string,
  pathname: string,
  authorization: string | null,
  payload: unknown,
): Promise<{ status: number; body: unknown; text: string }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (authorization !== null) headers.authorization = authorization;
  const response = await fetch(new URL(pathname, url), {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  return readJsonResponse(response);
}

async function recent(): Promise<{ status: number; body: unknown; text: string }> {
  return postConvex(targetSite(), "/intake/recent", `Bearer ${bearer}`, {});
}

async function receipt(receiptId: string, authorization: string | null): Promise<{ status: number; body: unknown; text: string }> {
  return postConvex(targetSite(), "/intake/receipt", authorization, { receiptId });
}

let site = "";
function targetSite(): string {
  return site;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function ackOf(body: unknown): { outcome: string; receiptId?: string; notice?: string } | null {
  const parsed = parseIntakeAck(body);
  if (!parsed) return null;
  if (parsed.outcome === "recorded" || parsed.outcome === "replay") {
    return parsed;
  }
  return { outcome: parsed.outcome };
}

function receiptIds(body: unknown): string[] {
  const record = asRecord(body);
  if (!record || !Array.isArray(record.requests)) return [];
  return record.requests.flatMap((entry) => {
    const row = asRecord(entry);
    return row && typeof row.receiptId === "string" ? [row.receiptId] : [];
  });
}

function assertNoSecrets(text: string): void {
  assert.equal(text.includes(contactEmail), false);
  assert.equal(text.includes(quoteEmail), false);
  assert.equal(text.includes(contactMessage), false);
  assert.equal(text.includes(changedMessage), false);
  assert.equal(text.includes(concurrentMessage), false);
  assert.equal(text.includes(quoteMessage), false);
}

async function publicCall(cloudUrl: string, kind: "query" | "mutation" | "action", functionPath: string, args: unknown) {
  const response = await fetch(`${cloudUrl}/api/${kind}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: functionPath, format: "json", args }),
  });
  const result = await readJsonResponse(response);
  assertNoSecrets(result.text);
  const record = asRecord(result.body);
  const accepted = record?.status === "success";
  return {
    name: `${kind} ${functionPath}`,
    status: result.status,
    functionStatus: typeof record?.status === "string" ? record.status : null,
    errorMessage: typeof record?.errorMessage === "string" ? record.errorMessage.slice(0, 180) : null,
    accepted,
  };
}

function sourceOrder(file: string, earlier: string, later: string): boolean {
  const text = readFileSync(file, "utf8");
  const authAt = text.indexOf(earlier);
  const readAt = text.indexOf(later);
  return authAt >= 0 && readAt > authAt;
}

async function main(): Promise<void> {
  await mkdir(privateDir, { recursive: true, mode: 0o700 });
  const inherited = blockedEnv.filter((key) => process.env[key]);
  if (!(await portFree(appPort))) throw new Error(`port ${appPort} is already in use`);
  if (!(await portFree(cloudPort)) || !(await portFree(sitePort))) await stopOwnedBackend();
  if (!(await portFree(cloudPort)) || !(await portFree(sitePort))) {
    throw new Error(`port ${cloudPort} or ${sitePort} is already in use`);
  }
  const port3002 = await portOpen(3002);
  const envBefore = await readBackendEnv();
  const existedBefore = envBefore !== null;
  refuseCloudFile(envBefore, "packages/backend/.env.local");

  const malformed = [
    { outcome: "recorded" },
    { outcome: "recorded", receiptId: "", notice: "pending" },
    { outcome: "replay", receiptId: "jd7recorded", notice: "delivered" },
    { error: "upstream unavailable" },
  ];
  for (const sample of malformed) assert.equal(parseIntakeAck(sample), null);

  const target = await ensureAnonymousTarget(existedBefore);
  site = target.siteUrl;
  await startDev();
  const envNames = await setFixtureBearer();
  const build = await rebuildMarketingIfNeeded();
  await startMarketing(target.siteUrl);

  const observations: Obs[] = [];
  const contactAttempt = randomUUID();
  const first = await postMarketing(contactBody(contactAttempt, contactMessage), marketingHeaders());
  observations.push({ name: "contact recorded", status: first.status, body: ackOf(first.body) });
  const firstAck = ackOf(first.body);
  assert.equal(first.status, 200);
  assert.equal(firstAck?.outcome, "recorded");
  assert.equal(firstAck?.notice, "unconfigured");
  const contactReceipt = firstAck?.receiptId ?? "";
  assert.match(contactReceipt, /^[a-z0-9]+$/);

  const replay = await postMarketing(contactBody(contactAttempt, contactMessage), marketingHeaders());
  observations.push({ name: "contact replay", status: replay.status, body: ackOf(replay.body) });
  const replayAck = ackOf(replay.body);
  assert.equal(replay.status, 200);
  assert.equal(replayAck?.outcome, "replay");
  assert.equal(replayAck?.receiptId, contactReceipt);
  assert.equal(replayAck?.notice, "unconfigured");

  const conflict = await postMarketing(contactBody(contactAttempt, changedMessage), marketingHeaders());
  observations.push({ name: "contact conflict", status: conflict.status, body: ackOf(conflict.body) });
  assert.equal(conflict.status, 409);
  assert.equal(ackOf(conflict.body)?.outcome, "conflict");

  const stored = await receipt(contactReceipt, `Bearer ${bearer}`);
  observations.push({ name: "private receipt", status: stored.status, body: { found: asRecord(asRecord(stored.body)?.receipt) !== null } });
  assert.equal(stored.status, 200);
  const storedReceipt = asRecord(asRecord(stored.body)?.receipt);
  const storedIntake = asRecord(storedReceipt?.intake);
  assert.equal(storedIntake?.email, contactEmail);
  assert.equal(storedIntake?.message, contactMessage);
  assert.equal(storedReceipt?.notice, "unconfigured");
  assert.equal(storedReceipt?.receiptId, contactReceipt);

  const quoteAttempt = randomUUID();
  const quote = await postMarketing(quoteBody(quoteAttempt), marketingHeaders());
  observations.push({ name: "quote recorded", status: quote.status, body: ackOf(quote.body) });
  const quoteAck = ackOf(quote.body);
  assert.equal(quote.status, 200);
  assert.equal(quoteAck?.outcome, "recorded");
  assert.equal(quoteAck?.notice, "unconfigured");
  const quoteReceipt = quoteAck?.receiptId ?? "";
  const quoteStored = await receipt(quoteReceipt, `Bearer ${bearer}`);
  const quoteRow = asRecord(asRecord(quoteStored.body)?.receipt);
  const quoteIntake = asRecord(quoteRow?.intake);
  assert.equal(quoteStored.status, 200);
  assert.equal(quoteIntake?.email, quoteEmail);
  assert.equal(quoteIntake?.organization, "M3 Loopback Clinic");
  assert.equal(quoteIntake?.message, quoteMessage);
  const lines = quoteIntake?.lines;
  assert.equal(Array.isArray(lines) && lines.length === 1, true);

  const concurrentAttempt = randomUUID();
  const concurrentPayload = contactBody(concurrentAttempt, concurrentMessage, "M3 concurrent contact");
  const pair = await Promise.all([
    postMarketing(concurrentPayload, marketingHeaders()),
    postMarketing(concurrentPayload, marketingHeaders()),
  ]);
  const pairAcks = pair.map((item) => ackOf(item.body));
  observations.push({
    name: "concurrent contact",
    status: pair[0]?.status ?? 0,
    body: pair.map((item, index) => ({ status: item.status, ack: pairAcks[index] })),
  });
  assert.equal(pair[0]?.status, 200);
  assert.equal(pair[1]?.status, 200);
  assert.equal(pairAcks[0]?.receiptId, pairAcks[1]?.receiptId);
  assert.deepEqual(
    pairAcks.map((item) => item?.outcome).sort(),
    ["recorded", "replay"],
  );
  const concurrentReceipt = pairAcks[0]?.receiptId ?? "";
  const concurrentStored = await receipt(concurrentReceipt, `Bearer ${bearer}`);
  const concurrentRow = asRecord(asRecord(concurrentStored.body)?.receipt);
  assert.equal(concurrentRow?.notice, "unconfigured");
  assert.equal(asRecord(concurrentRow?.intake)?.message, concurrentMessage);

  const beforeIds = receiptIds((await recent()).body);
  const unauthorized = [
    await postConvex(target.siteUrl, "/intake", null, { attemptId: randomUUID(), canonical: "{}", rateKey: "ab".repeat(32) }),
    await postConvex(target.siteUrl, "/intake", "Bearer not-the-fixture", { attemptId: randomUUID() }),
    await postConvex(target.siteUrl, "/intake/recent", null, {}),
    await postConvex(target.siteUrl, "/intake/receipt", null, { receiptId: contactReceipt }),
    await postConvex(target.siteUrl, "/intake/receipt", "Bearer not-the-fixture", { receiptId: contactReceipt }),
  ];
  for (const [index, item] of unauthorized.entries()) {
    observations.push({ name: `unauthorized ${index + 1}`, status: item.status, body: item.body });
    assert.equal(item.status, 401);
    assert.deepEqual(item.body, { outcome: "unavailable" });
    assertNoSecrets(item.text);
  }
  const afterIds = receiptIds((await recent()).body);
  assert.deepEqual(afterIds, beforeIds);

  const headers = await recent();
  observations.push({ name: "recent headers", status: headers.status, body: { count: receiptIds(headers.body).length } });
  assert.equal(headers.status, 200);
  assertNoSecrets(headers.text);
  const headerRows = asRecord(headers.body)?.requests;
  assert.equal(Array.isArray(headerRows), true);
  for (const row of headerRows as unknown[]) {
    const record = asRecord(row);
    assert.ok(record);
    assert.deepEqual(Object.keys(record).sort(), ["kind", "label", "notice", "receiptId", "recordedAt"]);
  }
  assert.equal(beforeIds.includes(contactReceipt), true);
  assert.equal(receiptIds(headers.body).includes(quoteReceipt), true);

  const rejected = [
    await postMarketing(contactBody(randomUUID(), contactMessage), { "content-type": "application/json" }),
    await postMarketing(contactBody(randomUUID(), contactMessage), marketingHeaders({ origin: "https://evil.example" })),
    await postMarketing(
      { ...contactBody(randomUUID(), contactMessage), website: "https://spam.example" },
      marketingHeaders(),
    ),
    await postMarketing(null, marketingHeaders(), "{"),
    await postMarketing(contactBody(randomUUID(), contactMessage), { origin }, "{\"attemptId\":\"x\"}"),
  ];
  const rejectedNames = ["missing origin", "foreign origin", "honeypot", "malformed json", "text body"];
  const rejectedExpected = [403, 403, 400, 400, 415];
  for (const [index, item] of rejected.entries()) {
    observations.push({ name: rejectedNames[index] ?? "rejected", status: item.status, body: ackOf(item.body) });
    assert.equal(item.status, rejectedExpected[index]);
  }
  const afterRejectIds = receiptIds((await recent()).body);
  assert.deepEqual(afterRejectIds, beforeIds);

  await delay(1_500);
  const still = await receipt(contactReceipt, `Bearer ${bearer}`);
  const stillRow = asRecord(asRecord(still.body)?.receipt);
  assert.equal(stillRow?.notice, "unconfigured");
  assert.equal(asRecord(stillRow?.intake)?.message, contactMessage);

  await stopChild(backend);
  backend = null;
  await stopOwnedBackend();
  await startDev();
  const preserved = await receipt(contactReceipt, `Bearer ${bearer}`);
  observations.push({
    name: "restarted receipt",
    status: preserved.status,
    body: { notice: asRecord(asRecord(preserved.body)?.receipt)?.notice },
  });
  const preservedRow = asRecord(asRecord(preserved.body)?.receipt);
  assert.equal(preserved.status, 200);
  assert.equal(preservedRow?.receiptId, contactReceipt);
  assert.equal(asRecord(preservedRow?.intake)?.message, contactMessage);
  assert.equal(asRecord(preservedRow?.intake)?.email, contactEmail);
  assert.equal(preservedRow?.notice, "unconfigured");

  const publicApi = [
    await publicCall(target.cloudUrl, "query", "storefronts:stats", { storefrontSlug: "ths" }),
    await publicCall(target.cloudUrl, "mutation", "intake:accept", {}),
    await publicCall(target.cloudUrl, "query", "intake:listRecent", {}),
    await publicCall(target.cloudUrl, "query", "intake:read", { receiptId: contactReceipt }),
    await publicCall(target.cloudUrl, "action", "intake:notify", { id: contactReceipt }),
  ];
  assert.equal(publicApi[0]?.accepted, true);
  for (const call of publicApi.slice(1)) assert.equal(call.accepted, false);

  const pages = ["/contact", "/request-a-quote", "/how-ordering-works", "/urgent-care-solutions", "/privacy-policy", "/"];
  const pageStatus: Record<string, number> = {};
  for (const page of pages) {
    const response = await fetch(`${origin}${page}`);
    pageStatus[page] = response.status;
    await response.arrayBuffer();
  }
  assert.equal(pageStatus["/contact"], 200);
  assert.equal(pageStatus["/request-a-quote"], 200);
  assert.equal(pageStatus["/how-ordering-works"], 200);

  const smoke = await runLogged(
    bun,
    ["x", "tsx", "scripts/route-smoke.ts"],
    marketingDir,
    childEnv({ SMOKE_BASE: origin, NEXT_PUBLIC_SHOP_URL: "http://127.0.0.1:3000" }),
    "route-smoke.log",
    60_000,
  );
  if (smoke.code !== 0) throw new Error(`route smoke failed: ${redact(smoke.output).slice(-800)}`);

  const wmsRoot = path.join(repoRoot, "apps/wms");
  assert.equal(
    sourceOrder(path.join(wmsRoot, "app/(portal)/intake/page.tsx"), "requireWmsAccess()", "readRecentIntake("),
    true,
  );
  assert.equal(
    sourceOrder(
      path.join(wmsRoot, "app/(portal)/intake/[receiptId]/page.tsx"),
      "requireWmsAccess()",
      "readIntakeReceipt(",
    ),
    true,
  );
  for (const relative of ["app/(portal)/layout.tsx", "app/(portal)/template.tsx"]) {
    const source = readFileSync(path.join(wmsRoot, relative), "utf8");
    assert.equal(source.includes("await requireWmsAccess()"), true, relative);
    assert.equal(source.includes("read-intake"), false, relative);
  }

  await stopChild(backend);
  backend = null;
  await stopChild(web);
  web = null;
  await stopOwnedBackend();
  refuseCloudFile(await readBackendEnv(), "packages/backend/.env.local");

  const codegen = await runLogged(
    convexBin,
    ["codegen", "--typecheck", "disable"],
    backendDir,
    childEnv(),
    "convex-codegen.log",
    180_000,
  );
  assertSafeTargetText(codegen.output, "codegen");
  if (codegen.code !== 0) throw new Error(`codegen failed: ${redact(codegen.output).slice(-800)}`);
  const generated = await readFile(path.join(backendDir, "convex/_generated/api.d.ts"), "utf8");
  assert.equal(generated.includes("intake: typeof intake"), true);
  const diff = await exec("git", ["diff", "--stat", "--", "packages/backend/convex/_generated"], { cwd: repoRoot });

  const head = (await exec("git", ["rev-parse", "HEAD"], { cwd: repoRoot })).stdout.trim();
  const bunVersion = (await exec(bun, ["--version"])).stdout.trim();
  const report = {
    head,
    bun: bunVersion,
    port3002LeftAlone: true,
    port3002ListeningBefore: port3002,
    inheritedSelectorsCleared: inherited,
    envLocalExistedBefore: existedBefore,
    target: {
      deployment: target.deployment,
      deploymentName: target.deploymentName,
      cloudUrl: target.cloudUrl,
      siteUrl: target.siteUrl,
      envKeys: target.envKeys,
    },
    convexEnvNames: envNames,
    marketingBuild: build,
    marketingOrigin: origin,
    observations,
    publicApi,
    pageStatus,
    routeSmoke: "marketing route smoke ok",
    restartPreservedReceipt: contactReceipt,
    codegenExit: codegen.code,
    generatedDiff: diff.stdout.trim(),
    wmsClerkUi: "not exercised",
    sendgrid: "not configured",
  };
  await mkdir(evidenceDir, { recursive: true });
  await writeFile(path.join(evidenceDir, "loopback.json"), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(path.join(evidenceDir, "loopback.md"), renderMarkdown(report));
  console.log(`m3 loopback ok ${target.deploymentName} receipt ${contactReceipt}`);
}

function renderMarkdown(report: {
  head: string;
  bun: string;
  port3002ListeningBefore: boolean;
  inheritedSelectorsCleared: string[];
  envLocalExistedBefore: boolean;
  target: TargetInfo;
  convexEnvNames: string[];
  marketingBuild: string;
  marketingOrigin: string;
  observations: Obs[];
  publicApi: Array<{ name: string; status: number; functionStatus: string | null; errorMessage: string | null; accepted: boolean }>;
  pageStatus: Record<string, number>;
  generatedDiff: string;
  restartPreservedReceipt: string;
}): string {
  const rows = report.observations
    .map((item) => `| ${item.name} | ${item.status} | ${JSON.stringify(item.body)} |`)
    .join("\n");
  const publicRows = report.publicApi
    .map((item) => `| ${item.name} | ${item.status} | ${item.functionStatus ?? ""} | ${item.accepted} | ${(item.errorMessage ?? "").replace(/\s+/g, " ")} |`)
    .join("\n");
  const pages = Object.entries(report.pageStatus)
    .map(([page, status]) => `| ${page} | ${status} |`)
    .join("\n");
  return `# M3 local intake loopback

This run used the worktree at \`${repoRoot}\` on \`feat/marketing-m3\`, HEAD \`${report.head}\` at the start of the run. Bun ${report.bun}. The shared catalog deployment was not selected. No SendGrid credential was loaded. Port 3002 was not bound by this check${report.port3002ListeningBefore ? " and was already listening" : " and was not listening"}.

## Target

\`packages/backend/.env.local\` ${report.envLocalExistedBefore ? "already existed and named an anonymous deployment" : "was absent"}. Inherited selector names cleared for every child process: ${report.inheritedSelectorsCleared.length ? report.inheritedSelectorsCleared.join(", ") : "none were set"}. \`CONVEX_AGENT_MODE=anonymous\`.

The selected deployment is \`${report.target.deployment}\`. Cloud URL \`${report.target.cloudUrl}\`. HTTP actions URL \`${report.target.siteUrl}\`. Env file keys: ${report.target.envKeys.join(", ")}. Convex function env names: ${report.convexEnvNames.join(", ")}. The fixture bearer and admin key are not recorded.

Marketing ${report.marketingBuild} and served ${report.marketingOrigin}. Commands, from the repo root, with those selectors unset:

\`\`\`
${convexBin} dev --once --skip-push --typecheck disable --codegen disable --tail-logs disable --local-cloud-port ${cloudPort} --local-site-port ${sitePort}
${convexBin} dev --env-file packages/backend/.env.m3-local --typecheck disable --codegen disable --tail-logs disable --local-cloud-port ${cloudPort} --local-site-port ${sitePort}
${convexBin} env --env-file packages/backend/.env.m3-local set INTAKE_BEARER --from-file <private-file>
${nextBin} start --hostname 127.0.0.1 --port ${appPort}
${bun} x tsx scripts/route-smoke.ts
${convexBin} codegen --typecheck disable
\`\`\`

The first command runs only when \`.env.local\` is absent. Later Convex dev and env commands pass the isolated env file. Codegen reads the anonymous \`.env.local\` because this CLI has no \`--env-file\` on \`codegen\`. Private CLI logs stayed in \`/tmp/m3-loopback\`.

## Results

| Check | HTTP | Body |
| --- | --- | --- |
${rows}

The contact and quote receipts matched the stored email, message, organization, and line. The changed-body response was 409 and the stored contact message stayed the original text. The two concurrent posts returned one \`recorded\` and one \`replay\` for the same receipt. Unauthorized ingress and recovery returned 401 \`{"outcome":"unavailable"}\` and did not add a receipt. Recent headers omitted email and message. After about 1.5 seconds, and again after a backend restart, notice remained \`unconfigured\`. Restart preserved receipt \`${report.restartPreservedReceipt}\`.

| Public call | HTTP | Function status | Accepted | Error |
| --- | --- | --- | --- | --- |
${publicRows}

\`storefronts:stats\` is the public control on this empty local deployment. The internal intake paths were not accepted and their bodies did not contain the fixture messages.

| Page | Status |
| --- | --- |
${pages}

\`/urgent-care-solutions\` and \`/privacy-policy\` are the draft business pages. Their statuses above are the live responses. Route smoke printed \`marketing route smoke ok\`.

Generated diff for \`packages/backend/convex/_generated\`: ${report.generatedDiff || "none"}.

## Boundaries

WMS \`/intake\` and \`/intake/[receiptId]\` call \`requireWmsAccess()\` before the private readers. The portal layout does too. Clerk sign-in was not exercised, so this is source order evidence, not a signed-in WMS page proof.

\`parseIntakeAck\` rejects a recorded or replay object without a nonempty receipt and a known notice. That check lives in the shared parser used by the browser poster and the Next handler. The four malformed samples return null in this process. The production server was rebuilt from that source when the previous build was older. Browser keyboard, media, and performance checks were not run.

Convex-test was not used as the persistence proof. The rows above were read back through the bearer-protected HTTP endpoints on the local backend.
`;
}

async function shutdown(code: number): Promise<void> {
  for (const child of children) await stopChild(child);
  process.exit(code);
}

process.on("SIGINT", () => void shutdown(1));
process.on("SIGTERM", () => void shutdown(1));

main()
  .then(async () => shutdown(0))
  .catch(async (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(redact(message));
    await shutdown(1);
  });
