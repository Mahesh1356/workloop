import { afterEach, describe, expect, it, vi } from "vitest";
import { api, del, get, post, subscribeWrites, writesInFlight } from "@/lib/client/api";

/** A fetch that answers when the test says so, to look at the counter in between. */
function slowFetch() {
  const waiting: (() => void)[] = [];
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((res) => waiting.push(() => res(new Response(JSON.stringify({ ok: true }), { status: 200 }))))));
  return () => waiting.splice(0).forEach((r) => r());
}

afterEach(() => vi.unstubAllGlobals());

describe("actions in flight (the saving line at the top of the window)", () => {
  it("counts a change while it's saving, and not a read", async () => {
    const answer = slowFetch();
    const seen: number[] = [];
    const stop = subscribeWrites(() => seen.push(writesInFlight()));
    const read = get("/items");
    expect(writesInFlight()).toBe(0);
    const a = post("/items", { title: "x" });
    const b = del("/items/1");
    expect(writesInFlight()).toBe(2);
    answer();
    await Promise.all([read, a, b]);
    expect(writesInFlight()).toBe(0);
    expect(seen).toEqual([1, 2, 1, 0]);
    stop();
  });

  it("leaves out quiet saves, and stops counting when a change fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: "nope", message: "No" } }), { status: 400 })));
    const quiet = api("/me/layout", { method: "PATCH", body: {}, quiet: true });
    expect(writesInFlight()).toBe(0);
    await quiet.catch(() => {});
    const failing = post("/items", {});
    expect(writesInFlight()).toBe(1);
    await expect(failing).rejects.toThrow("No");
    expect(writesInFlight()).toBe(0);
  });
});
