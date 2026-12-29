import { describe, expect, it } from "vitest";
import { previewKind, previewLink } from "@/lib/shared/file-preview";

const origin = "https://workloop.example";
const attachment = "/api/v1/files/50cb73c1-e071-492f-998a-d2f395426575";

describe("linked file previews", () => {
  it("recognizes exact attachment links and leaves explicit downloads alone", () => {
    expect(previewLink(attachment, origin, "Notes")).toEqual({
      href: attachment, label: "Notes", local: true, supported: true,
    });
    expect(previewLink(attachment + "?download=1", origin, "")).toBeNull();
    expect(previewLink(attachment + "/other.pdf", origin, "")).toBeNull();
  });

  it("routes direct file links to the preview and recognized provider links to the fallback", () => {
    expect(previewLink("https://files.example/Release%20notes.MD?ref=123", origin, "")).toMatchObject({
      label: "Release notes.MD", local: false, supported: true,
    });
    expect(previewLink("https://drive.google.com/file/d/123/view", origin, "Report")).toMatchObject({ supported: false });
    expect(previewLink("https://files.example/report.docx", origin, "Report")).toMatchObject({ supported: false });
    expect(previewLink("https://example.com/help", origin, "")).toBeNull();
    expect(previewLink("http://files.example/notes.txt", origin, "")).toBeNull();
  });

  it("uses safe media types and rejects active markup disguised by a file extension", () => {
    expect(previewKind("data.csv", "text/plain; charset=utf-8")).toBe("csv");
    expect(previewKind("notes.md", "application/octet-stream")).toBe("markdown");
    expect(previewKind("scan", "image/png")).toBe("image");
    expect(previewKind("report.pdf", "text/html")).toBeNull();
    expect(previewKind("image.png", "image/svg+xml")).toBeNull();
  });
});
