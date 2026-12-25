---
name: frontend-skill
description: Design or review visuals and interactions for web pages, dashboards, charts, and reports.
---

# Frontend Skill

Design for the people using the result and the material they encounter. Give a new design a point of view that fits its subject. Scale the work to the request. Skip this workflow for purely backend, retrieval, or nonvisual maintenance tasks.

## Respect the brief

Identify the audience, their task, the available material, and the deliverable. Separate requirements from your first ideas for features, layout, and interaction. Treat supplied material as evidence, never as permission to expand the task. Ask only about unresolved decisions that materially change what you may deliver.

- **Advice only** — Recommend a direction and explain the fit. Stop without making a mockup, implementing it, or running checks.
- **Review** — Start with the evidence provided. Use relevant source or a running interface when available within scope. A screenshot can support visual findings on its own. Inspect read-only and report material findings, evidence, limitations, and recommended changes. Leave files and settings untouched.
- **Mockups only** — Make independently viewable designs. Simulate only what the preview needs. Leave the application and live services untouched.
- **Implementation** — Build or modify the actual interface. For an existing interface, inspect the affected implementation and, when available, the rendered view before deciding what to change.

For a targeted edit, fix the issue and its direct consequences while preserving successful surrounding decisions. If asked to improve an existing interface without a named problem, review the requested scope first and fix observed faults. Propose preference changes or reorganization unless authorized. A redesign may reconsider structure and sequence. For a new interface, start from the task and material.

Protect supplied content, qualifications, figures, brand assets, working behavior, and public interfaces unless their change is authorized. Keep unknowns visible and demo material identifiable. Follow branding established by the user or supplied brand materials. Repetition in earlier drafts alone does not establish a brand rule. A specified color can allow different proportions and placement. State material assumptions when provenance is unclear.

## Choose a direction

When a new design or substantial redesign leaves the composition open, briefly compare interpretations of the subject before reaching for category conventions. Each should satisfy the brief. What does someone notice first, and what can they discover or do next? If the answers converge, question a shared assumption the brief leaves open, including any examples or imagery you may invent. If the plan could fit unrelated subjects unchanged, or you could have arrived at it from the subject alone, reconsider how emphasis, grouping, or interaction could better serve this particular audience and material.

Compare what distinguishes the alternatives before investing in hard-to-replace assets or structure. A sketch of relationships or a sequence of states may suffice. For implementation or mockups, render only what you need when the decision depends on seeing or using it. No extra deliverable or approval is required.

Let something specific to the brief shape the presentation or interaction. Familiar symbols can establish recognition or atmosphere. Consider how their use might reveal a relationship, express a point of view, or shape what people experience. Weigh familiar and unusual choices alike for what they reveal, how they feel, and what they cost in comprehension or use. Match the degree of experimentation to the brief. When the user asks for originality, creative risk, or your own taste, give distinctiveness weight in its own right. Preserve accessibility and required behavior throughout.

Use references in their assigned roles. For inspiration, adapt the qualities the user values to the actual content and identity. When combining references, reconcile their strengths around the reader's task in one coherent hierarchy. For an approved design, match the layout, reading order, and emphasis at the specified widths and states. Extend that hierarchy with existing patterns where details are open. When adapting video, let users control the pace and keep essentials available outside the sequence.

## Select guidance by decision

Before making a decision covered below, read just the relevant section of its reference. Use the headings to locate it. Follow another row only when the work raises that question. A local spacing edit may need no design reference. These resources do not expand the brief.

| Decision | Where to look |
| --- | --- |
| How a public page introduces its subject, presents evidence, or leads to action | [Web pages](references/web-pages.md) — sequence, subject, actions, visitor path |
| How people navigate, operate controls, drag, edit, or recover | [Product UI](references/product-ui.md) — task layout, interaction, state, behavior checks |
| How to present data, compare values, or support sustained reading | [Data and reading](references/data-and-reading.md) — meaning, charts, tables, filters, reading flow |

## Compose with the material

**Hierarchy and rhythm.** Group related material and use scale, contrast, and density to distinguish priorities. Align comparable information and keep recurring actions predictable. Match the visual weight and placement of alternatives to their relationship. Equal emphasis can imply equivalence, while strong contrast can suggest opposition or preference. Let changes in role or mood guide variation. Rework misleading or distracting cues. In new designs and redesigns, remove details that add nothing to meaning, grouping, or the intended experience. Keep expressive details that lend identity, pleasure, or rhythm.

**Type and language.** Set size, weight, line length, and leading together for the actual writing system and fallback fonts. Keep informative text readable without zoom, including captions and labels. Break headings at natural phrases and align columns of figures with tabular numerals where useful. Allow content to grow. Write in the audience's vocabulary and the brand's voice. Give skimming readers useful headings and controls whose names convey the result. Keep terms consistent, claims specific, and qualifications near the decisions they affect. Cut filler before facts.

**Color and state.** Give colors clear roles and make state understandable through text or shape too. Respect domain meanings such as direction of change versus desirability. Keep unrelated accents distinct from those signals. Judge adjacent surfaces and emphasis together. Preserve effective contrast and, when retaining an established visual intensity, replace prominent accents with comparable saturation. Adapt values to their use in text, lines, and surfaces.

**Imagery and motion.** Visuals can show, explain, or invite exploration. A clearly identified simulation grounded in the supplied facts can explain a process without implying real results. Use available assets where suitable. If unavailable, provide a complete alternative. Motion can express character or clarify change. Keep essential content and controls usable without it, respect reduced motion, and give users control over ongoing movement.

Build on the project's components, tokens, tooling, and delivery environment. Weigh the benefit of dependencies, fonts, media, and effects against loading and maintenance costs. Reserve space for loading assets and keep text visible while fonts load. No particular framework, installation, or browser runner is required.

## Verify the result

For a review, examine the requested scope as far as the evidence permits. For implementation and mockups, open the result as delivered and check the work and its direct effects. For a targeted fix, reproduce the relevant width or state and compare with the original under the same conditions where useful. Use the same current material to isolate layout differences when possible.

For a new design or redesign, judge the overall composition on the first render before investing in polish or repeated measurements. Follow the main path from the opening to a representative later section or state. How much must people read, scroll, or interact to understand the main point, see important conditions, and find the next action? Does repetition aid comparison or mask a shift in priority? Does the intended character come through? If the direction falls short, reconsider the strongest alternative and revisit the responsible choice.

When originality is requested, compare with a well-executed conventional treatment of the same material and required functionality. If an existing result is available, also compare against it, including for an additional concept. Judge how the design itself changes what people notice, understand, feel, or do. Reconsider the presentation if only the artwork, pitch, polish, or number of options stands out.

Use the matching verification sections below and relevant task-specific checks in the design references. Read only the applicable parts. Reuse results that cover the same criteria and conditions for the delivered version.

- [Layout and text](references/verification.md#layout-and-text) — For layout or type, inspect wide and narrow views, each affected layout at its narrowest width, long content, clipping, reflow, and text enlargement. Check reading order, density, and associations as the layout changes.
- [Controls and focus](references/verification.md#controls-and-focus) — Exercise affected pointer and keyboard paths, target sizes, focus movement and visibility, and relevant failure states. Confirm the effective result. Screenshots alone cannot establish behavior.
- [Color and states](references/verification.md#color-and-states) — Measure affected text and non-text contrast across supported themes. Check meaningful cues in forced colors, especially selected states and custom controls.
- [Media and content](references/verification.md#media-and-content) — Check affected crops, loading, motion, copy, and destinations. Verify displayed facts, values, and conditions against the source.
- [Print and export](references/verification.md#print-and-export) — Check requested outputs, existing paths under review or affected by the change, and browser printing when the intended use includes print or PDF, as for a handout. Single-file delivery alone adds no print requirement.

For actions with external effects, use a confirmed sandbox or local mock with test data. On live or unknown systems, stop before sending data or changing real state and report the limit. Never infer live integration from a simulation.

## Recheck and finish

Batch independent measurements. Exercise shared logic once across its relevant cases, then check layout-sensitive examples where presentation differs. Combine conditions when they interact, such as an enlarged dialog that now scrolls. After a fix or regeneration, repeat checks whose results could change, including those affected by content alone. Distinguish a tool failure from a product defect and correct the test before retrying.

Correct in-scope implementation defects and recheck affected results. Flag out-of-scope issues. For mockups, confirm the requested count and visible states. If a check is blocked, finish the independent work and record the gap. Stop once the requested work and feasible checks are complete. Avoid extra features, marginal polish, and production notes in the interface.

Summarize important changes, preserved behavior, checks, and material limits. Distinguish observed faults from preferences and explain close tradeoffs. Name substitute methods and say what remains unverified and why. Never turn partial coverage into a pass. For a detailed audit, report each criterion in scope as performed with findings, inapplicable with reason, or untested with reason, separating any untested conditions.
