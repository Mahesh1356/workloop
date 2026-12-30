import { createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pinnedLookup, pinnedRequest } from "@/lib/server/pinned-fetch";

describe("pinnedLookup (WL-64)", () => {
  it("answers only with the validated addresses, never a fresh DNS result", async () => {
    const lookup = pinnedLookup(["93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"]);
    const one = await new Promise<unknown>((resolve) =>
      lookup("rebind.example", {}, (_e, address, family) => resolve([address, family])),
    );
    expect(one).toEqual(["93.184.216.34", 4]);
    const all = await new Promise<unknown>((resolve) =>
      lookup("rebind.example", { all: true }, (_e, list) => resolve(list)),
    );
    expect(all).toEqual([
      { address: "93.184.216.34", family: 4 },
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
    ]);
  });
});

describe("pinnedRequest (WL-64)", () => {
  let port = 0;
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(`host=${req.headers.host}`);
  });
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as { port: number }).port;
  });
  afterAll(() => server.close());

  it("connects to the pinned address while keeping the hostname in Host", async () => {
    // rebind.example does not resolve publicly; only the pinned address can work.
    const r = await pinnedRequest(new URL(`http://rebind.example:${port}/hook`), ["127.0.0.1"], {
      method: "POST",
      body: "{}",
      timeoutMs: 5000,
      maxBytes: 1024,
    });
    expect(r.status).toBe(200);
    expect(r.text).toBe(`host=rebind.example:${port}`);
  });
});
