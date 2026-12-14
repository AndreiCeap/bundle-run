// The one live test (ONECLAW_SMOKE=1, real keys in .env). About 8 API calls.
// Pushes a fake bundle, runs a child with it as the agent, checks a path outside the policy is a 403, cleans up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { client, env } from "../src/lib.ts";
import { push, runCmd } from "../src/cli.ts";

test("live: push a fake bundle, child sees it, other path is 403", { skip: process.env.ONECLAW_SMOKE !== "1" }, async () => {
  const path = "bundle-run/smoke";
  const file = join(mkdtempSync(join(tmpdir(), "br-")), ".env");
  writeFileSync(file, "SMOKE_A=alpha\nSMOKE_B=beta\n");
  assert.equal(await push(file, path, () => {}), 0);
  const js = "process.exit(process.env.SMOKE_A==='alpha'&&process.env.SMOKE_B==='beta'?0:7)";
  assert.equal(await runCmd([process.execPath, "-e", js], path, () => {}), 0);
  await assert.rejects(runCmd([process.execPath, "-e", "0"], "prod/not-mine", () => {}), /HTTP 403/);
  await client("ONECLAW_API_KEY").secrets.delete(env("ONECLAW_VAULT_ID"), path);
});
