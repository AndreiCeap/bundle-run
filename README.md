# bundle-run

> **Threat:** a malicious npm `postinstall` script sweeps your `.env`, or a backup leaks it. **Result:** there is no `.env` to steal. The vars exist only in the child process, fetched from [1Claw](https://1claw.co) at launch by a read-only agent that gets a 403 on any other path.

![demo](docs/demo.gif)

`bundle-run -- <cmd>` fetches your whole `.env` as one 1Claw `env_bundle` secret just in time and starts `<cmd>` with those variables. Nothing is written to disk, the parent shell never sees them, and they are not in your shell history. The child does not get the 1Claw keys either.

## How 1Claw is used

| 1Claw feature | File | Endpoint / SDK call |
|---|---|---|
| Whole `.env` stored as one `env_bundle` secret | `src/cli.ts` (`push`) | `PUT /v1/vaults/:id/secrets/bundle-run/dev` with `type: "env_bundle"` (`client.secrets.set`, human key) |
| Just-in-time fetch, then spawn the child with the vars | `src/cli.ts` (`runCmd`) | `GET /v1/vaults/:id/secrets/bundle-run/dev` (`client.secrets.get`, agent key) |
| Scoped agent: read-only, 5-minute tokens, pinned to one vault, no default-vault policy | `src/cli.ts` (`setup`) | `POST /v1/agents` with `token_ttl_seconds: 300`, `vault_ids`, `skip_default_policy: true` |
| Deny by default: policy on `bundle-run/**` only | `src/cli.ts` (`setup`) | `POST /v1/vaults/:id/policies` (`client.access.grantAgent`, `read`) |
| Any other path is refused | `src/cli.ts` (`runCmd`) | `GET .../secrets/prod/db` → 403, no child starts |

Everything goes through the official TypeScript SDK, [`@1claw/sdk`](https://www.npmjs.com/package/@1claw/sdk). The SDK has no env-bundle helper, so the parser is Node's `util.parseEnv`. The stored format is plain `KEY=VALUE` lines, `#` comments and blank lines ignored.

## Setup

You need Node 22.18 or newer and a 1Claw account with a spare agent slot. `setup` reuses a vault you already have.

```bash
npm install
cp .env.example .env                     # fill ONECLAW_VAULT_ID and your human key (ONECLAW_API_KEY)
npm run bundle-run -- setup              # creates the agent, saves its key to .env (never printed)
npm run bundle-run -- push .env.local    # upload your real .env as bundle-run/dev ...
rm .env.local                            # ... then delete it
npm run bundle-run -- -- npm run dev     # run anything with the vars injected
```

Use `--path` with `push` (`bundle-run push f --path bundle-run/staging`) and `BUNDLE_PATH=bundle-run/staging` when running, for more than one bundle.

## Tests

```bash
npm test         # 7 tests, 1Claw API mocked
npm run smoke    # 1 live test, needs ONECLAW_SMOKE=1 and real keys (about 8 API calls)
```

## Limits

- The agent key stays in `.env`. It is read-only on `bundle-run/**`, so a thief with it can read the bundle but nothing else. Revoke it with `PATCH /v1/agents/:id {is_active: false}`.
- The child process can read its own env, as any program can. Run commands you trust.
- Each run costs about 2 API calls (token exchange and the read).

MIT license.
