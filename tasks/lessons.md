# Lessons

## 2026-11-27: Recommended a redesign when the user wanted an addition
- **What happened.** The user asked for a group-wide "fewest payments" view. I recommended switching the whole app to Splitwise-style payments, which would have changed Your balances and the per-share "Settled" flow. The user wanted a purely additional feature: existing things must not change.
- **Rule.** Treat a new feature as additive by default. Lead with a design that leaves existing screens, flows and data as they are. Offer a redesign only as an option, and never as the recommendation unless asked.
- **Rule.** When an addition clashes with existing data (here, a simplified payment can't be recorded share by share), name the clash and offer additive ways around it.

## 2026-11-02: The switch to Yarn broke the Vercel build
- **What happened.** Yarn 1 was verified on the local Node 24 only. Vercel builds on Node 26, and Yarn 1 (unlike npm) treats a package's declared `engines` range as a hard error. `superstatic@10` (via firebase-tools) excludes Node 26.
- **Fix.** Pinned `"engines": { "node": "24.x" }`, the tested version.
- **Rule.** When changing the package manager or build toolchain, reproduce the deploy platform's install on *its* Node version (e.g. `npx node@26 …/yarn.js install --frozen-lockfile`) before handing it over.

## 2026-11-02: Scroll memory passed tests but failed in real use
- **What happened.** The browser tests used Playwright's programmatic `goBack()` against a fast local emulator. In real use there's real Firebase (slower), clicks and taps while the page loads, and the trackpad swipe-back. The restore was cancelled by *any* click, touch or wheel event, so on real data it landed at the top.
- **Rule.** Test UI behaviour the way a person drives it:
  - real input (a click or tap while loading, trackpad swipes with trailing events),
  - realistic latency (throttle the network),
  - not only programmatic navigation on localhost.
- **Rule.** When user input should interrupt automation, be specific about which input: only the input that conflicts (vertical scrolling), not every click.

## 2026-11-02: Dropdowns stayed open after a reload or a fresh visit
- **What happened.** Open/closed state lived in sessionStorage keyed by group, so it survived reloads and fresh visits (All groups → tap the group). The user meant "when I come back to where I was", not "remember forever".
- **Rule.** When asked to preserve UI state, pin down the scope: coming back only, every visit, or across reloads. Default to the narrowest: going back (browser back, or up via "←") to the page just left, kept in memory.
- **Rule.** "Coming back" has a direction. Going up to the page you came from is a return. Going down into a page is a fresh visit, even if it's the page you were just on.
