// Discovery feeds are search results, not club accounts.
export function isClubProfile(href: string) {
  try {
    const url = new URL(href);
    if (url.protocol !== "https:") return false;
    return !/(^|\.)tiktok\.com$/i.test(url.hostname) || /^\/@[\w.-]+\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

export function sponsorNeedsReview(sponsor: { name: string; website_url?: string | null }) {
  return /^(?:(?:test|demo|placeholder|sample|dummy)(?:[\s_-]+(?:sponsor|company|business|partner))?|sponsor name|your (?:logo|business) here)[\s_-]*\d*$/i.test(sponsor.name.trim())
    || /^https?:\/\/(?:www\.)?example\.(?:com|org|net)(?:[/?#]|$)/i.test(sponsor.website_url ?? "");
}
