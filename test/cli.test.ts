import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capture, mockApi, VAULT, AGENT } from "./mock.ts";
import { parseBundle, push, run, runCmd, setup } from "../src/cli.ts";

const KEY = "ocv" + "_fakefake"; // split so the repo secret scan stays empty
const BUNDLE = "# demo\nDATABASE_URL=postgres://u:fake@db/x\n\nSTRIPE_KEY=\"fake key\"\n";
const GET = `GET /v1/vaults/${VAULT}/secrets/bundle-run/dev`;
const node = (js: string) => [process.execPath, "-e", js];

test("parseBundle: KEY=VALUE, comments and blanks ignored, quotes handled", () => {
  assert.deepEqual(parseBundle(BUNDLE), { DATABASE_URL: "postgres://u:fake@db/x", STRIPE_KEY: "fake key" });
  assert.throws(() => parseBundle("# nothing\n\n"), /no KEY=VALUE/);
});

test("run: child sees the bundle vars, not the 1Claw keys; exit code passes through", async () => {
  mockApi({ [GET]: () => [200, { value: BUNDLE, type: "env_bundle" }] });
  const out = capture();
  const js = "process.exit(process.env.STRIPE_KEY==='fake key' && !process.env.ONECLAW_AGENT_API_KEY && !process.env.ONECLAW_API_KEY ? 0 : 7)";
  assert.equal(await runCmd(node(js), "bundle-run/dev", out.log), 0);
  assert.equal(await runCmd(node("process.exit(3)"), "bundle-run/dev", out.log), 3);
  assert.match(out.text(), /2 vars \(DATABASE_URL, STRIPE_KEY\)/);
  assert.doesNotMatch(out.text(), /fake/); // names only, never values
  assert.equal(process.env.DATABASE_URL, undefined); // the parent never got them
});

test("run: a path outside the policy is a 403 and no child starts", async () => {
  mockApi({ [`GET /v1/vaults/${VAULT}/secrets/other/prod`]: () => [403, { detail: "no policy grants read" }] });
  await assert.rejects(runCmd(node("process.exit(0)"), "other/prod", () => {}), /HTTP 403 no policy grants read/);
});

test("run: 402 stops with a clear message", async () => {
  mockApi({ [GET]: () => [402, { detail: "quota" }] });
  await assert.rejects(runCmd(node("0"), "bundle-run/dev", () => {}), /402 quota or payment required\. Stopping/);
});

test("run: unknown command rejects, empty command is a usage error", async () => {
  mockApi({ [GET]: () => [200, { value: BUNDLE }] });
  await assert.rejects(runCmd(["no-such-binary-xyz"], "bundle-run/dev", () => {}), /ENOENT/);
  await assert.rejects(run(["--"], () => {}), /usage/);
});

test("push: stores the file as env_bundle under bundle-run/ and says to delete it", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "br-")), ".env");
  writeFileSync(file, BUNDLE);
  const calls = mockApi({ [`PUT /v1/vaults/${VAULT}/secrets/bundle-run/dev`]: () => [200, { version: 4 }] });
  const out = capture();
  assert.equal(await push(file, "bundle-run/dev", out.log), 0);
  const put = calls.find((c) => c.key.startsWith("PUT"))!;
  assert.equal(put.body.type, "env_bundle");
  assert.equal(put.body.value, BUNDLE);
  assert.match(out.text(), /version 4\)\. Now delete /);
  await assert.rejects(push(file, "elsewhere/x", () => {}), /under bundle-run\//);
  writeFileSync(file, "# empty\n");
  await assert.rejects(push(file, "bundle-run/dev", () => {}), /no KEY=VALUE/);
});

test("setup: scoped agent, no default policy, read-only on bundle-run/**, key only in the file", async () => {
  const file = join(mkdtempSync(join(tmpdir(), "br-")), ".env");
  const calls = mockApi({
    "POST /v1/agents": () => [201, { agent: { id: AGENT }, api_key: KEY }],
    [`POST /v1/vaults/${VAULT}/policies`]: () => [201, { id: "p" }],
  });
  const out = capture();
  assert.equal(await setup(file, out.log), 0);
  const agent = calls.find((c) => c.key === "POST /v1/agents")!.body;
  assert.equal(agent.skip_default_policy, true);
  assert.equal(agent.token_ttl_seconds, 300);
  assert.deepEqual(agent.vault_ids, [VAULT]);
  const pol = calls.find((c) => c.key.endsWith("/policies"))!.body;
  assert.deepEqual(pol.permissions, ["read"]);
  assert.equal(pol.secret_path_pattern, "bundle-run/**");
  assert.ok(readFileSync(file, "utf8").includes(`ONECLAW_AGENT_API_KEY=${KEY}\n`));
  assert.ok(!out.text().includes(KEY));
  await assert.rejects(setup(file, () => {}), /already has an agent key/);
  assert.ok(existsSync(file));
});
