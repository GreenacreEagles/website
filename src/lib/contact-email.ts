import { z } from "zod";
import { contactRequired, enquirySubject, enquiryTypes, invalidPhone, validPhone } from "./enquiry.ts";

const address = z.string().trim().pipe(z.email());
const mailSettings = z.object({
  BREVO_API_KEY: z.string().trim().min(1).refine(value => !value.startsWith("replace-")),
  EMAIL_FROM_ADDRESS: address,
  EMAIL_FROM_NAME: z.string().trim().min(1).default("Greenacre Eagles FC"),
  EMAIL_REPLY_TO: address
});

export function readMailSettings(bindings: unknown) {
  const settings = mailSettings.safeParse(bindings);
  return settings.success ? settings.data : null;
}

export const enquirySchema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(100),
  email: z.string().trim().pipe(z.email("Please enter a valid email address.").max(254).or(z.literal(""))).optional(),
  phone: z.string().trim().max(32).refine(value => !value || validPhone(value), invalidPhone).optional(),
  enquiry_type: z.custom<keyof typeof enquiryTypes>(key => typeof key === "string" && Object.hasOwn(enquiryTypes, key), "Please choose an enquiry type."),
  message: z.string().trim().min(1, "Please enter your message.").max(4000),
  request_id: z.uuid()
}).refine(data => Boolean(data.email || data.phone), { message: contactRequired, path: ["email"] });

export async function sendEnquiry(
  settings: z.infer<typeof mailSettings>,
  enquiry: z.infer<typeof enquirySchema>,
  fetcher: typeof fetch
) {
  const { name, email, phone, enquiry_type, message, request_id } = enquiry;
  const response = await fetcher("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    signal: AbortSignal.timeout(12000),
    headers: { "api-key": settings.BREVO_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({
      sender: { email: settings.EMAIL_FROM_ADDRESS, name: settings.EMAIL_FROM_NAME },
      // The club inbox is fixed by Cloudflare. Only set Reply-To when the visitor provides an email.
      to: [{ email: settings.EMAIL_REPLY_TO }],
      ...(email ? { replyTo: { email } } : {}),
      subject: enquirySubject(enquiry_type),
      headers: { idempotencyKey: request_id },
      textContent: [
        "Enquiry: " + enquiryTypes[enquiry_type],
        "Name: " + name,
        ...(email ? ["Email: " + email] : []),
        ...(phone ? ["Phone: " + phone] : []),
        "",
        message
      ].join("\n")
    })
  });
  if (!response.ok) {
    console.error("Brevo rejected a contact enquiry", { status: response.status });
    return false;
  }
  const data = await response.json() as { messageId?: unknown };
  return typeof data.messageId === "string" && data.messageId.trim().length > 0;
}
