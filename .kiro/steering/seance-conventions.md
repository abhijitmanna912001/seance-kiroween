# Séance conventions

## Streaming and Suspense
- Cache Components is enabled (`cacheComponents` in `next.config.ts`). Static content such as the spirit catalog uses `"use cache"`. Anything that reads cookies, the session store, time or randomness must sit inside a Suspense boundary.
