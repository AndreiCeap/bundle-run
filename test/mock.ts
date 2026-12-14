// Fake 1Claw API: routes are "METHOD /path" -> [status, body]. Never touches the network.
type Route = (body: any) => [number, unknown];
export const VAULT = "11111111-1111-4111-8111-111111111111";
export const AGENT = "22222222-2222-4222-8222-222222222222";

export function mockApi(routes: Record<string, Route>) {
  const calls: { key: string; body: any }[] = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${new URL(String(url)).pathname}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ key, body });
    const route = routes[key] ?? (key.includes("/v1/auth/") ? () => [200, { access_token: "jwt", expires_in: 3600, agent_id: AGENT }] : undefined);
    const [status, out] = route ? route(body) : [500, { detail: `unmocked ${key}` }];
    return new Response(JSON.stringify(out), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return calls;
}

export function capture() {
  const lines: string[] = [];
  return { lines, log: (s: string) => lines.push(s), text: () => lines.join("\n") };
}

process.env.ONECLAW_VAULT_ID = VAULT;
process.env.ONECLAW_AGENT_API_KEY = "test-agent-key";
process.env.ONECLAW_API_KEY = "test-human-key";
process.env.ONECLAW_BASE_URL = "http://mock.local";
