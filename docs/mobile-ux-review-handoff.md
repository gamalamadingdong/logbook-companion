# ReadyAll Training mobile UX review handoff

## Request

Review each mobile view and workflow before making changes. Check the menus, buttons, navigation, back behavior, information hierarchy, spacing, colors, light/dark/System theme behavior, scrolling, safe areas, touch targets, forms, loading and empty states, and accessibility. Report prioritized, reproducible findings and identify screens that require authenticated data or an installed build. The owner wants to continue in Codex Desktop to use its browser.

## Starting point

- Repo: gamalamadingdong/logbook-companion
- App: https://training.readyall.org/
- Review baseline: main at `ec176ef5c227af361bdcebd78cc497f2823073a4`, including PR #266 (OTA hostname) and PR #267 (iOS 27 SDK, iOS 15 minimum).
- The signed iOS archive run is 51088083185, app version 1.0, build 1797951252. The exported IPA reports iOS SDK 27.1, minimum iOS 15.0, and the new OTA endpoint. TestFlight upload is operated by the owner and its status was not verified in the UX review.

## Review status and coverage

The previous session had no connected browser. The visual and interactive review is pending. Source and existing tests were inventoried. Read the repo AGENTS.md, working-memory/activeContext.md, the UI and UX guides under .github/skills, and the browser skill before driving the desktop browser.

- The route inventory is in src/App.tsx and docs/mobile-ux-foundation.md. The foundation doc describes an earlier five-tab design. The current implementation has Home, Train, and More below the desktop breakpoint. Train links to PM5, More opens the navigation sheet, and the header avatar opens a separate account sheet.
- Start with signed-out login/sign-up/reset and public routes. Then review athlete Home, Train/PM5 preflight, manual workout logging/edit/detail, training library and template detail, training block, history/workout detail/comparison/analytics, Concept2 sync, Settings, Diagnostics, and athlete Team views. Review coaching Today, Schedule, Roster and athlete detail, Assignments and results, and the tools/admin views. Include common empty, error, populated, and long-content states.
- Suggested phone widths are 320, 390, and 430 CSS px. Exercise both explicit themes against the opposite system preference and the System setting. Test scrolling to the last control, fixed-bar overlap, long labels, modal dismissal, and the form next-step flow.
- A signed-in browser session can support read-only walkthroughs. Use fixtures or a test account for anything that writes data. Touch, keyboard, safe-area, Bluetooth, and deep-link behavior specific to iOS/Android need an installed build or device verification.
- Potential source-only checks to verify in the browser: More uses two-column tiles with truncated labels at narrow widths, the shared Button default sizes are smaller than the 44px mobile target unless a caller adds a minimum, and the navigation docs differ from the live three-item design. These are leads, not completed findings.
