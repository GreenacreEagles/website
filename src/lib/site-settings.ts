import { isClubProfile } from "./public-links";
import { isSafeHttpUrl } from "./markdown";
import { createClient } from "@supabase/supabase-js";
import { site as fallbackSite } from "@data/site";
import type { Database } from "../types/database.types";

export type ClubWebsiteSettings = {
  contact_email: string;
  home_ground: string;
  location: string;
  association: string;
  tagline: string;
  description: string;
  registration_url: string;
  expression_of_interest_url: string | null;
  about_summary: string;
  join_summary: string;
  contact_summary: string;
  socials: Array<{ label: string; href: string; platform: string }>;
};

// Replace only the original seed text. Keep all committee edits in the CMS.
const originalCopy = {
  about_summary: "Greenacre Eagles FC is a community football club built around local pride, player development, family involvement, and competitive ambition.",
  join_summary: "Register to play with Greenacre Eagles FC through PlayFootball, or send an expression of interest to the club.",
  contact_summary: "Reach the club for general enquiries. Match-day and registration questions are welcome."
};

const defaults = (): ClubWebsiteSettings => ({
  contact_email: fallbackSite.contactEmail,
  home_ground: fallbackSite.homeGround,
  location: fallbackSite.location,
  association: fallbackSite.association,
  tagline: fallbackSite.tagline,
  description: fallbackSite.description,
  registration_url: fallbackSite.registrationUrl,
  expression_of_interest_url: null,
  about_summary: "Greenacre Eagles FC is a community football club based at Allum Park in Greenacre. Whether you’re looking for a team for your child, pulling on boots for the first time or coming back after a few seasons away, we’d love to welcome you.",
  join_summary: "Register yourself or your child through PlayFootball. If you’re unsure which age group to choose, ask us before you register.",
  contact_summary: "Have a question about joining the Eagles, registering your child or sponsoring the club? We’d love to hear from you.",
  socials: fallbackSite.socials.map((item) => ({ ...item }))
});

const client = () => {
  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) return null;
  return createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
};

const normaliseSocials = (value: unknown): ClubWebsiteSettings["socials"] => {
  if (!Array.isArray(value)) return defaults().socials;
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const label = String(row.label ?? "").trim();
      const href = String(row.href ?? "").trim();
      const platform = String(row.platform ?? label).trim() || label;
      if (!label || !href) return null;
      try {
        const url = new URL(href);
        if (url.protocol !== "https:") return null;
      } catch {
        return null;
      }
      return { label, href, platform };
    })
    .filter((item): item is ClubWebsiteSettings["socials"][number] => Boolean(item))
    .slice(0, 8);
};

export async function fetchClubWebsiteSettings(): Promise<ClubWebsiteSettings> {
  const base = defaults();
  const supabase = client();
  if (!supabase) return base;
  try {
    const { data, error } = await (supabase as any).from("club_website_settings").select("*").eq("id", 1).maybeSingle();
    if (error || !data) return base;
    return {
      contact_email: data.contact_email || base.contact_email,
      home_ground: data.home_ground || base.home_ground,
      location: data.location || base.location,
      association: data.association || base.association,
      tagline: data.tagline || base.tagline,
      description: data.description || base.description,
      registration_url: isSafeHttpUrl(data.registration_url) ? data.registration_url : base.registration_url,
      expression_of_interest_url: isSafeHttpUrl(data.expression_of_interest_url) ? data.expression_of_interest_url : null,
      about_summary: data.about_summary === originalCopy.about_summary ? base.about_summary : data.about_summary || base.about_summary,
      join_summary: data.join_summary === originalCopy.join_summary ? base.join_summary : data.join_summary || base.join_summary,
      contact_summary: data.contact_summary === originalCopy.contact_summary ? base.contact_summary : data.contact_summary || base.contact_summary,
      socials: normaliseSocials(data.socials)
    };
  } catch {
    return base;
  }
}

/** Merge CMS settings into the static site object used by layouts and CTAs. */
export async function resolvePublicSite() {
  const settings = await fetchClubWebsiteSettings();
  return {
    ...fallbackSite,
    association: settings.association,
    location: settings.location,
    tagline: settings.tagline,
    description: settings.description,
    registrationUrl: settings.registration_url,
    contactEmail: settings.contact_email,
    homeGround: settings.home_ground,
    expressionOfInterestUrl: settings.expression_of_interest_url,
    aboutSummary: settings.about_summary,
    joinSummary: settings.join_summary,
    contactSummary: settings.contact_summary,
    socials: settings.socials.filter(link => isClubProfile(link.href))
  };
}
