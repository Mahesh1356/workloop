import { describe, expect, it } from "vitest";
import { purgeDate } from "@/lib/shared/trash";

describe("purgeDate", () => {
  it("is 30 days after the move to the trash", () => {
    expect(purgeDate("2026-12-31T10:00:00Z").toISOString()).toBe("2027-01-30T10:00:00.000Z");
  });
});
