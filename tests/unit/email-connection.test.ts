import { describe, expect, it } from "vitest";
import { EMAIL_PRESETS, emailDocsUrl, emailPreset } from "@/lib/shared/email-presets";
import { EmailError, explainSmtpError, fromHeader, testEmail } from "@/lib/server/email/smtp";

describe("email presets", () => {
  it("every preset uses port 465 or 587 and has a docs section", () => {
    for (const p of EMAIL_PRESETS) {
      expect([465, 587]).toContain(p.port);
      expect(emailDocsUrl(p.id)).toBe(p.id === "other" ? "https://workloop.seozial.com/docs/email" : `https://workloop.seozial.com/docs/email#${p.id}`);
    }
  });
  it("unknown ids fall back to Other", () => {
    expect(emailPreset("nope").id).toBe("other");
    expect(emailPreset("gmail").host).toBe("smtp.gmail.com");
  });
});

describe("SMTP errors in plain words", () => {
  it("a refused login is permanent and says so", () => {
    const e = explainSmtpError(Object.assign(new Error("Invalid login: 535 5.7.8"), { code: "EAUTH", responseCode: 535 }));
    expect(e.permanent).toBe(true);
    expect(e.message).toMatch(/username or password/);
  });
  it("an unreachable server is temporary", () => {
    const e = explainSmtpError(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNECTION" }));
    expect(e.permanent).toBe(false);
    expect(e.message).toMatch(/Couldn't reach/);
  });
  it("a TLS mismatch points at the port", () => {
    const e = explainSmtpError(Object.assign(new Error("ssl3_get_record:wrong version number"), { code: "ESOCKET" }));
    expect(e.permanent).toBe(true);
    expect(e.message).toMatch(/465 and 587/);
  });
  it("a refused from address is permanent", () => {
    const e = explainSmtpError(Object.assign(new Error("553 Sender not allowed"), { code: "EENVELOPE", responseCode: 553 }));
    expect(e.permanent).toBe(true);
    expect(e.message).toMatch(/from address/);
  });
  it("a busy server is retried", () => {
    expect(explainSmtpError(Object.assign(new Error("421 try later"), { responseCode: 421 })).permanent).toBe(false);
  });
  it("keeps our own errors as they are", () => {
    const own = new EmailError("x", true);
    expect(explainSmtpError(own)).toBe(own);
  });
});

describe("email headers", () => {
  it("quotes the from name and drops anything that could add headers", () => {
    expect(fromHeader("Workloop", "team@example.com")).toBe('"Workloop" <team@example.com>');
    expect(fromHeader('Evil"\r\nBcc: x@y.z', "team@example.com")).toBe('"EvilBcc: x@y.z" <team@example.com>');
  });
  it("the test email names the site and mentions spam help", () => {
    const m = testEmail("me@example.com", "https://work.example.com");
    expect(m.to).toBe("me@example.com");
    expect(m.text).toContain("https://work.example.com");
    expect(m.text).toMatch(/SPF and DKIM/);
  });
});
