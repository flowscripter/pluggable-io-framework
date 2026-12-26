# Development

Install dependencies:

`bun install`

Build (produces `dist/` for Node.js and TypeScript consumers; Bun uses raw
source directly):

`bun run build`

Test:

`bun test`

Format:

`bun fmt`

Format check:

`bun fmt --check`

Lint (warnings fail the check):

`bun lint --max-warnings=0 index.ts src/ tests/`

Formatting and linting use Bun's built-in `bun fmt` and `bun lint` with their default style and rules. Lint warnings fail the check, as they do in CI.

Generate HTML API documentation:

`bunx typedoc index.ts`
