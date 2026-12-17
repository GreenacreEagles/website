import test from "node:test";
import assert from "node:assert/strict";
import { enquirySchema, readMailSettings, sendEnquiry } from "../src/lib/contact-email.ts";

const bindings = {
  EMAIL_FROM_NAME: "Club website",
  EMAIL_FROM_ADDRESS: "notifications@example.com",
  EMAIL_REPLY_TO: "club@example.com",
  BREVO_API_KEY: "fake-key"
};
const enquiry = {
  name: "Sample Visitor",
  email: "visitor@example.com",
  phone: "0400 000 000",
  message: "Please send registration details.",
  enquiry_type: "registrations",
  request_id: crypto.randomUUID()
};

test("contact delivery uses only the configured inbox and replies to the visitor", async () => {
  const settings = readMailSettings(bindings);
  const input = enquirySchema.parse({ ...enquiry, to: "another@example.com", subject: "override" });
  const accepted = await sendEnquiry(settings, input, async (url, init) => {
    assert.equal(url, "https://api.brevo.com/v3/smtp/email");
    assert.equal(init.method, "POST");
    assert.equal(init.headers["api-key"], bindings.BREVO_API_KEY);
    const body = JSON.parse(init.body);
    assert.deepEqual(body.sender, { email: bindings.EMAIL_FROM_ADDRESS, name: bindings.EMAIL_FROM_NAME });
    assert.deepEqual(body.to, [{ email: bindings.EMAIL_REPLY_TO }]);
    assert.deepEqual(body.replyTo, { email: enquiry.email });
    assert.equal(body.headers.idempotencyKey, enquiry.request_id);
    assert.match(body.subject, /Registrations$/);
    for (const field of ["name", "email", "phone", "message"]) assert.ok(body.textContent.includes(enquiry[field]));
    return Response.json({ messageId: "test-id" }, { status: 201 });
  });
  assert.equal(accepted, true);
});

test("missing or invalid delivery settings and invalid visitor email fail validation", () => {
  for (const key of ["EMAIL_FROM_ADDRESS", "EMAIL_REPLY_TO", "BREVO_API_KEY"]) {
    assert.equal(readMailSettings({ ...bindings, [key]: " " }), null);
  }
  assert.equal(readMailSettings({ ...bindings, EMAIL_REPLY_TO: "invalid" }), null);
  assert.equal(enquirySchema.safeParse({ ...enquiry, email: "invalid" }).success, false);
});

test("a rejected or unconfirmed email never counts as sent", async () => {
  const settings = readMailSettings(bindings);
  for (const response of [new Response(null, { status: 401 }), Response.json({}), Response.json({ messageId: " " })]) {
    assert.equal(await sendEnquiry(settings, enquiry, async () => response), false);
  }
});

test("email or phone alone is enough, including omitted fields", async () => {
  for (const missing of ["email", "phone"]) {
    for (const value of [undefined, "", "   "]) {
      const input = enquirySchema.parse({ ...enquiry, [missing]: value });
      await sendEnquiry(readMailSettings(bindings), input, async (_, init) => {
        const body = JSON.parse(init.body);
        if (missing === "email") {
          assert.ok(!("replyTo" in body));
          assert.ok(body.textContent.includes(enquiry.phone));
          assert.ok(!body.textContent.includes("Email:"));
        } else {
          assert.deepEqual(body.replyTo, { email: enquiry.email });
          assert.ok(!body.textContent.includes("Phone:"));
        }
        return Response.json({ messageId: "test-id" });
      });
    }
  }
});

test("require at least one contact method and validate every supplied value", () => {
  for (const [email, phone] of [["", ""], [undefined, undefined], ["  ", "  "], ["", "abc"], [enquiry.email, "123"]]) {
    assert.equal(enquirySchema.safeParse({ ...enquiry, email, phone }).success, false);
  }
  assert.ok(enquirySchema.safeParse({ ...enquiry, email: "", phone: "+61 400 000 000" }).success);
});
