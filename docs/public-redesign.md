# Public brochure homepage

The public header and footer now link to Home, News, Events, Gallery, Sponsors and external registration. The homepage uses the supplied eagle film with the club introduction scrolling over it, registration banner, live Social Hub and sponsor showcase in that order.

## Media delivery

The opening sequence uses all 157 frames of the supplied 1280 x 720 greenacre-eagles-final.mp4. The film uses a dark green background and holds on the crest as the registration banner meets the bottom edge of the ball. The registration strip contains the PlayFootball link. The team photograph sits immediately above the Social Hub heading.

Only the opening film follows scroll progress. The sticky player displays a WebP poster while downloading one static H.264 MP4 at native resolution. After the download finishes it seeks within a local Blob, with at most one seek in flight. Frequent keyframes keep seeks short. The player releases its decoder and Blob URL when the opening leaves the vicinity of the viewport. Browsers that reject Blob video playback use the original WebP sequence, decoding one frame at a time. The final frame uses the same framing in the reduced-motion poster. The Social Hub uses a muted native video made from the 648 x 1080 portrait area of `GESC2 (1).mp4`. The 11.8-second encode plays at 1.5x by default, looping about every 7.9 seconds. Playback begins when the video enters view. Reduced-motion and data-saving preferences leave the poster visible until the visitor presses play. Supporting headings, the editorial photo, social rows, sponsor heading and footer lockup use native scroll-linked reveals in supporting browsers.

## Registration

All public registration buttons read `site.registrationUrl` in `src/data/site.ts`. The supplied OAuth authorization URL contains a session-specific PKCE challenge. Its state decodes to the club product finder for entity 74650. The configured link opens that finder and allows PlayFootball to generate a fresh authorization request. A fresh browser session reached Football Account sign-in with the same club destination in the newly generated state. Sign-in, product selection and submission require a participant account. [Club product finder](https://registration.playfootball.com.au/participant/find-products?referrer_entity_id=74650) · [Football NSW club-link guidance](https://kb.footballnsw.com.au/kb/playfootball-v2-0-advice-for-clubs/)

## Implementation

| Area | Main files |
| --- | --- |
| Homepage sections and existing published social/sponsor reads | `src/pages/index.astro` |
| Film, native scroll handling and extracted photography | `src/components/HomepageHero.astro`, `src/lib/hero-player.ts`, `public/media/film/` |
| Homepage typography, layouts and motion | `src/styles/homepage.css` |
| Shared header, footer, crest and visual styles | `src/components/{Header,Footer}.astro`, `src/styles/club.css`, `src/layouts/BaseLayout.astro` |
| Navigation destinations and registration | `src/data/site.ts` |

The principal green sampled from the official crest is #088A68. The homepage uses self-hosted Barlow Condensed Black and Manrope. Social and sponsor imagery below the fold loads lazily. Social profile links remain available when the feed is empty or unavailable.

## Verification

- Production build and Cloudflare packaging passed. Astro typecheck and lint passed with zero errors and warnings, and 88 hints.
- The earlier brochure QA tested Chromium and WebKit using a local HTTPS worker. Tested widths from 320 to 1920 pixels, plus 844 × 390 landscape. Both engines rendered the requested opening, intermediate positions, final frame and reversed positions. The player held its last draw when scrolling stopped. Both final browser runs recorded zero homepage console errors.
- Inspected desktop, full-page and portrait screenshots. The final portrait crest fits in both engines. An emulated mobile touch drag moved the page forward and backward. Real iPhone Safari and physical-device frame pacing remain unmeasured.
- Checked all five public navigation destinations, the mobile disclosure, Escape dismissal, reduced motion, a failed-sheet fallback and the external registration handoff. The homepage rendered one published social post and one sponsor through the existing Supabase readers. Signed-in CMS publishing was outside this read-only verification.
- Across the existing suites, 72 tests pass and three previously reproduced baseline assertions fail. The failures cover team-board tabs and polls, volunteer record fields, and canteen payment/fulfilment. No deployment was performed.

## Separate decommissioning phase

The former canteen, merchandise, cart/checkout, team directory, authenticated team management and other operational workflows remain reachable through their existing routes as applicable. They have been removed from the homepage and public menus. A future retirement should inventory inbound links, staff users, transactions, retention needs and dependent jobs before redirecting URLs or retiring data. News, events, galleries, sponsors, social content and their administrative tools continue using the existing CMS.
