import { describe, expect, it } from "vitest";
import { formatTitle, titleFromCrumbs } from "@/components/app/shell/page-title";

describe("browser tab titles (WL-48)", () => {
  it("puts the page first and the workspace last", () => {
    expect(formatTitle(titleFromCrumbs([{ label: "Projects" }, { label: "Customer Portal" }, { label: "Board" }]), "Seozial")).toBe("Board · Customer Portal · Seozial");
    expect(formatTitle(titleFromCrumbs([{ label: "Settings" }, { label: "Profile" }]), "Seozial")).toBe("Profile · Settings · Seozial");
  });
  it("drops Overview, and shows only the workspace when there's nothing else", () => {
    expect(formatTitle(titleFromCrumbs([{ label: "Projects" }, { label: "Customer Portal" }, { label: "Overview" }]), "Seozial")).toBe("Customer Portal · Seozial");
    expect(formatTitle([], "Seozial")).toBe("Seozial");
    expect(formatTitle([], "")).toBe("Workloop");
  });
  it("names a doc and its space, not every parent page", () => {
    expect(titleFromCrumbs([{ label: "Docs" }, { label: "Handbook" }, { label: "Engineering" }, { label: "Setup" }])).toEqual(["Setup", "Handbook"]);
    expect(titleFromCrumbs([{ label: "Docs" }, { label: "Handbook" }])).toEqual(["Handbook"]);
  });
  it("keeps a top-level page and removes repeats", () => {
    expect(titleFromCrumbs([{ label: "Projects" }])).toEqual(["Projects"]);
    expect(formatTitle(["CPORT-12 Fix login", "Customer Portal", "Customer Portal"], "Seozial")).toBe("CPORT-12 Fix login · Customer Portal · Seozial");
  });
});
