import { describe, expect, it } from "vitest";
import { shouldPlay, soundsEnabled } from "@/components/feedback/sounds";
import { fxForUpdate } from "@/components/feedback/celebrate";

describe("sound mute logic", () => {
  it("device choice wins over the profile preference", () => {
    expect(soundsEnabled("off", true)).toBe(false);
    expect(soundsEnabled("on", false)).toBe(true);
  });
  it("falls back to the profile preference, default on", () => {
    expect(soundsEnabled(null, undefined)).toBe(true);
    expect(soundsEnabled(null, true)).toBe(true);
    expect(soundsEnabled(null, false)).toBe(false);
    expect(soundsEnabled("garbage", false)).toBe(false);
  });
  it("plays only when enabled, the tab is visible and not just played", () => {
    const base = { enabled: true, visibility: "visible", lastAt: undefined, now: 10_000, kind: "notify" as const };
    expect(shouldPlay(base)).toBe(true);
    expect(shouldPlay({ ...base, enabled: false })).toBe(false);
    expect(shouldPlay({ ...base, visibility: "hidden" })).toBe(false);
    expect(shouldPlay({ ...base, lastAt: 9_000 })).toBe(false); // chime: 1.5 s gap
    expect(shouldPlay({ ...base, lastAt: 8_000 })).toBe(true);
    expect(shouldPlay({ ...base, kind: "done", lastAt: 9_700 })).toBe(true); // tick: 250 ms gap
    expect(shouldPlay({ ...base, kind: "done", lastAt: 9_800 })).toBe(false);
  });
});

describe("animation signal for an update", () => {
  it("picks done / moved / edited", () => {
    expect(fxForUpdate({ status_id: "x" }, { doneNow: true, wasDone: false })).toBe("done");
    expect(fxForUpdate({ status_id: "x" }, { doneNow: true, wasDone: true })).toBe("moved");
    expect(fxForUpdate({ status_id: "x" }, { doneNow: false })).toBe("moved");
    expect(fxForUpdate({ title: "New" })).toBe("edited");
  });
});
