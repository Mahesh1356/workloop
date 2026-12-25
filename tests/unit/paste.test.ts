// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { pastedFiles } from "@/components/editor/paste";

function clip(types: Record<string, string>, files: File[]) {
  return { files, getData: (t: string) => types[t] ?? "" } as unknown as DataTransfer;
}
const png = new File(["x"], "image.png", { type: "image/png" });

describe("pastedFiles", () => {
  it("uploads a screenshot", () => {
    expect(pastedFiles(clip({}, [png]))).toEqual([png]);
  });
  it("uploads an image copied from a web page", () => {
    expect(pastedFiles(clip({ "text/html": '<meta charset="utf-8"><img src="https://x/y.png">' }, [png]))).toEqual([png]);
  });
  it("pastes the text when Excel adds a picture of the cells", () => {
    expect(pastedFiles(clip({ "text/plain": "a\tb", "text/html": "<table><tr><td>a</td></tr></table>" }, [png]))).toEqual([]);
  });
  it("pastes the text when only the HTML has words", () => {
    expect(pastedFiles(clip({ "text/html": "<style>p{}</style><p>Hello</p>" }, [png]))).toEqual([]);
  });
  it("doesn't count script or style contents as text", () => {
    expect(pastedFiles(clip({ "text/html": "<script>alert(1)</script><style>p{}</style><img src=x>" }, [png]))).toEqual([png]);
  });
  it("does nothing without files", () => {
    expect(pastedFiles(clip({ "text/plain": "hi" }, []))).toEqual([]);
    expect(pastedFiles(null)).toEqual([]);
  });
});
