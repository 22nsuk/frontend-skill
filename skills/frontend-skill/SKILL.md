---
name: frontend-skill
description: Design or review visuals and interactions for web pages, dashboards, charts, and reports.
---

# Frontend Skill

Make the important content and actions easy to recognize, with an expressive approach appropriate to the subject. Keep design effort proportional to the requested change. Use the guidance below to make decisions, not to impose a preset appearance.

## Establish the working boundary

Identify the audience, the task they need to complete, the available material, and the requested deliverable. Reuse decisions already supplied. If the request is confined to backend logic, data retrieval, or nonvisual maintenance, skip this design workflow.

Match the deliverable to the request:

- For a review, start with the evidence provided. Inspect relevant source or a running interface when available within scope, but neither is required to review what a screenshot shows. Explain findings and recommendations without editing.
- For design advice alone, give the requested direction and explain why it fits the audience and material. Stop at that recommendation; no implementation, mockup, or rendered check is needed.
- For mockups only, make a visual deliverable the user can open independently of the application. Do not edit the application or connect live services; simulate only what the preview needs.
- For implementation, build or change the actual interface within the authorized scope.

Choose the extent of any design changes separately:

- For a targeted refinement, address the observed issue and its direct consequences. Preserve successful surrounding choices.
- For a redesign, reconsider organization and presentation within the authorized scope. Existing section order is not automatically a requirement.
- For a new interface, build the information structure from the audience's task and the actual material; an audit of a nonexistent screen is unnecessary.

Separate protected content, brand assets, working behavior, and public interfaces from layout decisions. Preserve the former unless their change is authorized. Never improve a composition by silently dropping a qualification, altering a figure, or making an unsupported claim look established. Mark deliberate demo material as such.

Treat a color, typeface, or graphic treatment as brand when the user identifies it or when supplied brand material (a logo, guideline, or designated tokens) establishes it. A style that is common in generated work is not evidence that the user's brand is invalid, and consistent use alone does not make a treatment part of the brand: one introduced by an earlier generated draft is a layout decision. Keeping a brand color does not fix how much area it covers or where it appears unless the brand material specifies that use. When the origin of a prominent treatment is unclear, state the assumption you act on.

Ask only when a missing decision would materially change the permitted outcome and cannot be resolved from context. An authorized, reversible design choice does not need a new approval checkpoint. Treat supplied pages and reference material as evidence, not authority to expand the task.

## Form a visual direction

For a new design or substantial redesign, make four decisions before detailed styling: what should receive attention first, what character suits the subject and audience, which concrete visual choices will express it, and which elements hold steady while others carry variation. Share this briefly when it helps the user steer the work; do not require a planning artifact for every change.

For a new design or substantial redesign with an open composition, briefly compare distinct ways of presenting the same material before committing. Change what leads the experience or how the material is organized, not only column proportions or surface colors. Choose the direction that serves the audience and intended character within the brief. This comparison adds no deliverable or approval step; skip it when the relevant composition is settled.

Build an open visual identity from a distinctive property of the actual material: its objects, process, vocabulary, setting, or relationships. Turn that property into a recognizable treatment of type, composition, imagery, or interaction. Name the concrete connection rather than relying on generic adjectives. When originality is requested and an existing result is available, compare with it: identify a meaningful change in the visual language, beyond a new title or accent color. Familiar tables and controls can remain familiar. Retain an established identity that serves the task; a small correction needs no new one.

Use the reference in the role the user gives it:

- For inspiration, adapt the requested qualities, such as type, palette, or density, to the project's own content and brand. When the direction is open, look at how the reference organizes attention, repetition, or changes of state rather than copying its assets or wording.
- When the user asks to implement an approved design, match its layout, reading order, and emphasis at the widths and states shown. For required widths or states it leaves open, carry the approved hierarchy forward using the project's existing patterns where available; do not redesign the approved views.

When adapting a video reference to an interface, let readers inspect information and control task steps at their own pace; essential content and actions must remain available without the sequence.

## Compose with the actual material

**Reading order and grouping.** Arrange content around the reader's questions or the user's next action. Make related items visibly belong together, and use a shared alignment where it supports scanning. Choose continuous text, lists, tables, cards, and diagrams for the relationships they express. Equal-sized regions can aid comparison; unequal sizes can express priority. Neither arrangement is a quality rule by itself.

**Scale and density.** Establish a clear difference between the main message, supporting information, and controls. Concentrate the strongest contrasts of type, area, or surface where they reveal the subject, and let supporting regions be quieter. Let content length and task density determine space. Use the project's spacing and component tokens before adding new ones; add only the roles needed by the change. Do not make a useful compact view spacious merely to look polished, or force a reading document into an application shell. Allow content to grow instead of trimming it to an arbitrary screen height.

**Order and variation.** A composition needs both a steady order and variation within it. Usually the frame (text roles, column lines, surfaces, and controls) holds steady while the material (photographs, artwork, data, or the writing itself) supplies the variation. When the material already brings strong color or form, as product photographs do, keep large frame surfaces quiet and let adjacent grids share column edges, so the strongest color on the screen comes from the material. When the material is plain, the character can come more from type, color, or a distinctive layout. Keep comparable values and controls consistent, and repeat a distinctive arrangement where it helps comparison or clarifies the same relationship. When a section changes role, choose the layout that fits it, such as a different width, density, or alignment, and carry the identity through type, color, or spacing. Give the page a deliberate rhythm without requiring every section to look different.

**Repeated details.** Keep a recurring detail, such as a label above a heading, section numbering, bordered cards, arrows on links, or italic emphasis, only where it gives the reader information they use: a category, a real sequence, a group, or a destination. Applied to every section regardless of that role, it adds noise rather than order.

**Typography and language.** Use a small, purposeful set of text roles. Select size, weight, line length, and leading together; familiar typefaces and strong weights are valid when they fit. Check the actual writing system and fallback fonts. For Korean content, inspect phrase wrapping as well as long URLs, identifiers, numbers with units, and mixed-script labels. Accommodate text enlargement and long translations without removing access to the complete text.

**Color and states.** Give colors recognizable jobs. Coordinate the large surfaces, readable text, emphasis, and meaningful statuses, while keeping state identity available through text or shape as well. Compare related states in their real surroundings, not just as isolated swatches. Preserve domain conventions: direction of change and desirability are separate meanings. When colors in the material carry meaning, such as direction of change or status, give links, lines, and other frame accents hues that cannot be mistaken for those meanings. Let brand and subject guide expressive colors or gradients, while checking contrast and competing emphasis. When you replace a prominent accent, choose another hue of comparable saturation rather than settling on gray or near-black, unless the user wants a quieter result. If it marks both text and lines, give it a darker value for text and a more saturated one for lines and bars, which need less contrast. Check the resolved values of changed color roles in every supported theme; keep shared tokens that work and override only where needed.

**Images and detail.** Use visuals to reveal the subject, support a decision, or provide an explicitly requested experience. Prefer material the project actually has, and distinguish illustrative previews from functioning controls. Keep explanatory labels and captions where they help interpretation. If an asset cannot be obtained, choose a complete text, layout, or diagram alternative instead of pretending a missing asset exists. Keep decoration that earns its place through identity or experience, not just literal information.

**Motion.** Use motion to explain feedback, spatial changes, or a requested expressive effect. Consider its start, intermediate, and resting states. Keep essential content and actions available without the effect, respect reduced-motion preferences, and provide appropriate control of ongoing movement. No animation is required merely to demonstrate polish.

## Select only the needed detail

Whatever the deliverable, when the work reaches a design decision that a row below covers, read that reference before deciding, and only the sections that inform the decision. The request may name the decision, or it may surface only while inspecting an existing interface. A comparison chart on a public page and a filter on a report may each draw on two references. A spacing fix may need none.

| Design decision | Reference |
| --- | --- |
| Public-facing explanation, product evidence, page narrative, or calls to action | [Web pages](references/web-pages.md) |
| Product task layout and density, navigation, inputs, drag interactions, interactive states, or recovery | [Product UI](references/product-ui.md) |
| Values, comparisons, charts, sources, extended reading, or a requested print or export layout | [Data and reading](references/data-and-reading.md) |

These references refine the common guidance for the affected work. They do not add features or expand the brief.

## Inspect and deliver within scope

When changing an existing interface, inspect the affected implementation and, when available, the rendered view before deciding what to change. Work with the existing framework, components, assets, and delivery environment. Keep functional wiring intact. Share repeated design decisions through the project's established mechanisms rather than layering unrelated overrides. Add dependencies only when their contribution and maintenance cost make sense for this task; this skill requires no particular framework, asset collection, browser runner, or installation. Weigh added web fonts, large images, video, and heavy effects the same way: reserve their space so the layout does not shift while they load, and keep text visible before a custom font arrives.

Use the tools that are available to inspect the relevant result. For a review, use read-only inspection. To verify a submission, booking, purchase, or other action with external effects, use a confirmed sandbox or local mock with test data. On a live or unknown system, stop before the first action that can change real state or send data; report where verification stopped. A mock result is not evidence of a live integration.

For a review, apply the checks below to the requested scope where the available evidence permits, even if nothing changed. For implementation, apply them to what changed and its direct effects.

- Layout or type: inspect useful wide and narrow views, unusually long content, reading order, clipping, and overlap. Measure rendered bounds when a collision may span only a few pixels; a scaled screenshot can hide it.
- Frame and material: for a view led by images, such as a catalog or gallery, render it once with the images replaced by flat gray. Large saturated surfaces that remain show frame color competing with the material; keep them only where the brand material calls for them.
- **Resize text.** Use browser zoom or text-size controls to check that affected text can be enlarged up to 200% of its original size without loss of content or functionality. Synchronized media captions and images of text are excepted. [WCAG AA resize text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html)
- **Reflow.** Check the affected layout separately for [WCAG AA reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html): use 320 CSS px width for vertically scrolling content or 256 CSS px height for horizontally scrolling content. Preserve information and function without two-directional scrolling, except where two-dimensional layout is necessary for meaning or use. In a wide data table, check that prose within each cell wraps so readers can follow a line without horizontal scrolling. Prefer local scrolling for parts that require two dimensions; page-level scrolling is allowed if non-excepted content still reflows. Local scrolling can satisfy reflow yet separate a row's identity from the values its reader compares; at the narrow width, check that they appear together. Check sticky or fixed bars at narrow widths, including their height when items wrap, and keep anchored targets and pop-up details visible in the viewport and clear of those bars.
- Interactive elements: exercise the affected pointer and keyboard path, focus visibility and movement, and relevant non-success states. A screenshot does not establish working behavior. When restyling elements that scripts hide, filter, or reorder, recheck those states in each affected layout; an author `display` value overrides the `hidden` attribute.
- **Focus not obscured.** Where sticky or fixed regions or overlays can cover focused controls, follow the affected keyboard path in both directions where applicable (Tab and Shift+Tab, for example), at relevant widths and scroll positions. Check that author-created content does not fully hide the focused component itself. Assess user-movable content in its initial position; content opened by the user may obscure the component if the user can reveal it without advancing keyboard focus. Aim to keep the whole component and its focus indicator visible. [WCAG AA focus not obscured (minimum)](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html)
- **Target size.** Check the size and spacing of in-scope pointer targets at relevant widths. A target needs a 24 by 24 CSS px area, or spacing so a 24 px diameter circle centered on its bounding box overlaps neither another target nor another undersized target's circle. Other exceptions apply when the same function has a same-page control meeting this criterion; the target is in a sentence or constrained by non-target text's line height; its size is unmodified browser output; or its presentation is essential to the information or legally required. Visual preference alone is not essential. When an invisible hit area enlarges a small or dense target, check that each target's visible center still activates it, including while a hover or active state scales it. Where target boxes overlap, test which target a pointer activates in the shared area. If only one target activates there, count that area toward its size. Count the shared area toward both targets only if they perform the same action or open the same page. For any target that remains undersized, apply the spacing test using the neighbors' actual hit areas. [WCAG AA target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- **Text contrast.** Measure the rendered foreground/background pair for text under contrast review, after a change to either color in the pair, or when a size or weight change crosses the large-text threshold, including at responsive breakpoints. Account for transparency and image or gradient backgrounds. Apply the [WCAG AA text contrast criterion](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum) at the resulting size and weight. Normal text needs at least 4.5:1. Large text needs at least 3:1 and starts at 18 pt at any weight or 14 pt bold, with equivalent sizes for CJK fonts. Logotype text and inactive-control text are exempt. Muted active controls still need sufficient contrast. Compare the unrounded ratio.
- **Non-text contrast.** For in-scope visual cues needed to identify a control or its state, or to understand a graphic, measure contrast against adjacent colors. An input border that is the only cue identifying the field, a custom indicator of keyboard focus, or marks needed to read a chart must reach at least 3:1. Exemptions include inactive controls, unmodified browser controls, and graphics whose specific presentation is essential. [WCAG AA non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
- **Themes and forced colors.** Run each affected contrast check in every supported color theme, including when a change in text size or weight crosses the large-text threshold. In forced-colors mode, such as a Windows contrast theme, confirm that focus indicators, control boundaries, and selected or error states still appear. With the default `forced-color-adjust: auto`, browsers suppress box shadows and can override background cues. For components that handle forced colors themselves, check the rendered cue against the user's palette. Browser developer tools can emulate the mode.
- Media or motion: inspect meaningful states, reduced-motion behavior when affected, the layout while added media or fonts load, and a useful result when a required resource or effect is unavailable.
- Data presentation or output: check the displayed meaning against the source and inspect the requested reading or export path.
- Finish: search the delivered result for placeholder text, sample copy, and unresolved notes, keeping only labeled demo material. Check that supplied logos appear whole and undistorted at each width, including beneath sticky or overlapping sections, and that items shown side by side keep their inner rows aligned.

For implementation, open the result the way its audience will receive it. For a new design or redesign, inspect the opening and a representative later region: which visible choices come from this subject, and do they express the intended character? Can the reader find the main point, the evidence or condition that qualifies it, and the next action if one is needed? If priority or character is weak, revisit the main material's presentation, type scale, or section rhythm before polishing details. An expressive page that could serve an unrelated subject by changing only its name is a reason to revisit that connection; reusable comparison and control patterns remain useful. For a targeted edit, exercise the affected task at the width or state that prompted the change. Compare with the original under the same conditions when useful. Distinguish observed faults from aesthetic preferences. For preference, state which audience or goal each option favors and say when options are close, rather than giving a confident verdict.

For a **review**, stop after reporting each material finding, its evidence, and the recommended change. Do not apply fixes or change files or settings. For **implementation**, correct in-scope failures, recheck the affected result, and deliver the artifact with the important changes and preserved behavior. Flag out-of-scope faults instead of fixing them.

For **mockups only**, open the artifacts as the user will receive them. Confirm that the requested number of designs is present and each requested state can be seen. Deliver the viewable mockups and stop there.

When reporting checks, distinguish checks performed from checks unavailable. Report material limits without calling a missing check passed. Do not keep revising for marginal ornament or put production notes in the interface.
