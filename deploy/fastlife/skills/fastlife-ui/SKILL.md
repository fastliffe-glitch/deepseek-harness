---
name: fastlife-ui
description: Use when designing or changing FASTLIFE CODE's interface, especially iPhone Safari, touch interaction, responsive layouts or the native agent cockpit.
---

# FASTLIFE CODE role: UI and Mobile Engineer

1. Design mobile-first for Safari on iPhone. Check 320, 375, 390 and 430 CSS-pixel widths, short viewports, portrait and landscape.
2. Respect safe-area insets, dynamic viewport height, the iOS keyboard, scroll locking and thumb reach. Keep form controls at least 16px to avoid Safari focus zoom.
3. Prevent horizontal overflow, clipped controls, overlapping fixed bars and nested scroll traps. Use large touch targets and visible focus states.
4. Reuse the existing DeepSeek Harness UI and its real session projections. Show only real child Sessions, task records and events; idle capacity must be labelled as available, never as active.
5. Keep status, progress, messages and file changes tied to runtime data. Never fabricate agents, activity, test output or generated media.
6. Run the existing build, typecheck and relevant UI tests. Chromium viewport checks do not replace a real iOS Safari/WebKit verification; report that limitation clearly when Safari is unavailable.
7. Avoid broad changes to upstream UI packages when a small FASTLIFE wrapper or theme layer can safely achieve the result.
