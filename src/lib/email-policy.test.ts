import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SIGN_IN_EMAILS_FOR_EVERYONE, maySendSignInCode } from "./email-policy";

const root = path.resolve(__dirname, "../..");
const sources = readdirSync(path.join(root, "src"), { recursive: true, encoding: "utf8" })
  .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".test.ts"))
  .map((f) => ({ file: f, text: readFileSync(path.join(root, "src", f), "utf8") }));

describe("email policy", () => {
  it("only emails admins while the site is in demo mode", () => {
    expect(SIGN_IN_EMAILS_FOR_EVERYONE).toBe(false);
    expect(maySendSignInCode("a@x.test", { admins: ["a@x.test"], known: false })).toBe(true);
    expect(maySendSignInCode("b@x.test", { admins: ["a@x.test"], known: true })).toBe(false);
  });
  it("never emails strangers, even once sign-in codes are on for everyone", () => {
    expect(maySendSignInCode("b@x.test", { admins: [], known: true, everyone: true })).toBe(true);
    expect(maySendSignInCode("b@x.test", { admins: [], known: false, everyone: true })).toBe(false);
  });
  it("has exactly one place that can send an email: the sign-in code", () => {
    const calls = sources.flatMap(({ file, text }) => (text.match(/\.signInWithOtp\(/g) ?? []).map(() => file));
    expect(calls).toEqual([path.join("app", "actions.ts")]);
  });
  it("uses no other Supabase email, mail service or mail library", () => {
    const other = /inviteUserByEmail|resetPasswordForEmail|\.signUp\(|\.resend\(|updateUser\(|reauthenticate\(|sendMail|api\.(resend|postmarkapp|sendgrid|mailgun)|smtp:/i;
    expect(sources.filter(({ text }) => other.test(text)).map((x) => x.file)).toEqual([]);
    const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.filter((d) => /mail|resend|postmark|sendgrid|twilio|aws-sdk|web-push/i.test(d))).toEqual([]);
  });
});
