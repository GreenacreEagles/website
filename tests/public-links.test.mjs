import { test } from "node:test";
import assert from "node:assert/strict";
import { isClubProfile, sponsorNeedsReview } from "../src/lib/public-links.ts";
import { enquirySubject } from "../src/lib/enquiry.ts";

test("a TikTok discovery page is not an official account", () => {
  assert.equal(isClubProfile("https://www.tiktok.com/discover/greenacre-eagles-fc"), false);
  assert.equal(isClubProfile("https://www.tiktok.com/@example"), true);
  assert.equal(isClubProfile("javascript:alert(1)"), false);
});

test("obvious placeholder sponsors are flagged without hiding similarly named businesses", () => {
  assert.ok(sponsorNeedsReview({ name: "Test Sponsor 1" }));
  assert.ok(sponsorNeedsReview({ name: "Business", website_url: "https://example.org/" }));
  assert.equal(sponsorNeedsReview({ name: "Testing Services" }), false);
});

test("the contact subject comes from the selected category", () => {
  assert.match(enquirySubject("sponsorship"), /Sponsorship$/);
  assert.match(enquirySubject("volunteering"), /Coaching and volunteering$/);
});
