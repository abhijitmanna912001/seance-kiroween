---
inclusion: fileMatch
fileMatchPattern: "**/*.tsx"
---

# Motion rules

- Motion is a feature here, but limited to three signature moments: the
  planchette gliding to each revealed letter, the veil thinning as veil
  thickness drops, and apparition-style materializing of Suspense fallbacks
  and the live reply row.
- Use the motion package for the planchette and orchestrated reveals, and CSS
  keyframes for ambient effects such as candle glow.
- All motion respects prefers-reduced-motion. With reduced motion on, replace
  movement with instant or simple opacity changes.
- Animate only transform and opacity. No layout-shifting animation.
- Keep the board's character reveal timing in one configurable constant.