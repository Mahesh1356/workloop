import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { ZodType } from "zod";
import { hashToken } from "@/lib/server/tokens";
import { parseInviteEmails } from "@/lib/shared/invite-email";

const { insert, send, close, loadEmail, projectCount } = vi.hoisted(() => ({
  insert: vi.fn(),
  send: vi.fn(),
  close: vi.fn(),
  loadEmail: vi.fn(),
  projectCount: vi.fn(),
}));

vi.mock("@/lib/api/route", () => ({
  route: (options: { body: ZodType }, handler: (context: unknown) => Promise<unknown>) => async (request: Request) => {
    const body = options.body.parse(await request.json());
    const db = {
      from: (table: string) => table === "invites" ? { insert } : {
        select: () => ({ in: () => ({ is: projectCount }) }),
      },
    };
    return Response.json(await handler({ body, user: { id: "admin" }, db }));
  },
}));
vi.mock("@/lib/server/app-url", () => ({ appUrl: async () => "https://workspace.example.com" }));
vi.mock("@/lib/server/email/store", () => ({ loadEmail }));
vi.mock("@/lib/server/email/smtp", () => ({
  EmailError: class extends Error {},
  openMailer: async () => ({ send, close }),
}));

import { POST } from "@/app/api/v1/invites/email/route";

const request = (body: Record<string, unknown>) => POST(new NextRequest("https://workspace.example.com/api/v1/invites/email", {
  method: "POST",
  body: JSON.stringify(body),
}), { params: Promise.resolve({}) });

describe("email invitations", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    insert.mockResolvedValue({ data: null, error: null });
    projectCount.mockResolvedValue({ count: 1 });
    loadEmail.mockResolvedValue({ enabled: true, password: "test-only" });
  });

  it("normalizes a pasted list and identifies invalid addresses", () => {
    expect(parseInviteEmails("Alex@example.com, SAM@example.com\n alex@EXAMPLE.COM; invalid")).toEqual({
      addresses: ["alex@example.com", "sam@example.com", "invalid"],
      invalid: ["invalid"],
    });
  });

  it("creates distinct email-bound links and returns a copyable link only for a failed delivery", async () => {
    const project = "9381d295-6ca4-4c7b-8f76-6f67114b3734";
    send.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("SMTP failure"));
    const response = await request({
      emails: [" Alex@example.com ", "alex@example.com", "sam@example.com"],
      project_access: "selected",
      project_ids: [project],
    });
    const { results } = await response.json();
    expect(results).toEqual([
      { email: "alex@example.com", sent: true },
      { email: "sam@example.com", sent: false, link: expect.stringMatching(/^https:\/\/workspace\.example\.com\/invite\//) },
    ]);
    const [rows] = insert.mock.calls[0]!;
    expect(rows).toEqual(["alex@example.com", "sam@example.com"].map((address) => ({
      email: address,
      role: "member",
      role_id: null,
      project_access: "selected",
      project_ids: [project],
      project_role: "viewer",
      project_role_id: null,
      created_by: "admin",
      token_hash: expect.any(String),
    })));
    const failedToken = results[1].link.split("/").at(-1);
    expect(rows[1].token_hash).toBe(hashToken(failedToken));
    expect(rows[0].token_hash).not.toBe(rows[1].token_hash);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ to: "sam@example.com", text: expect.stringContaining(results[1].link) }));
    expect(close).toHaveBeenCalledOnce();
  });

  it("leaves the batch untouched when an address is invalid or email is disabled", async () => {
    await expect(request({ emails: ["alex@example.com", "invalid"] })).rejects.toThrow();
    loadEmail.mockResolvedValue({ enabled: false, password: "test-only" });
    await expect(request({ emails: ["alex@example.com"] })).rejects.toThrow("Connect and enable");
    expect(insert).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });
});
