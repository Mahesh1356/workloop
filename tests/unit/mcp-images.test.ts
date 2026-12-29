import { expect, it } from "vitest";
import { parseMcpImages } from "@/lib/server/mcp-images";

const png = {
  file_name: "demo.png",
  mime_type: "image/png",
  base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  alt_text: "Screenshot",
};

it("decodes supplied images, retaining their names and alt text", () => {
  expect(parseMcpImages(undefined)).toEqual([]);
  const [image] = parseMcpImages([png]);
  expect(image).toMatchObject({ fileName: png.file_name, mime: png.mime_type, alt: png.alt_text });
  expect(image?.bytes.toString("base64")).toBe(png.base64);
});

it("rejects malformed, mislabeled, blocked, and oversized input", () => {
  expect(() => parseMcpImages([{ ...png, base64: png.base64 + "!" }])).toThrow("Invalid base64");
  expect(() => parseMcpImages([{ ...png, mime_type: "image/gif" }])).toThrow("does not match");
  expect(() => parseMcpImages([{ ...png, file_name: "image.html" }])).toThrow("can't be uploaded");
  expect(() => parseMcpImages(Array(5).fill(png))).toThrow("up to four");
  const bytes = Buffer.alloc(1024 * 1024 + 1);
  Buffer.from(png.base64, "base64").copy(bytes);
  const large = { ...png, base64: bytes.toString("base64") };
  expect(() => parseMcpImages([large, large])).toThrow("2 MB combined");
});
