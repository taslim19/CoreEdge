# VoltEdge design direction

Kind: software — image and video hosting for developers.

## Reference

This pass applies Leonxlnx/taste-skill, `design-taste-frontend` version
`tasteskill2.5.1`, reviewed from upstream commit
`952435f63acece7d2fcb4b4d3c1786c1c43603e0`.

Source: https://github.com/Leonxlnx/taste-skill

Read before implementation: the skill's copy, copy-voice, system, layout-v4,
sections and relevant motion/card references. This project uses its design
principles, not an installed kit, generated templates or automatic hooks.

## Facts and voice

- Product: upload an image or video and receive a shareable media link.
- Audience: people sharing media and developers integrating uploads.
- Main action: Upload a file.
- Existing client size limit: 2 GB. Files larger than 10 MB use the existing
  direct-to-storage init / PUT / complete flow.
- Existing account tools: API keys, webhooks and account settings.
- Keep the existing brand, routes, storage conventions and working controls.
- Do not invent pricing, customers, upload speeds, uptime or usage figures.
- Voice: technical and direct. Use upload, file, link, API key and webhook
  consistently. Explain mechanisms rather than promise outcomes.

## Shared system

Retain the azure brand rather than randomly deal a new palette. A charcoal
canvas and warm-white light theme keep the interface neutral; blue marks
primary actions, links and focus. Use the existing self-hosted Geist and Geist
Mono instead of introducing remote font requests. Headings use size and spacing
rather than heavy weight. Use one sharp radius family, generous readable prose,
visible field labels, keyboard focus and practical mobile controls.

The shared values live in `src/app/polish.css` as `--taste-*` tokens. Page
styles remain scoped to `.ve`, `.vd` and `.docs` to avoid cross-route collisions.

## Page plan

- Landing: a category-led headline beside the actual upload control. The
  product is usable, not a decorative dashboard mock. Remove redundant
  marketing strips; show fewer file-specific capabilities, then the actual
  API examples and a direct closing action. Keep content edges aligned and
  the desktop hero spacious. Allow content to grow on smaller screens and
  when upload results or recent history expand.
- Dashboard: a compact account workspace, with clear navigation, readable
  real account information and useful key/webhook forms. Avoid treating
  independent settings as repeated promotional cards.
- Docs: a technical reference with a navigable index, clear section and
  endpoint hierarchy, readable code and contained horizontal code/table
  scrolling. Keep all API examples and interactive request logic.
- Motion: one finite entrance, deliberate hover/press feedback and functional
  state transitions. Respect reduced motion. No decorative looping counters,
  scroll reveals, fake progress or unrelated WebGL.

## Intentional adaptations

This is an existing Next.js application with server routes, not a static
marketing export. The user's instruction for this task is source-only: **do
not run the app, a server, a build, TypeScript, or a browser**.

Consequently this pass does not install the kit, execute its hooks, run its
browser/checker/gate scripts, change the framework output mode, or claim a
Taste Skill gate pass. Its strict full-screen marketing-section recipe is
not imposed on account forms, API documentation, dynamic upload results or
small screens: content must remain accessible as it grows. Existing brand
colours and local font assets replace the random palette/type deal. Motion
serves the existing product interactions rather than adding dealt effects.

## Verification boundary

Only source inspection and Git-level checks are permitted for this pass.
Rendered layout, browser behaviour, accessibility measurements and performance
remain unverified until the application can be run with the user's permission.
A source review is not evidence of a successful build or a visual gate pass.


## Frontend AI Skills refinement

The following pass applies JustineBijuPaul/frontend-ai-skills at upstream commit
`f52d23c5b8f51caefccb97ea2bc88f6db7bc6120`. The ten reviewed modules match that revision byte-for-byte.
Source: https://github.com/JustineBijuPaul/frontend-ai-skills

Use the smallest relevant set, as directed by its router: UI/UX design, design
systems, responsive design, accessibility, Framer Motion, micro-interactions,
motion accessibility, forms/validation and frontend code review. These are
engineering guidelines, not a replacement component kit or a reason to add
cinematic animation dependencies. Retain the existing Taste visual direction.

- Landing: visible custom-name guidance, inline upload/copy failures, accessible
  upload progress, retry-friendly file selection, confirmed clipboard feedback
  and timer cleanup. Add paired, keyboard-operated API-example tabs.
- Dashboard: keyboard-operated workspace tabs with responsive orientation,
  semantic Enter-submit key/webhook forms, native validation, helper text,
  autocomplete and clear disabled/error feedback. Render panels immediately
  instead of delaying them for an exit animation.
- Docs: uniquely paired example tabs, keyboard-focusable code/table overflow,
  mobile index refinements and truthful clipboard success/failure feedback.
- Shared: preserve reduced-motion information, add forced-colour selection/focus
  cues, and ensure page CSS cannot accidentally reveal hidden tab panels.

No dependencies, backend routes, auth requests, upload requests, API examples,
or storage conventions are changed. Existing form handlers remain in place;
only their submission/validation and presentation are refined. The source-only
verification boundary above still applies: no app, build, typecheck, browser,
or test suite was run, and no rendered/audit/performance pass is claimed.
