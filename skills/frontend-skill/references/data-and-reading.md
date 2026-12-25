# Data displays and reading flows

Select the section for the reader's question and the representation in use.

## Preserve substance

Identify what each value means before changing its presentation. Preserve real values, units, dates, populations, conditions, uncertainty, and source links. Keep distinctions between observations, estimates, projections, and interpretations. Do not turn a qualified finding into an unconditional headline.

Keep unknown, unavailable, not applicable, and zero distinguishable. Use an explicit missing-value label where ambiguity matters. When a record lacks several values for the same reason, say so once in that record and name the missing fields, rather than repeating the label in each field. Never fill gaps with plausible figures. Label intentional demo data clearly at the point of use and keep it distinguishable from real records.

Do not silently remove an existing claim because its support is missing. Mark its status as unresolved; ask when that uncertainty materially affects the requested result. Retain access to its existing source while resolving the issue.

Format numbers consistently within each semantic field. Choose precision, separators, signs, and abbreviations according to the measure and its meaningful accuracy. Do not force currencies, counts, rates, and durations into a shared decimal format. Preserve exact values where the task requires them, even when an overview uses rounded labels.

## Scales and chart marks

Choose the measure before the chart. If the reader asks about total volume, lead with totals. If they ask about pace, compare rates on the same basis, such as completions per operating day, and show the original counts and denominators with their units. If a denominator is unknown or zero, show what is known without inferring a rate from the total.

A shared unit alone does not justify a common scale, ranking, or total. Group values by what they measure and what the reader needs to compare. Two teams' resolved tickets can count toward one total for the period if each ticket is counted once; the number of replies they sent is a separate measure.

Then choose a representation for the reader's question: tables for exact lookup, aligned bars or dots for magnitude, and lines for change across an ordered interval. Use equal-size small multiples when separate panels clarify repeated comparisons; share scales for comparable magnitudes, and disclose necessary scale differences. Use sparklines for compact trend scanning only when the measure, time span, and units remain available nearby.

Choose axis limits for the reader's comparison and actual data range, retaining meaningful baselines and any fixed scale needed across views or periods. Position marks, ticks, and reference lines from the same scale; keep that scale, its tick labels, and the data associations legible when plots narrow or panels stack. Label fewer ticks rather than let tick labels collide. Provide meaningful axis labels, units, and series identification, and explain truncated or unusual scales. Prefer direct labels when they remain readable; otherwise provide a clear legend. Supplement color with text, position, shape, or line style so identification survives color loss.

For aligned bars on a shared scale, check the rendered baseline and available plotting length across rows, especially when labels differ in width or wrap. Equal values should produce equal lengths; on a linear scale starting at zero, lengths should be proportional to the values. Identical percentages of different row widths do not give a shared scale.

For dense or repeated observations, inspect mark and label bounds at the intended plot widths. If overlap hides the number or identity of observations, separate marks along a direction that carries no data, expose coincident counts, or choose a representation that still answers the reader's question. Preserve positions on meaningful axes and do not silently omit outliers to create space. Do not treat a lookup table as a remedy for a distribution that hides its density. When the marks are also pointer targets, apply the target-size check at every intended plot width; separating marks along the direction that carries no data can provide that spacing as well.

## Tables and narrow layouts

Use a shared width and cell-spacing policy for tables in one reading flow. Allow wider or narrower tables when their content or comparison benefits, rather than stretching to fill the screen. Size columns for their fields instead of forcing unrelated tables to use the same column widths. At the intended wide widths, inspect actual wrapping and row heights; reduce excess cell space before shrinking informative text.

On a narrow screen, keep each record's identity in view with the values its reader compares. A compact table may suit a comparison across records, but column count alone does not establish fit. Unless the actual labels, values, and qualifications have been shown to fit at the intended width, make the recommendation conditional: if long plan names or fee conditions push comparable prices apart, group prices by fee type and label each with its plan.

For lookup within a record, if local horizontal scrolling would separate its identity from the needed values, consider moving those values beside the identity, folding secondary columns into the record, or presenting each record as a labeled group. In either layout, keep the header and row associations exposed to assistive technology and the exact values of the wide layout. Changing the CSS display of table elements can drop those associations in some browsers; set the table roles explicitly or confirm them in the accessibility tree at the narrow width. Give each value a visible label unless the value names itself: its own wording, unit, or format says what it is, and nothing else in the record could be taken for it. A lone figure, one of several values in the same format, a value that can be missing, and a condition that qualifies other values all need their label. Judge this from a single record read cold, without the table's header in mind.

Restacking trades horizontal scrolling for length. Every cell given its own line makes each record taller, so a reader scanning for one record among many sees fewer at a time. After restacking, measure a record's height or count the records visible on one screen, and compare it with the layout being replaced. If far fewer fit, let short values, such as figures with units or a status, sit side by side, each keeping the label it needs, and reserve full lines for content that needs the width. Do not win the space back by removing values, and decide whether a label stays by the test above, not by the room it takes. When CSS lays out a restacked cell as a grid or flex row of label and value, wrap the cell's content in one element; otherwise each run of text and each link becomes a separate item, and part of the value can move into the label's column.

## Scope and filters

When a heading or summary characterizes a set, such as its spread, breadth, or exceptions, let readers inspect the whole set or its distribution, not only selected examples. Mark members that are not directly comparable, such as leveraged instruments or values measured on another basis, and state which members are excluded or missing.

Where filters affect only part of a view, name the scope where readers see the figures: for example, “All locations” above a fixed summary and “Matching locations” above a filtered table. Keep a report-wide summary tied to the full set even when no rows match. A summary of matching records, by contrast, should follow the applied filters.

## Chart interpretation and access

When adapting a reference's comparison or annotation layout, connect it to an actual question in the report. For example, two comparable observations can share a row with their dates, units, difference, and source access, keeping qualifications beside the affected values. Do not invent intervening observations to reproduce a reference's curve.

When reviewing or changing a chart, ask its reader's question without looking at the graphic. For a trend, expose a text summary with the series, period, direction, and any exception that changes the conclusion. For exact lookup, provide accessible values with their row and column labels and units (for example, a semantic data table). Reuse an equivalent already on the page and preserve its semantic structure. Make clear which chart it describes and how to reach it through names, grouping, reading order, or supported relationships. Check that the complete answer is reachable without hover or sight and agrees with the source; a chart title or trend summary alone does not provide exact values.

If an overview mark or summary item links to a record on the page, or the task calls for that link, make the destination reachable by pointer and keyboard even when a filter hides it. A labeled link or the detail table can serve as the keyboard path if it lets readers reach the same record from the current filter state.

When hover reveals a mark's details, show them promptly beside the mark and within the visible area; touch readers need another way to identify the mark. For a custom tooltip, move the pointer from the mark onto the tooltip: it must stay readable there. While hover or focus remains, it must not time out while the information is valid. If it covers or replaces other content, check that it can be dismissed without moving the pointer or keyboard focus, for example with Escape. [WCAG AA content on hover or focus](https://www.w3.org/WAI/WCAG22/Understanding/content-on-hover-or-focus.html)

## Support continuous reading

Give headings, summaries, body text, annotations, and references distinct roles. Keep the main argument readable in sequence. Keep conditions that change a conclusion beside that conclusion, including relevant uncertainty. Place source access near the claim or figure it supports.

When adding or enlarging a summary or visualization, assess coverage separately from visual density. Within the brief and available material, keep the reader's important questions answerable with the evidence or explanation they need. Reuse an existing clear comparison when a new overview only repeats it, and reduce repeated framing before compressing useful detail. Keep needed navigation reachable. Distinguish a gap in the available material from a layout problem; do not fill it with unsupported content.

Use progressive disclosure for secondary calculations, examples, or background when it reduces interruption. Keep disclosure summaries meaningful and source access discoverable. Do not hide essential qualifications or replace a document's reading flow with an invented control panel.

## Check the affected output

Check only what is under review or affected by the change: value and label accuracy, missing-data states, scale interpretation, source access, responsive associations, links from overview marks to their records, and disclosure controls. Limit claims about application behavior to what was verified.
