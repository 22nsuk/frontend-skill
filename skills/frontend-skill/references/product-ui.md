# Product interface changes

Use this reference for decisions about task layout, input, navigation, retained state, submission, cancellation, or recovery. Select it by the work people do, regardless of the page's label.

## Preserve the working path

- Follow the affected task from its entry point to completion or exit. Preserve permission boundaries, validation rules, navigation context, and established behavior outside the requested scope.
- Keep unsaved input through recoverable errors and incidental interface changes. Follow existing save, autosave, and discard behavior; make intentional loss apparent before it happens. Avoid adding confirmations that the workflow does not need.
- Reuse the application's components, routing conventions, form patterns, and available stack. Extend the component responsible for the behavior instead of creating a competing implementation or introducing a package for a local adjustment.

## Organize information around the task

- For a new screen, identify what the user works on and what they need to do next. If they handle one item at a time, group the selected item, the context needed to act, and the action itself; keep the next item easy to reach. Lead with an overview instead when the task is to compare items or decide which one needs attention.
- Set density according to the work: comparison needs nearby values, repeated editing needs predictable controls, and occasional decisions need clear context. Preserve useful information rather than hiding it merely to simplify the composition.
- On a narrow screen, if users refine a filter by checking which items match, keep the controls inline with the results or show the relevant matches inside the panel. They should not have to close and reopen it after each edit. A separate dialog can suit choices users make together without consulting the results. Preserve whether edits take effect immediately or only on Apply.
- Distinguish the current action from alternatives. Place consequences and relevant constraints where the decision occurs. Keep secondary detail available when it helps users choose or recover.

## Make interaction understandable

- Use native buttons, links, inputs, and form semantics where they fit. Give controls meaningful accessible names and associate instructions and errors with the relevant fields.
- Make controls recognizable as controls before anyone hovers over them, and keep static text and images from looking clickable. Give hover, focus, pressed, selected, and disabled states cues that remain distinguishable in place.
- Support the affected flow with the keyboard. Keep focus visible, preserve a logical traversal order, and move or restore focus deliberately when a dialog closes or its originating control disappears. Check how focus enters and leaves temporary content when it opens, becomes scrollable, or closes, including any browser-added tab stop for a scroll container. If focused content is hidden or removed, keep or move focus to a meaningful, visible element.
- For a drag interaction, offer the same result using clicks or taps with a single pointer, without dragging. On a sortable board, for example, a Move menu can choose both the destination column and the card's position. Keyboard shortcuts alone do not provide this pointer path. Drawing a freehand stroke records its path; moving an existing stroke is a drag interaction. A non-drag alternative is not required when dragging is essential or when the browser supplies the behavior unchanged, as with native scrolling. [WCAG AA dragging movements](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements)
- Explain unavailable actions when the reason matters. Preserve the difference between read-only information, disabled controls, and actions the user lacks permission to perform; visual treatment does not enforce authorization.

## Represent state truthfully

- Cover the states the affected path can actually reach: loading, empty, stale, error, success, and cancellation. Separate an empty result from a failed request and distinguish retained data from refreshed data when freshness matters.
- Show success only after the operation's real completion condition. Prevent repeated submission while a request is pending. Preserve useful input and offer the available recovery action. If a lost response leaves the outcome unknown, say so and point to an existing way to check the result, such as booking history. A missing entry alone does not rule out a pending booking. Offer to resubmit only after a confirmed failure with no effect or when the service guarantees that replaying the same request cannot duplicate its effect.
- When progress, success, or error text changes without moving focus, expose the change to assistive technology. Check the updated text and its live-region semantics or equivalent notification. Distinguish inspection of these properties from a test with a screen reader.
- After a notification disappears, keep relevant status information accessible and provide another way to achieve the same result as any recovery action it offered. For example, restoring an item from Trash should return it to its original position if Undo would. If recovery expires, show the deadline and verify that the chosen way to turn off, adjust, or extend the limit meets [WCAG 2.2.1](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable), or that an exception under that criterion applies.
- Keep displayed and effective values aligned, including defaults, filters, units, selected items, and disabled choices. Update dependent views and status when changes take effect, including when the browser or application restores input or selections. Keep independent examples and comparison baselines distinct from the current selection. Preserve existing reset and retention behavior without requiring new persistence.
- A visible cancellation control must have a defined effect; do not imply that it reverses completed work.

## Check the behavior in scope

When a choice affects several views, follow it into the next view and back where applicable. Check which values change, which stay fixed, and whether the next action uses the item and values the view suggests.

For search, check the matching records and count, no results, and recovery after clearing the query. If several fields are searched independently, try a query made from the end of one field and the start of the next. It must not match just because their text ran together. Preserve intentional cross-field search.

When a key action relies on browser capabilities such as copying, downloading, or sharing, check what happens when the capability is unavailable or denied. Offer a usable alternative where available within the same permissions, such as selectable text for manual copying. If no permitted alternative exists, explain the restriction without bypassing it. Tell the user what remains to do; selecting text is not a successful copy.

For a submission review, inspect the contract and existing evidence without sending data; identify any outcome they do not establish. After a submission change, try its established keyboard and pointer paths with valid test input in a confirmed sandbox or local mock. Check that client-side validation still blocks the inputs it previously rejected and that server-side errors reach the user. Where a retry is safe, retry with the retained input. Confirm that one retry activation sends one submission, the operation takes effect only once overall, and the displayed state reflects the result. Compare the test request's method, destination, encoding, and field values with the existing contract. For a navigation layout check, use the available menu or scrolling interaction to reach the destination at the relevant width.

For an illustrative product preview, make simulated behavior and sample data clear. Inspect its presentation and any implemented interactions, but do not treat a convincing mockup as evidence of persistence, permissions, or service integration.
