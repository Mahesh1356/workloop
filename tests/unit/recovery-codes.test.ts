import { beforeAll, describe, expect, it } from "vitest";
import { hashRecoveryCode, makeRecoveryCodes, normaliseRecoveryCode, RECOVERY_CODE_COUNT } from "@/lib/server/recovery-codes";

// Recovery codes (WL-74): format, normalising what people type, and keyed hashing.
beforeAll(() => {
  process.env.WORKLOOP_SECRET = "test-secret-that-is-at-least-32-characters-long";
});

describe("recovery codes", () => {
  it("makes 10 different codes shaped XXXXX-XXXXX without look-alike characters", () => {
    const codes = makeRecoveryCodes();
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(codes.length);
    for (const c of codes) {
      expect(c).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
      expect(c).not.toMatch(/[01ILOU]/);
    }
  });

  it("accepts codes typed in lower case, with spaces or without the dash", () => {
    const [code] = makeRecoveryCodes(1);
    const plain = code!.replace("-", "");
    expect(normaliseRecoveryCode(code!.toLowerCase())).toBe(plain);
    expect(normaliseRecoveryCode(` ${plain.slice(0, 5)} ${plain.slice(5)} `)).toBe(plain);
    expect(hashRecoveryCode(code!.toLowerCase())).toBe(hashRecoveryCode(plain));
  });

  it("refuses text that can't be a code", () => {
    expect(normaliseRecoveryCode("")).toBeNull();
    expect(normaliseRecoveryCode("ABCDE-FGHJ")).toBeNull();
    expect(normaliseRecoveryCode("ABCDE-FGHJ0")).toBeNull();
    expect(normaliseRecoveryCode("ABCDE-FGHJKM")).toBeNull();
    expect(() => hashRecoveryCode("nope")).toThrow();
  });

  it("stores a keyed hash: never the code itself, and different with another WORKLOOP_SECRET", () => {
    const [code] = makeRecoveryCodes(1);
    const h = hashRecoveryCode(code!);
    expect(h).not.toContain(code!.replace("-", ""));
    expect(h).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const before = process.env.WORKLOOP_SECRET;
    process.env.WORKLOOP_SECRET = "another-secret-that-is-at-least-32-characters";
    try {
      expect(hashRecoveryCode(code!)).not.toBe(h);
    } finally {
      process.env.WORKLOOP_SECRET = before;
    }
  });
});
