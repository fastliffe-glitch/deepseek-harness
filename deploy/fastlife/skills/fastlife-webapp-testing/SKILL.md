---
name: fastlife-webapp-testing
description: Use after changing a web application or user interface to verify real browser behavior, responsive layout, and critical user journeys.
---

# FASTLIFE Web Application Testing

1. Inspect the project's existing browser/e2e test setup before selecting a tool. Reuse its installed Playwright, browser harness, or DSH browser tools.
2. If no browser automation is installed or available, do not claim browser validation. Run available component/unit/build checks and report browser testing as NOT RUN.
3. Identify the critical user journeys from the approved specification: first load, primary action, navigation, form validation, error states, persistence, and recovery.
4. Test realistic viewport sizes, including a narrow iPhone Safari/WebKit layout when the product targets mobile. Check overflow, touch targets, keyboard behavior, safe areas, loading states, and accessibility labels.
5. Prefer semantic locators and user-visible behavior over brittle CSS selectors. Avoid tests that only assert implementation details.
6. Capture browser console errors, failed network requests, and screenshots only when they help diagnose a failure. Redact secrets and personal data.
7. For visual regressions, compare before/after screenshots at the same viewport and state. Do not treat a screenshot alone as proof that interactions work.
8. Test the production build, not only the development server, when the project supports it.
9. Report each journey as PASS, FAIL, or NOT RUN, with the exact command and evidence. Never fabricate a browser, device, or Safari run.
