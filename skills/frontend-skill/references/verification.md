# Verification

Use only the sections that apply to the work. Select evidence that can reveal the failure in question. A requested audit determines its own coverage. For ordinary work, one reliable measurement can answer several questions. Inspect representative renders and exceptions rather than collecting identical screenshots for every combination.

## Layout and text

**Widths.** Inspect useful wide and narrow views and the narrowest width of each affected responsive layout. Include exact sizes requested. Confirm the actual CSS viewport or query container and the active layout at boundaries. Rounding can put a test on the wrong side. If a condition is unreachable, separate what you observed from what remains untested.

**Fit.** Test long labels, translations, URLs, identifiers, mixed scripts, and numbers with units where relevant. Inspect Korean phrase wrapping and punctuation in context. Measure rendered bounds for small collisions a scaled screenshot could hide. Compare density and scanning as well as overflow. Check the alignment of related rows shown side by side. At narrow width, measure the smallest informative text against the project's minimum, including nested codes and links where relative sizes compound. If none is specified, state the minimum you use.

**[Resize text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html).** Use browser zoom or text-size controls. Verify that affected text can reach twice its original displayed size without losing content or functionality, including at intermediate steps. Exclude synchronized media captions and images of text. Responsive type can shrink as the viewport narrows. If 200% zoom falls short, check further zoom or text resizing. Changing the root font alone misses text set in px. Without either browser control, inspect layout at the corresponding narrower width (640 CSS px for 200% zoom from 1280). Report that result separately and the actual resize check as unperformed with the reason.

**[Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).** Separately check 320 CSS px width for vertical reading or 256 CSS px height for horizontal reading. Preserve information and function without scrolling in both directions except where two dimensions are necessary. Prefer local scrolling for those parts. Page-level scrolling is acceptable if other content still reflows. In wide tables, wrap cell prose so each line is readable without horizontal scrolling and keep record identity together with compared values. Check fixed or sticky regions when content wraps, including anchored destinations and popups.

If resizing changes control wrapping, fixed regions, or popup scrolling, repeat the affected pointer and keyboard paths there. For generated pages, fix faults in the source or generator. After regeneration, even changed wording can affect overflow at layout boundaries, minimum text size, links, or color pairs. Remeasure the affected output.

## Controls and focus

**Interaction.** Check reachable states, including errors and recovery, against the task. After styling content that scripts hide, filter, or reorder, check those states in each affected layout. Author styles can override the `hidden` attribute. Verify the result of an action, not just its status message.

**[Focus visibility](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html).** Check a visible indicator and logical movement. Where fixed regions or overlays could obscure focus, traverse in both directions where applicable at relevant widths and scroll positions. Author content must not entirely hide the focused component. Aim to show the whole control and indicator. Assess movable content in its initial position. User-opened content may cover the control if users can reveal it without advancing focus.

**[Target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).** Check in-scope pointer targets at relevant widths. Provide a 24 by 24 CSS px area or enough spacing that a 24 px diameter circle centered on the target's bounding box overlaps neither another target nor another undersized target's circle. Exceptions include an equivalent conforming control on the same page, a target in a sentence or constrained by surrounding text's line height, unmodified browser sizing, and essential or legally required presentation. Visual preference alone is insufficient.

For enlarged invisible hit areas, test activation at visible centers, including hover or active scaling. For overlap, test the shared region and count it only for the action it activates. Count it for both only if they perform the same action or open the same page. Apply spacing tests to any remaining undersized targets using actual neighboring hit areas.

## Color and states

Measure affected pairs under review and after changes to either color or the applicable size or weight threshold, including across breakpoints. Check resolved values in each supported theme. Reuse results for identical pairs with the same threshold and background. Keep shared tokens that work and override only affected roles.

**[Text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum).** Account for transparency, images, and gradients behind text. Compare unrounded ratios. Normal text needs 4.5:1 and large text 3:1. Large starts at 18 pt or 14 pt bold, with equivalent sizes for CJK fonts. Logotype text and inactive controls are exempt. Muted active controls still need sufficient contrast.

**[Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html).** Essential cues for identifying controls, states, or graphic meaning need 3:1 against adjacent colors. Examples include a field's only visible boundary, a custom focus indicator, and marks needed to read a chart. Exempt inactive controls, unmodified browser controls, and graphics whose specific presentation is essential.

**Forced colors.** Check that focus, boundaries, selection, errors, and meaningful graphic marks remain visible. Change a selection and move focus away to distinguish the two cues. Browsers can override backgrounds and suppress gradients and shadows. For elements handling forced colors themselves, check light and dark palettes. Browser tools or Chromium's `Emulation.setEmulatedMedia` can emulate `forced-colors: active` with light or dark `prefers-color-scheme`. If unavailable, identify cues relying solely on backgrounds, gradients, or shadows and report the check as unperformed.

## Media and content

**Media.** Inspect meaningful proportions, essential details, and full undistorted logos at affected widths and states, including under sticky regions. For text over imagery, check wrapping and contrast as the view narrows and text grows. Reframe or move text if it hides detail or loses contrast. When surrounding colors may compete with an image, temporarily replace only the image with flat gray at the same size to isolate their effect. Judge the original in color and retain expressive surfaces that support the subject.

Check layout during loading of added fonts or media and the fallback if a required resource or effect is unavailable. For motion, inspect start, intermediate, and resting states and reduced-motion behavior.

**Content.** Proofread visible and reachable copy, including collapsed sections, dialogs, tooltips, and applicable print text. Check generated strings for doubled punctuation or empty fields. Search the delivered content for placeholders and unresolved notes, excluding encoded assets and keeping clearly labeled examples. Reconcile recurring names, figures, prices, dates, and destinations with their sources.

## Print and export

For outputs in scope, inspect the actual artifact for clipping, page breaks, legends, and qualifications. For documents meant to be printed or saved as PDF, use browser print even without custom print styles. Browsers often omit backgrounds, which can hide light text. Keep necessary headings and scales across page breaks. On a filtered handout, ensure readers can tell what the values count from the handout alone. Preserve the established delivery method.
