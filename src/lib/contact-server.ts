import { env } from "cloudflare:workers";
import { readMailSettings } from "./contact-email";
import { isTurnstileEnabled } from "./security/turnstile";

export function contactConfig() {
  return isTurnstileEnabled() ? readMailSettings(env) : null;
}
