# Blueprint portfolio adaptation

Reference reviewed: https://github.com/Ashutoshx7/Portfolio-v2- and https://www.ashutoshx7.me/ on 21 October 2026.

The source is a Next.js / React / Tailwind portfolio. Reviewed the main page, right navigation, command palette, project tiles, experience list, theme controls, banner particles and footer treatment. No license file was present in the reference checkout. No source components, images, personal content, audio or assets were copied.

The local implementation independently recreates the useful design patterns: a narrow reading column, photographic masthead, framed identity, dotted blueprint guides, desktop side index, compact project previews, collapsible experience records, keyboard navigation and light/dark colors. It uses the existing HTML/CSS/vanilla JS architecture and the user's existing city photo, cat logo and SVG diagrams.

Vengeance UI references reviewed:
- https://www.vengenceui.com/docs/cli
- https://www.vengenceui.com/docs/theming
- https://www.vengenceui.com/components/search-modal
- https://www.vengenceui.com/components/line-hover-link
- https://www.vengenceui.com/components/my-animated-button

Its CLI assumes a shadcn/React project. The search and theme patterns are implemented locally with a native dialog and CSS variables, without adding a runtime library. No CLI was installed.

All six project records, their order, descriptions, stacks, statuses and links are preserved. Research and leadership sentences are retained in native details elements. The NIT Goa and ACM records start expanded; every record can be opened by mouse, touch or keyboard. No social metrics, live GitHub feeds, analytics, sound engine, infinite particles, blog content or unverified claims were added.

The previous interface is backed up at `/private/tmp/portfolio-before-blueprint/` for this session.

## Community extension handoff — 8 December 2026

This extension uses `abhishekpp.site` as feature inspiration only. Visual authority remains the existing `0xsan7.in` portfolio at `GitHub0xsan7/Portfolio_0xsan7`, baseline `b8f0e47`: black/amber colors, local DM Sans, the 860px reading column, autumn animation, native dock, hover project folders, skyline and halftone footer. This is an addition to the incumbent system, not a new visual identity.

Music, guestbook, the contact composer, seven-day insights and the closing quote/visitor panel use `styles/community.css` and native JavaScript alongside the existing static build. They inherit the existing color and typography variables; the 600px breakpoint stacks the new forms, notes and closing panel. Native controls retain keyboard operation, visible focus and reduced-motion handling. New component dimensions and chart/status colors are local to these additions.

The fixed quote is “You Can't Climb To The Top Surrounded By People Who Are Happy At The Bottom.” It has no attribution or quote controls. Music offers Khruangbin’s “Friday Morning,” Men I Trust’s “Show Me How” and Mild High Club’s “Homage”; Spotify loads on an explicit playback request. Shared notes, insights and visitor ordinals require the prepared Cloudflare Worker/D1 service. Until connected, unavailable states remain visible and contact offers an email-app draft fallback; no sample notes, invented traffic or false delivery claims are shown. Production setup is documented in `worker/README.md`; this preparation does not publish services or change DNS.

Source comparison against `b8f0e47` confirms all original visible text chunks and link destinations remain. The existing non-contact sections, dock and footer markup are unchanged; Contact is extended. Existing critical CSS rules are retained, with the community rules appended, and the original JavaScript receives only a guard that leaves community controls to their own handler.

The Blueprint, theme-control and earlier “no analytics” statements above describe a previous adaptation and predate the current baseline. They are historical context, not authority for changing this extension or restoring an earlier interface. No design-system replacement or repair of that historical documentation was performed.

Deployment follow-up: the music selection was replaced with Santiago’s supplied songs (luther, All The Stars, Stereo Hearts, NIGHTS LIKE THIS, No Role Modelz, Am I Dreaming and BABY I'M BACK), with a link to the supplied Spotify playlist. Cloudflare now hosts the API and persistent D1 database; the frontend retains GitHub Pages and its existing domain. The contact composer explicitly prepares an email draft until a verified direct-delivery sender is configured.
