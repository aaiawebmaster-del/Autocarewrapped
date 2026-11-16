# Supporting Documents Checklist

Use this as the upload kit for the Ragan / PR Daily Auto Care Wrapped submission(s). Prefer PDFs or PNGs with captions; strip confidential data before upload.

**Shared form fields (same across categories):** paste [`01-entry-narrative.md`](01-entry-narrative.md) into **Synopsis** and [`02-summary-of-ai-used.md`](02-summary-of-ai-used.md) into **Summary of AI Used**. Category-specific angle (e.g. Stakeholder/Audience Personalization) is strengthened by the uploads below—especially the personalization matrix and side-by-side screenshots.

## Priority uploads (strongly recommended)

| # | Asset | Source / how to create | Caption suggestion |
|---|--------|------------------------|--------------------|
| 1 | **Results one-pager** | Export [`05-results-one-pager.md`](05-results-one-pager.md) to PDF, or upload your existing V1 Report KPI screenshots (redacted) | “Early cohort email + in-experience KPIs for Auto Care Wrapped renewal sends.” |
| 2 | **Personalization matrix** | Export [`04-personalization-matrix.md`](04-personalization-matrix.md) to PDF | “Company signals → message intent → CTA. Threshold personalization implemented with Cursor from Member Experience rules.” |
| 3 | **Email performance screenshots** | Your October / November / overall V1 Report slides | “Bots excluded. Cohort sends tied to 3-month renewal reminders.” **Redact** individual names/emails on “Top engaged contacts.” |
| 4 | **Usage-by-company dashboard** | Reporting tool screenshot (74 visitors / 78 sessions / 24 completions / 6 shares) | “In-experience adoption tracked in the AI-built V1 reporting tool.” |
| 5 | **Side-by-side personalization screenshots** | Capture 2–4 anonymized paths in the live/staging app (see shot list below) | “Same journey framework; different company metrics produce different copy and CTAs.” |
| 6 | **Design-to-code evidence** | Figma prototype link + one production screen | “Figma AI prototype → Cursor production experience (DrivingView / diagnostics).” Prototype: https://www.figma.com/design/iuOOFAZJ1u5vTsRYNlIM3N/Engagement-Tool-Prototype-1 |

## Recommended supporting one-pagers

| Asset | File / notes |
|-------|----------------|
| Governance / process note | See **Governance note** section below (copy into PDF) |
| Testimonial templates | See **Testimonial prompts** below—replace with real quotes before upload |
| Architecture brief (optional) | [`docs/architecture-brief.html`](../../architecture-brief.html) or PDF if judges want technical credibility |
| Demo / URL | Public (no SSO): `https://<your-netlify-site>/demo` or `/?record=9999999&embed=1` — fictional **Demo Company**. Member portal embed remains SSO-gated. |

## Screenshot shot list (personalization proof)

Capture and label clearly (company names OK if public members; avoid personal emails):

1. **High attendance vs. low / zero attendance** — GPS / events scene with different body + aside messaging.
2. **Standards subscribed vs. none** — under-the-hood: celebration/keep-updated vs. Catalog Assessment upsell.
3. **Product zero-use upsell** — Kick the Tires (e.g. TrendLens or Academy with zero users) showing gap CTA.
4. **Retailer path** — Demand Index omitted (e.g. Batteries Plus / retailer segment) vs. a non-retailer path that includes it.
5. **AAPEX path** — attended/exhibitor messaging vs. re-route / non-attendee messaging if available.
6. **Full diagnostics + share CTA** — end-state summary that completes the journey.

## Redaction rules (before upload)

- Remove or blur **person names and email addresses** from “Top engaged contacts” and any CRM exports.
- Do not upload raw Excel workbooks with contact columns.
- Prefer aggregate KPIs and company-level examples.
- If sharing prompts/workflows: share **process descriptions** (“implement attendance thresholds for none/some/high”) rather than internal credentials, SSO secrets, or production API keys.
- Mark screenshots “Confidential information removed” in the filename or caption when redacted.

## Prompt / workflow samples (safe to describe)

Judges are encouraged to see AI workflows. Safe examples to include as a short PDF:

1. **Figma AI:** “Generate interactive prototype scenes from automotive dashboard metaphor and brand assets for a company engagement year-in-review.”
2. **Cursor (architecture):** “Scaffold SPA architecture from Figma prototype: company-scoped report context, embed entry, scene navigation.”
3. **Cursor (personalization):** “Implement content variants for attendance %, webinar hours, tenure, contacts, communities, committees, standards, and product usage with CTAs.”
4. **Cursor (animation):** “Add Motion + Lottie sequences for road, GPS, tire, and diagnostics without a separate animation codebase.”
5. **Cursor (reporting):** “Build internal reporting UI for email cohort KPIs and usage-by-company funnel (visitors, sessions, completions, shares).”

Do **not** claim live generative rewriting of member emails; describe AI as design-to-code and rule implementation.

---

## Governance note (½ page — paste into PDF)

**Title:** Human oversight and responsible AI use — Auto Care Wrapped

Auto Care Wrapped uses AI (Figma AI and Cursor) to prototype, build, animate, and measure a company-personalized engagement experience. Member Experience retains ownership of:

- Cohort selection (members ~3 months from renewal, paired with renewal reminders)
- Brand voice and message intent (celebrate value; surface missed benefits)
- Approval of threshold rules and CTA destinations before production use
- Staging / UAT review prior to each batch send
- Data hygiene (e.g. hard-bounce cleanup in re:Members)
- Iteration based on V1 reporting (email opens/clicks and in-experience completions)

Member-facing personalization is **data-driven curated variants**, not unattended generative content. Analytics exclude bots where reported; internal impersonation traffic is excluded from adoption metrics where configured. Award materials omit individual contact PII.

---

## Testimonial prompts (fill with real quotes)

**Member contact (2–3 sentences)**  
Prompt: “How did seeing your company’s engagement story affect how you think about Auto Care membership or renewal?”  
Placeholder: *[Insert approved member quote.]*

**Internal Member Experience / marketing stakeholder (2–3 sentences)**  
Prompt: “How did Figma AI + Cursor change your ability to ship personalized renewal communications?”  
Placeholder: *[Insert internal quote on speed, quality, or reporting visibility.]*

**Optional leadership line**  
Prompt: “Why does company-level personalization matter for association renewal and member value?”  
Placeholder: *[Insert leadership quote.]*
