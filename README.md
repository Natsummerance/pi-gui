# pi-gui

A desktop workspace for the [Pi coding agent](https://github.com/earendil-works/pi). The desktop presentation is built around a project library, a conversation reader, a composer, and an inspector for files, diffs, and terminals. The Electron host and typed session bridge are based on [Matthew Lam’s pi-gui](https://github.com/minghinmatthewlam/pi-gui/tree/faf8edd6d7a7e3bf3c508d6f600a22d3821ac108).

- Search across projects, open or pin threads, and keep files, diffs, and terminals in a separate inspector. The panes resize and the project library folds into a drawer on narrower windows.
- Collapse adjacent tool calls into one activity row. Running and failed calls stay identifiable, and search can reveal matching output.
- Inspect elapsed time and provider-reported input, output, and cache tokens per turn. Pi owns the usage data. Historical messages without usage retain their available timing.
- Follow context compaction in the conversation. The runtime continues to own the checkpoint and history.
- Read code and tables in place. Code blocks support highlighting, copying, and optional wrapping. Markdown footnotes and workspace file references remain navigable.
- Keep worktrees, per-thread model selection, and extensions. Skills and compatible extension commands can prepare a new draft for review before it is sent.
- Use [Pi Pocket](pocket/README.md) on a phone to follow a desktop session, answer prompts, and preview workspace files.

UI references include [ZCode](https://github.com/zai-org/ZCode/tree/a4b4445141eb) and [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/tree/da0d9842537f). Their collapsible activity patterns informed the desktop presentation. The renderer uses pi-gui’s own components and Pi’s existing session events.

## Build

Use Node 22.19 or later (below 26) and pnpm 10.25.0.

```sh
pnpm install --frozen-lockfile
pnpm --filter @pi-gui/desktop build
pnpm --filter @pi-gui/desktop preview
```

On Apple Silicon, `pnpm --filter @pi-gui/desktop package:dir` creates a local app bundle under `apps/desktop/release/mac-arm64`. On a machine with Apple command line tools, this can be used as a local development build. The source repository carries no account credentials or model weights.

## License

MIT. See the [license](LICENSE) for upstream copyright and terms.
