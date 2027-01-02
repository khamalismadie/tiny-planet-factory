# CI performance gate: frame pacing vs game update cost

The deterministic Playwright load test runs in headless Chromium. Its frame interval (`p95ms`) is affected by browser scheduling, compositor/vsync, virtualized GPU and CI host load; it is useful diagnostic data but is not a reliable isolated measure of game code execution time.

The QA report therefore records two distinct metrics:

- `p95ms`: 95th percentile of ticker frame intervals. Keep this in the report for diagnosis and real-device comparisons.
- `gameUpdateP95ms`: 95th percentile of the synchronous game ticker callback work measured around camera update, walk update, scene update and simulation ticks. It excludes Pixi's subsequent renderer draw and GPU execution.

## CI acceptance

The headless `qa:load` gate enforces `gameUpdateP95ms <= 33 ms`, along with the existing 94-object, quality-tier, downgrade, draw-call and context-loss assertions. This validates the measured game-update workload without treating headless frame pacing as game CPU time.

## Real-device acceptance

This CI gate does **not** replace issue #7's real-device frame-pacing requirement. Real-device reports must continue to record `p95ms`, `p50ms`, FPS, build identity, scene object count, quality tier, draw calls and context-loss state. Do not close the real-device performance issue based on the headless game-update metric alone.

No performance threshold is lowered: the 33 ms bound is applied to the game-update work measured by CI, while the existing 33 ms real-device frame-interval criterion remains unchanged.
