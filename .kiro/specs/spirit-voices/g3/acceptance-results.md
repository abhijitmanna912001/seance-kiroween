# Group 3 acceptance: gap rows and screen edges

Method: Playwright screenshots on the running dev server, one Morwenna session driven through the API to veil 100, 10 and 0, at 1440x900 and 1280x800. A throwaway script (deleted afterwards) converts each pixel to OKLab L and reports the max minus min of L along each strip. Shots are in this folder (`before-*` and `after-*`).

**Strips.** Top row y=12 and bottom row y=H-10 across the width, left column x=8 and right column x=W-8 from y=100 to y=H-100, and the four corners at 8 px. The bottom row is only sampled over the left column (x up to the board's right edge) and the right margin, because the Spirit Log runs below the fold at scroll 0 and is content, not an edge. The gap row is the 20 px gap between the board and the veil meter, from the board's left edge minus 40 px to its right edge.

**Page background.** `oklch(0.09 0.008 300)`, which the browser renders as 8-bit RGB 3,2,4 (read back through a canvas). One 8-bit step at this darkness is about 0.013 L, so the 0.02 limit is about 1.5 steps. "Lighter than the page" is compared against the rendered pixel.

## Result (after)

| Shot | Gap row spread | Top | Bottom | Left | Right | Edge and corner spread | Max above page | Samples lighter than page |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1440x900 veil 100 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0 |
| 1440x900 veil 10 | 0.0045 | 0.0000 | 0.0000 | 0.0033 | 0.0033 | 0.0033 | -0.0012 | 0 |
| 1440x900 veil 0 | 0.0033 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | -0.0012 | 0 |
| 1280x800 veil 100 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0 |
| 1280x800 veil 10 | 0.0045 | 0.0033 | 0.0033 | 0.0033 | 0.0033 | 0.0033 | -0.0012 | 0 |
| 1280x800 veil 0 | 0.0033 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | 0.0000 | -0.0012 | 0 |

Limits: gap row spread at most 0.02 (Requirement 12.4). Edge and corner spread at most 0.02, and no sample lighter than the page (task 19.1, veil 10 and veil 0). All pass. Negative "max above page" means the lightest edge sample is darker than the page, which is what the vignette does.

## Before

| Shot | Gap row spread | Edge and corner spread | Max above page |
| --- | --- | --- | --- |
| 1440x900 veil 100 | 0.0127 | 0.1246 | 0.1246 |
| 1440x900 veil 10 | 0.0374 | 0.1298 | 0.1298 |
| 1440x900 veil 0 | 0.0217 | 0.1287 | 0.1287 |
| 1280x800 veil 100 | 0.0180 | 0.1263 | 0.1263 |
| 1280x800 veil 10 | 0.0412 | 0.1263 | 0.1263 |
| 1280x800 veil 0 | 0.0341 | 0.1304 | 0.1304 |

The "before" page background was `oklch(0.14 0.02 300)`. At veil 10 the vignette box measured 58 to 1382 by 36 to 864 (`scale(0.46)` of an `inset: -50%` layer), and at veil 0 it measured 144 to 1296 by 90 to 810. Both are smaller than the screen, which is the hard-edged band.

## Log panel (task 19.2)

At 1440 wide the panel still has its 1px border (`lab(100 0 0 / 0.06)`), `position: sticky`, `overflow-y: auto` (scrollable at veil 10), no `backdrop-filter`, and a fill of the page colour at 60%. L just inside its padding is 0.1048 against 0.0893 just outside it (difference 0.016, was 0.056 before).

## Vignette box (the fix)

At veil 0 the vignette layer is `0,0 to 1440,900` with `transform: none` and a gradient of `radial-gradient(40% 40%, transparent 35%, shade 100%)`. Its opacity is 0.22, the unchanged cap.
