// bundle-run: a whole .env lives in the vault as ONE env_bundle secret.
//   bundle-run -- <cmd> [args]     agent key: fetch the bundle now, run <cmd> with it, write nothing to disk
//   bundle-run push <file> [--path p]   human key: upload a local .env as type env_bundle (then delete the file)
//   bundle-run setup               human key: create the scoped agent (read on bundle-run/** only), save its key to .env
import { spawn } from "node:child_process";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { BUNDLE_PATH, client, env, main, must, uuid } from "./lib.ts";

type Log = (s: string) => void;

/** KEY=VALUE per line, `#` comments and blank lines ignored: the format 1Claw's get_env_bundle documents. */
export function parseBundle(value: string): Record<string, string> {
  const vars = Object.fromEntries(Object.entries(parseEnv(value)).filter((e): e is [string, string] => e[1] !== undefined));
  if (!Object.keys(vars).length) throw new Error("the bundle has no KEY=VALUE lines");
  return vars;
}

function bundlePath(args: string[]): string {
  const i = args.indexOf("--path");
  return i >= 0 ? (args[i + 1] ?? "") : (process.env.BUNDLE_PATH ?? BUNDLE_PATH);
}

export async function runCmd(cmd: string[], path: string, log: Log): Promise<number> {
  if (!cmd.length) throw new Error("usage: bundle-run -- <cmd> [args]");
  const vault = uuid(env("ONECLAW_VAULT_ID"), "ONECLAW_VAULT_ID");
  const res = await client("ONECLAW_AGENT_API_KEY").secrets.get(vault, path);
  const vars = parseBundle(must(res, `read ${path}`).value);
  log(`bundle-run: ${path} -> ${Object.keys(vars).length} vars (${Object.keys(vars).join(", ")}), values never printed`);

  // The child gets the bundle, not the 1Claw keys that fetched it.
  const childEnv = Object.fromEntries(Object.entries({ ...process.env, ...vars }).filter(([k]) => !k.startsWith("ONECLAW_")));
  return new Promise((resolve, reject) => {
    const child = spawn(cmd[0], cmd.slice(1), { stdio: "inherit", env: childEnv });
    child.on("error", reject);
    child.on("close", (code, signal) => resolve(code ?? (signal ? 128 : 1)));
  });
}

export async function push(file: string | undefined, path: string, log: Log): Promise<number> {
  if (!file) throw new Error("usage: bundle-run push <file> [--path p]");
  if (!path.startsWith("bundle-run/")) throw new Error("--path must stay under bundle-run/ (the agent's policy)");
  const text = readFileSync(file, "utf8");
  parseBundle(text); // refuse to store an empty or unparseable file
  const vault = uuid(env("ONECLAW_VAULT_ID"), "ONECLAW_VAULT_ID");
  const meta = must(await client("ONECLAW_API_KEY").secrets.set(vault, path, text, { type: "env_bundle" }), `store ${path}`);
  log(`pushed ${file} -> ${path} (env_bundle, version ${meta.version}). Now delete ${file}.`);
  return 0;
}

export async function setup(envFile: string, log: Log): Promise<number> {
  if (existsSync(envFile) && /^ONECLAW_AGENT_API_KEY=ocv_/m.test(readFileSync(envFile, "utf8")))
    throw new Error(`${envFile} already has an agent key. Setup already ran.`);
  const vault = uuid(env("ONECLAW_VAULT_ID"), "ONECLAW_VAULT_ID");
  const c = client("ONECLAW_API_KEY");
  // skip_default_policy: otherwise 1Claw also binds the agent to the `default` vault with examples/** read+write.
  const created = must(
    await c.agents.create({ name: "bundle-run", description: "Reads one env_bundle, nothing else", token_ttl_seconds: 300, vault_ids: [vault], skip_default_policy: true }),
    "create agent",
  );
  if (!created.api_key) throw new Error("1Claw created the agent without an API key");
  must(await c.access.grantAgent(vault, created.agent.id, ["read"], { secretPathPattern: "bundle-run/**" }), "grant policy");
  const kept = existsSync(envFile) ? readFileSync(envFile, "utf8").replace(/^ONECLAW_(AGENT_API_KEY|AGENT_ID)=.*\n?/gm, "") : "";
  writeFileSync(envFile, `${kept}${kept && !kept.endsWith("\n") ? "\n" : ""}ONECLAW_AGENT_API_KEY=${created.api_key}\nONECLAW_AGENT_ID=${created.agent.id}\n`, { mode: 0o600 });
  chmodSync(envFile, 0o600);
  log(`agent ${created.agent.id}: read on bundle-run/** only, 300 s tokens, pinned to ${vault}. Key saved to ${envFile} (not printed).`);
  return 0;
}

export async function run(args: string[], log: Log = (s) => console.error(s)): Promise<number> {
  const dash = args.indexOf("--");
  if (dash === 0) return runCmd(args.slice(1), bundlePath([]), log);
  switch (args[0]) {
    case "push": return push(args[1], bundlePath(args.slice(2)), log);
    case "setup": return setup(".env", log);
    default: throw new Error("usage: bundle-run -- <cmd> | push <file> [--path p] | setup");
  }
}

main(import.meta.url, run);
