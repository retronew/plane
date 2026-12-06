# Agent Notes

- Reuse `@makeplane/propel/*` and `@plane/blocks/*` UI components instead of raw HTML `<select>` or duplicate widgets.
- Use semantic Tailwind tokens (`bg-surface-*`, `bg-layer-*`, `border-subtle`, `text-primary`/`text-tertiary`); `bg-canvas` is root-only.
- Inside dev/test Docker containers pass `uv sync --inexact`; for API Docker tests always pass `-p plane-test`.
