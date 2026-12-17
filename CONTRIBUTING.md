# Contributing

Bug reports and new scenes are welcome. Open an issue first for anything larger than a fix.

## Scope

- In: fixes, new scenes from [ascii-magic-art](https://github.com/kailashsr38/ascii-magic-art), faster renderers, better light and dark handling.
- Out: network calls of any kind, changes that patch Claude Code itself, and new programs the mod runs beyond the read-only appearance check described in the README's "What it runs and sends".

## Before a pull request

Run these from the repository root, and include their result in the pull request:

```
claude plugin validate .
claude plugin test .
tsc -p .
```

- Keep the files under `hooks/vendor/ascii-magic/` byte for byte as in the upstream repository; types go in the `.d.ts` next to them.
- A new scene follows the README's "Adding a splash" steps, tests included.
- A change to a renderer keeps the drawn frames identical unless it means to change them: run `tools/golden.ts record` before and `check` after (README, "Measuring").
- No comments that restate the code; match the style of the file you change.

## Releases

The maintainer bumps `version` in `.claude-plugin/plugin.json`, regenerates `docs/preview.gif` when the scenes change (it stays under 3 MB), and publishes the GitHub release. Leave the version as it is in a pull request.
