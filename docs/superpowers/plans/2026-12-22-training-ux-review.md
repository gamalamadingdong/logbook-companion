# Training app UX review and implementation plan

Reviewed 22 December 2026 on `main` at `581f0c1`. The [handoff](../../mobile-ux-review-handoff.md) was the only change since `ec176ef`. The screens use ReadyAll Training. Copy suggestions below use “your log” where the product name is unnecessary.

**First priority — keep the athlete’s result and the coach’s intended audience under their control.** A tap on a save action can open navigation or Feedback. A club administrator looking at a team can start an assignment with every team selected. Fix these before spending time on visual polish.

## What the review established

Local Chrome ran the actual React app against demo workouts and simulated member, coach, club administrator and coxswain data. The broad layout pass used 320 × 640, 390 × 844, 430 × 932, 768 × 900 and 1440 × 900 CSS pixels. Focused checks included a 320 × 568 phone, 1024 and 1280 wide windows, explicit Light and Dark against the opposite OS preference, and System responding to an OS change. Browser measurements included document width, control bounds, scroll containers, focus and the element receiving a tap. The separate offline gallery contains 88 numbered views and states across 184 captures. Start with views 01–03 for blocked actions, 04 for assignment scope, 05–07 for layout, 08 for menu labels, 09 for scroll position and 10 for Docs. The steps below also work without the gallery.

**What to keep.** The three mobile destinations are a useful starting point. More separates training tasks from review, the avatar keeps account actions together and Search offers a quick route across sections. The sign-in and recovery forms fit a phone. A time-only manual workout (20:10) reached the correct saved summary and reopened for editing in the simulation. The summary’s Edit, Back to log and Add another actions make the next step clear. Keep those, the desktop workspace for dense tables, and the distinction between saving to the training log and publishing to Concept2.

**Limits.** No live writes, real email links, private share generation, production imports, BLE pairing or native build were used. Development sync and Diagnostics differ from the production web experience. The mock roles establish what the UI displayed, not what the server authorizes. The comparisons use sample data for layout only. No training calculations were assessed. Fixture errors were excluded from the defect list. The final section covers work that needs real accounts or devices.

## Delivery order

[PR #269](https://github.com/gamalamadingdong/logbook-companion/pull/269) covers Phases 1–3. [PR #271](https://github.com/gamalamadingdong/logbook-companion/pull/271) covers Phases 4–7. Phase 8 is implemented locally. The reproduction steps and line numbers describe the original build.

### Implementation notes for Phases 4–7

- Home switches the workout list from cards to a table when its content area has at least 760 px. The roster uses cards below 1280 px. The full sidebar remains 256 px wide. Wide results and compliance tables scroll within their own panels.
- Shared filled buttons pair white text with emerald, indigo or red. At 390 px in Chrome, Save workout measured 4.71:1 in Light and 5.48:1 in Dark. Enter / Edit Results measured 6.29:1 in both themes.
- The dashboard reuses the existing training recommendation and preference. Manual entry accepts a time-only result and focuses the distance field for a blank summary. Train shows the handed-off notation before connecting. Publishing and programming remain separate user actions.
- Coaching links carry the date, session, view and Lineups tab. Team selection stays in the coaching provider. Quick Score shows the practice date and new assignments default to the selected calendar day. The mobile overview starts with practices. Administration and team settings are under Tools.

**Verification for Phases 4–7.** The production build passed. The full suite passed 1,152 tests in 129 files. On Node 26, setting `NODE_OPTIONS=--no-experimental-webstorage` let jsdom provide browser storage. Chrome checked 21 route and role combinations at 320, 390, 430, 767, 768, 1024, 1280 and 1440 px. None exceeded the viewport width. At 390 px, Today started at y = 150. In Light and Dark, a blank save focused the measurement field, a time-only result reopened as 20:10 and the trip from Lineups through Roster and Workouts returned to the same practice.

These checks used simulated accounts and isolated data. On-device keyboards and safe areas, live role permissions and PM5 pairing remain unverified.

### Priorities and dependencies

The shared editor now lives in `components/ui/EditorDialog.tsx`. When checking assignments, compare the reviewed list with the IDs passed to `createGroupAssignment` and the rows it writes. A club roster change that removes a reviewed athlete should stop delivery. A newly joined athlete should never be silently added. For Back navigation, test a slow dashboard load. The main content expands after the shell renders, while the document body stays at viewport height.

P0 means a task can be blocked or applied to the wrong audience. P1 means frequent friction, poor readability or misleading feedback. P2 covers lower-frequency cleanup. File references are relative to `src/` unless otherwise indicated.

**Local verification after Phases 1–3.** The production build and 76 focused tests across 11 files passed. Chrome hit the centers and inset corners of visible primary and Cancel buttons in manual workout entry, preferences, session, event, results, assignment, athlete and new draft flows at 320 × 568, 390 × 844, 430 × 932 and 1440 × 900. The five member and access pages each exposed one main landmark and one mobile bar. With a simulated member searching for `10k`, workout details opened at the top with the title focused. Back restored the search and exact scroll position at 390 and 1440 pixels wide. The unfiltered log also returned to the same position.

| Order | Priority | Outcome | Depends on |
| --- | --- | --- | --- |
| 1 | P0 | Save and cancel actions receive taps in every form | Start here |
| 2 | P0 | Assignment recipients match the selected team | Independent of 1 |
| 3 | P1 | One app shell, predictable navigation and Back | 1 for overlay tests |
| 4 | P1 | Pages fit phones, tablets and narrow desktop windows | 3 for team pages |
| 5 | P1 | Legible, reachable controls in both themes | Can start with 1 |
| 6 | P1 | Athletes can choose, record and review a workout quickly | 1, 3, 5 |
| 7 | P1 | Coaches can run practice and enter results on a phone | 1–5 |
| 8 | P1/P2 | Finish planning, settings, demo and recovery flows | 3–6 |

## 1. Make save actions reliable

The mobile bar in `components/MobileBottomNavigation.tsx:44` and several in-page overlays share `z-50`. The bar renders later in the shell. Feedback at `z-40` also sits above the manual form’s `z-20` sticky footer. Changing the footer padding alone will leave competing tap targets.

**Reproduce** by opening each form, scrolling its own content all the way down and checking the center and edges of the final buttons. At 390 × 844 the mobile navigation begins at y = 777. A button can look visible through the translucent bar while the bar intercepts the tap.

| Where to look | Observed behavior | Implementation starting point |
| --- | --- | --- |
| Home → Add workout, or edit a saved workout | At 390 wide Save occupies x = 230–374. At 80% and 90% of its width the hit goes to Feedback. Repeated at 320 and 430. The 90% point also hit Feedback at 1440. The center still works. The avatar → Settings footer also has a visible collision. | `components/Layout.tsx:308–328`, `pages/CompletedWorkoutEntry.tsx:508`, `pages/Preferences.tsx:725–736` |
| Workouts → View Results → Enter / Edit Results | Save Results spans y = 763–799 at 390. Its center hits navigation at 320, 390 and 430. The last split is also squeezed against the sheet edge. | `pages/coaching/CoachingAssignments.tsx:1673–1986` |
| Schedule → Add Session | At 320 × 568 the title is clipped and the action is below the viewport at y = 559–631. There is no scrollable panel to bring it fully into view. | `pages/coaching/CoachingSchedule.tsx:1298` |
| Schedule → Add Event, Roster → Add, Workouts → Assign | At 390 the lower edge of each submit button still hits navigation after scrolling. At 320 the center of Save athlete and Assign hits navigation too. | `pages/coaching/CoachingSchedule.tsx:2272`, `components/coaching/RosterAddModal.tsx:47–49` and its forms, `pages/coaching/CoachingAssignments.tsx:870` |
| Library → New Draft and template edit | Bottom navigation overlaps the footer. At 320 Save extends to y = 523 while the bar starts at 501. Focus remained on New Draft behind the panel. No dialog role was exposed and Escape left it open. | `components/TemplateEditor.tsx:463–485,943` |

- [x] Move Send feedback to More → Support and a desktop help action. Keep the administrator’s feedback queue distinct. If a floating shortcut remains, hide it during editing and while a dialog or sticky action row is visible.
- [x] Standardize on the portaled `components/ui/Modal.tsx:161–219` and `Sheet.tsx:105–143`. Give overlays a layer above all shell elements, one scrolling body, an always reachable footer, a dynamic viewport height limit and safe-area padding. Disable background interaction and scrolling. Use the support-session editor as a reference for reaching the end of a long form.
- [x] Move the result editor and schedule forms first, then assignment, roster and template editors. Preserve pending input on error, protect dirty drafts on dismissal, return focus to the opener, support Tab, Shift+Tab and Escape, and name each dialog and close control. Keep Save pending until the request settles.

**Pass when** the center and four inset corners of each visible primary and cancel action hit that action or a child, before and after scrolling. Test 320 × 568, 390 × 844, 430 × 932 and desktop. Repeat with the keyboard open on device. No background route changes during a save. A simulated failure preserves values and offers retry.

## 2. Make club-wide assignment deliberate

**Reproduce** with a club administrator. Open a named team → Workouts → Assign. The page showed River City Varsity, but the checked radio was All Teams (Org). `pages/coaching/CoachingAssignments.tsx:64,774,807–809,847,944–976` initializes the audience from club privileges. The submit handler uses the organization ID and clears the team ID when that choice remains checked. The one-team fixture exposes the default. A multi-team send was never performed.

- [x] Default to the selected team when scoped to a team. In club overview require an explicit audience. Preserve intentional club-wide prescribing and the existing permissions.
- [x] Show the selected team or squad by name, the number of teams and unique athletes, and the repeat dates beside the action. Use explicit wording such as “Assign to 18 athletes on Varsity”. Require deliberate selection and review for all teams. Do not allow submission while recipients are loading or after a failed lookup.
- [x] Reset and recompute the audience on a scope change. When editing an existing assignment, preserve its original audience until the coach changes it.

**Pass when** a two-team fixture with overlapping athletes defaults to the visible team only, the submitted recipient IDs match the displayed count and all-team scope requires an explicit choice. Repeat for a team coach, club admin and coxswain. The coxswain must retain result entry without receiving assignment creation controls.

## 3. Repair navigation and scrolling

- [x] **Remove duplicate shells.** Visit `/team`, scores, notes, team settings and `/team-management/request-access`. Two 77 px headers, overlapping bottom bars and duplicate focus targets appear on phones. On desktop the team content starts around x = 552, leaving a second sidebar-sized gap. `App.tsx:138,460–499` already wraps protected routes. Remove the extra layouts there and in `pages/coaching/RequestCoachingAccess.tsx:76–85`. Keep one main landmark and one skip target. Replace nested main elements on Dashboard, PM5 and manual entry/detail with sections.
- [x] **Use role-aware destinations.** On signed-out `/library` the avatar offers Settings and Sign out. Offer Sign in and Create account with a return path. For members, surface My team or Join a team in More and on desktop. Reserve Team management for coaches and coxswains and name the access-request path explicitly. Keep admin-only actions gated. Reuse the same labels in `components/Layout.tsx:93–121`, `MobileNavigationDrawer.tsx:36–80,145–178` and `CommandPalette.tsx:54–61`. Suggested labels are Home, Training library, Analytics, Concept2 sync, Settings and Team workouts. Use a real screen title on workout, comparison and team pages. Match Ctrl+K or ⌘K to the platform.
- [x] **Fit the menus.** More has only 60 px of label space per tile at 320. “Log a …” and “Conce…” lose their meaning. At 390 Concept2 sync and Documentation still truncate. Use one column on the smallest widths or two-line labels with equal row heights. Keep the entire tile tappable. Anchor notifications to the viewport on phones. The left edge of Notifications is clipped at 320 because the right-aligned popup is offset by the avatar. See `MobileNavigationDrawer.tsx:100–123` and `NotificationBell.tsx:75`.
- [x] **Distinguish forward navigation from Back.** Scroll to Recent Workouts and open a row. The simulated member landed 1,100 px down the workout, the demo 220 px down. Tapping Train from the lower log landed 77 px down, hiding the breadcrumb. Add location-keyed scroll restoration to the router and focus the destination heading on a new page. Restore the previous list position on Back after data renders. Preserve fragments, in-page filtering and deliberate focus changes. Remove the extra header-height scroll on short screens caused by the full-screen main below the header in `Layout.tsx:241,286`.

**Pass when** each route exposes one shell and the correct active destination. A visitor can sign in from public pages, members can reach their team without requesting coaching access, and opening a workout then pressing Back restores the same row, search and filters. Test account, notifications, Search and More by keyboard and touch. Update [the earlier five-tab description](../../mobile-ux-foundation.md) to match the shipped Home, Train and More structure.

## 4. Fix page width before tuning spacing

| Reproduction | Document width measured | Change |
| --- | --- | --- |
| Home at 768 or 1024, including empty and populated logs | 1,146 px at both widths. Add workout and the right column are off-screen at 768. | Allow the flex main to shrink with `min-w-0` in `components/Layout.tsx:286`. Keep the 760 px minimum table inside its own scroller in `components/RecentWorkouts.tsx:540–541`. Switch to cards based on available content width. |
| Workout detail at 768 | 1,110 px | Wrap toolbar actions and stack the match prompt below its text in `pages/WorkoutDetail.tsx:737–763,916–1011`. |
| Documentation at 320, 390 or 430 | 665 px at all three. Section tabs run off the right side. | Stack the title and section selector. Wrap or use a labeled section menu in `pages/Documentation.tsx:48–65`. Check each section, including notation examples. |
| Populated assignment results at 320 or 390 | 504 px at both widths. Import and completion status escape the page. | Reflow the action strip in `pages/coaching/AssignmentResults.tsx:1934–1965`. Keep the existing 704 px table in its labeled scroller at line 1533. |
| Populated coxswain roster, coach Workouts and coach results at 768 | 1,189, 909 and 992 px respectively | Use cards or compact rows until the space beside the sidebar fits the desktop table. Test `pages/coaching/CoachingRoster.tsx:1067`, `CoachingAssignments.tsx` and the results view together. Team analytics also reached 364 px at 320. |

- [x] Keep the full 256 px desktop sidebar on wide screens. Test a collapsed rail or keep mobile navigation longer if the shrink fix still leaves too little room. At 1440 × 900 the staging sidebar’s link list is 578 px tall in a 459 px scroll region. Group daily destinations first, reduce logo/account/footer padding on short laptops and make a hidden active link scroll into view.
- [x] Contain tables and chart legends locally with an obvious cue when more columns exist. Keep the athlete identifier and primary action visible. Avoid hiding page overflow globally.

**Pass when** document width equals viewport width at 320, 390, 430, 767, 768, 1024, 1280 and 1440. Recheck at 200% zoom, short laptop height, long names and high row counts. All actions remain reachable without sideways page movement.

## 5. Improve contrast, touch and keyboard access

The shared design system has drifted. Both explicit themes held against the opposite OS setting, and System switched as expected. The problem is how individual controls use color.

- [x] **Fix filled actions at the token level.** Save workout rendered 14 px text in `#171717` on `#00845D` in Light (3.81:1) and white on `#059669` in Dark (3.77:1). The broad `html.light .text-white` override in `index.css:248` changes text on filled buttons. Define paired foreground and background tokens for primary, coaching and danger in `index.css:38–42,74–78` and `components/ui/Button.tsx:14–26`. Check filled, hover, pressed and selected states. White on the current light emerald gives 4.71:1. Dark also needs a deeper fill for white text. Preserve the readable sign-in treatment and the distinct coaching accent.
- [x] **Make interactive areas at least 44 × 44 on touch screens.** Measured examples include Home week arrows at 22 × 22, schedule add icons at 28 × 28, roster actions at 32 × 32, export at 34 × 34, avatar at 36 × 36, notifications at 40 × 40 and support Save at 32 px high. Increase the clickable area without growing every icon. Start with `Button.tsx:28–32`, `components/analytics/WeekAtAGlanceWidget.tsx:113–121`, `pages/coaching/CoachingSchedule.tsx:945–957` and `components/Layout.tsx:256–266`. Keep a compact desktop density where needed.
- [x] **Expose names and state.** On phones, Team Workouts hides Calendar, Compliance and List with `hidden sm:inline`, leaving three unnamed 34 × 26 buttons. Give each a persistent accessible name, selected state and short visible label. See `pages/coaching/CoachingAssignments.tsx:338–371`. Mark the current page and selected tabs with text or shape as well as color.

**Pass when** normal action text reaches 4.5:1 in both themes, keyboard focus remains visible, every icon action has a meaningful accessible name and the smallest touch controls meet the repo target. Test with the OS preference reversed and changed while the app is open.

## 6. Shorten the athlete workflow

**Target path**

Home → today’s session or Log a workout → train or enter result → saved summary → return to the same log. Keep the existing PM5 protocol, workout structure, units and publication safeguards.

- [x] **Put the next action before history.** At 390, demo Home opens with lifetime meters, streak and weekly volume. A planned workout or the latest row can require several screens of scrolling. On the member view the manual action is an isolated plus. Put the next planned session and a labeled Log a workout action near the top. If there is no active plan, show a compact choice to log, browse or connect. Keep weekly trends below and the full table on wide screens. See `pages/Dashboard.tsx:266–438`.
- [x] **Make Train match its instructions.** The page says to review the workout first but only Find PM5 is available, and the stepper begins with Connect. Keep the tested connect-first sequence in `components/pm5/PM5Flow.tsx:37,267` and align `pages/PM5Connection.tsx:172–195`. Show a handed-off workout summary when present. Offer Library, Training block and manual logging when there is no monitor. Explain unavailable Bluetooth and give a retry or alternate path. Do not imply a workout was programmed before a receipt.
- [x] **Guide manual entry.** On a blank Save the generic alert appeared, focus stayed on Save and the precise measurement error was below the fold. Put the minimum result fields before optional equipment help, keep plan and split entry expandable, align DOM order with visual order and focus the first invalid input. Replace “Save it in LC first” with “Save to your log. You can publish to Concept2 separately.” Remove leftover LC references in entry, summary and publication copy. See `pages/CompletedWorkoutEntry.tsx:306–315,347–396,456` and `CompletedWorkoutEntryDetail.tsx:70–90`.
- [x] **Lead with the result.** With a long suggested template name, a 390 px workout detail used roughly 510 px just for the suggestion, with near word-by-word wrapping. Actions and export precede distance, time and pace. Put the result and date first, group match details into a compact expandable panel and move secondary template/export tools into an actions menu. Keep History and Compare easy to find. Show template structure and targets above the five usage counters on library detail.
- [x] **Make empty analytics useful.** `pages/Analytics.tsx:478–480` directs an empty account to sync without an action or a manual path. Provide Log a workout and Connect Concept2 links. In populated Analytics the 397 px tab strip fits into 358 px, leaving Power Profile clipped. Use a wrapping or explicitly scrollable selector and bring the active section into view.

**Pass when** a new athlete can save a time-only workout without a monitor, resolve a blank submit without hunting, recognize the saved result and edit it. A returning athlete can reach today’s plan and compare a past piece without losing context. A publication error must leave a clearly saved training log entry.

## 7. Make coaching usable at practice

- [x] **Compress the repeated mobile header.** At 390 × 844 Today starts around y = 584. The desktop version keeps club, team and section controls in compact rows. On phones show the selected team with club context in a single switcher, current destination and a compact section menu. Keep club overview visibly distinct and the team visible when editing. Move management to Tools. Remove repeated breadcrumbs on athlete and results pages. Start with `components/coaching/CoachingNav.tsx:52–95`. Aim for the page heading and first daily action within the top 350 px at 390 × 844.
- [x] **Expose the daily action.** In the 358 px Workouts list the 491 px table puts View Results off-screen. Use a phone row with workout, date, team, completion and a visible Results button. Prioritize Enter results and progress over link creation, PDF, Excel, CSV and import. Keep private sharing explicit and separate from export. In result entry stack the time, split, rate and DNF fields at narrow widths and keep the athlete name visible. Preserve the complete sortable desktop tables.
- [x] **Keep the selected date and team across Schedule, Lineups, attendance, roster and results.** Provide a clear return to the originating practice. Keep frequent mobile actions visible. Move Delete athlete out of the everyday action cluster and retain confirmation. Keep administration separate from club/team settings and label changes that apply across the account. In simulated coxswain views Assign was absent and Administration showed a restriction. Preserve those boundaries.

**Pass when** a coach can find today’s practice, open the roster, record a result and return to the same date and team on a phone. Verify long names, archived seasons, no roster and a populated club. A coxswain can perform allowed practice tasks without private notes or prescribing controls.

## 8. Complete the remaining flows

Training goals now live under Train and are accessible from the training log. Analytics owns personal records and benchmark performance. Settings → Training preferences owns tracking choices and working baselines, including 2k time and split entry. Athlete profile and Training preferences each have their own Save action. Preferences saves automatically. Connections and Account & data are separate sections.

The block preview uses the proposed dates until enrollment. Demo review uses the same sample attempts throughout. Unavailable links offer recovery, the library separates personal drafts from public proposals, and support sessions retain their draft while adding an exercise. Sign-in errors replace progress messages.

### Original findings and acceptance criteria

| Priority | Finding and action | Acceptance check |
| --- | --- | --- |
| P1 | **Settings.** At 390 the profile page was 2,316 px tall. Delete account, database maintenance, a blank backfill console and Delete All Workouts all preceded Save Preferences. Put Save beside the edited section. Separate account/data management, collapse maintenance and label auto-saved appearance changes. See `pages/Preferences.tsx:199–227,526–736`. | A profile change can be saved without passing a destructive action. Pending edits survive validation errors. Switching tabs gives clear feedback about unsaved changes. |
| P1 | **Training block.** The unstarted preview showed Jul 6–Sep 27 while setup computed Dec 21–Mar 14. Configure, Turn on and the setup form competed. Use one date range from the draft, label previews clearly, and offer one state-specific action. Replace “disable completion and review writes” with a plain explanation. See `pages/TrainingBlock.tsx:2133–2170,2224–2268`. | Setup, active and paused states agree on dates and available actions. Opening a week keeps the selected day visible. No eligibility or matching logic changes. |
| P1 | **Demo trust.** Try Demo Mode → Recent Workouts → 10k showed Invalid Date, missing distance and zero time. The sample contains 10,000 m and 40:00. `pages/WorkoutDetail.tsx:113–125` casts the log row directly to a detail object. Use the existing mapping for the demo shape in `data/demoData.ts:99–120`. Check history, comparison and guest-only controls with the same fixtures. | Demo list, detail, history and comparison agree on identity, units and dates. Never present absent samples as a measured zero. |
| P1 | **Recovery.** Missing workout and comparison IDs show only “Workout not found.” Missing template and manual edit links have similarly limited recovery. Provide Back to log, Browse library or Retry as appropriate. Preserve entered data on transient failures. See `pages/WorkoutDetail.tsx:507`, `WorkoutComparison.tsx:326`, `CompletedWorkoutEntry.tsx:355`. | A stale link gives a safe next step without exposing data from another account. Distinguish offline, no results and expired access. |
| P2 | **Library and support work.** New Draft competes with Propose Workout. Strength & Mobility pushes session choices below three stacked counters and gear filters. A new session can reach an empty exercise list late in the form. Prioritize personal creation and search, explain public proposal separately, condense counts and offer exercise creation early. | Create a personal draft or a first exercise and session without losing edits. Clear filters restores the visible list. Proposal review remains admin-only. |
| P2 | **Public copy.** The missing SSO token view displays “Bootstrapping session...” alongside failure. Replace progress with a single recovery message. Keep useful expired-share instructions. Check naming across About, Docs, login, recovery and mobile titles. | A signed-out visitor can distinguish progress, failure and the next action. About and Docs have an easy path back to sign-in. |

## Coverage and release checks

| Area | Rendered locally on phone and desktop | Still needs verification |
| --- | --- | --- |
| Public | Login, create account, forgot/reset, welcome, About, Privacy, public library, Docs, 404, SSO, confirm and callback errors, consent, expired results and leaderboard shares | Real email, OAuth, successful return paths, valid and revoked shares, full onboarding persistence |
| Shell | Home, More, account, search, empty notifications, feedback, member and visitor navigation, demo, theme states | Unread and long notifications, keyboard and screen-reader traversal across the complete app, installed Back gestures |
| Athlete | Empty and populated log, new/invalid/saved/edit manual entry, workout, history, compare, analytics, disconnected Train and scan start, development sync, download entry, Settings tabs, Diagnostics | Production Concept2 connect/import/reconnect, actual publication, export contents, locked edits, real long histories, live PM5 phases |
| Planning | Library, detail/edit, draft, proposal and restricted review, strength/mobility and new session, block setup and week controls | Successful proposal/admin moderation, support exercise round trip, active/paused plan changes and completion matching |
| Team | Join, My Team, scores, notes, settings, unavailable team search item, access request | Real invite, identity linking, transfers, populated notes and scores, multiple memberships and role changes |
| Coaching | Today, tools, roster/add/detail, schedule/event/session, lineups, workouts/assign/results/entry, analytics, live landing, weekly focus, seasons, administration, setup and settings. Sampled coxswain Today, roster, workouts and restricted administration. | Multiple clubs, season transitions, live sessions, real attendance and result persistence, protected notes, destructive confirmations, admin feedback queue and production role enforcement |

### Repeatable acceptance run

1. Use fixture accounts for a new athlete, returning athlete, member, coach, club administrator and coxswain. Include long names, two teams, 30+ athletes, no results, pending saves and failed loads. Keep writes confined to disposable data.
2. Add browser regression tests for the P0 reproductions before implementing the fixes. Assert click ownership, focus return, visible submit buttons, one shell, document width and audience IDs. Capture both desktop and mobile screenshots. Use focused Vitest tests for route labels, permissions and state transitions.
3. Pair each PR with a phone and desktop walkthrough of the affected path. Check Light, Dark and System, keyboard-only operation, zoom and loading/error recovery. Run the repo’s lint, build and test gates for implementation changes.
4. On installed iOS and Android builds check the notch and home indicator, landscape, keyboard open and dismissed, dynamic text, VoiceOver/TalkBack, Back, deep links and resume. Pair a PM5, deny and restore permission, review a workout, connect, program, row, disconnect, recover and save. Confirm the distinction between a saved result and its Concept2 publication.
5. Before release, verify real role and team boundaries with test accounts and the production-equivalent sync UI. Record build, account role, device, viewport, result and any remaining blocker. Update `working-memory/systemPatterns.md` once the team adopts the shell, dialog, scroll and assignment-scope conventions.
