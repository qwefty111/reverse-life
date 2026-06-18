# Vendored SillyTavern Sources

This directory contains verbatim source files copied from SillyTavern for AGPL-compatible integration work in 《回程》.

- Upstream: https://github.com/SillyTavern/SillyTavern
- Upstream snapshot used locally: `research/SillyTavern`
- License: GNU Affero General Public License v3.0
- License text: `vendor/sillytavern/LICENSE`

The application does not import these browser/server files directly. They are kept here so the open-source release preserves provenance for the adapted modules in `lib/game/world-info.ts`, `lib/game/prompt-manager.ts`, `lib/game/prompt-injections.ts`, `lib/llm-client.ts`, and `lib/token-budget.ts`.

Copied files:

- `public/script.js`
- `public/scripts/world-info.js`
- `public/scripts/PromptManager.js`
- `public/scripts/authors-note.js`
- `public/scripts/extensions.js`
- `public/scripts/variables.js`
- `public/scripts/tokenizers.js`
- `src/endpoints/tokenizers.js`
- `src/endpoints/backends/chat-completions.js`
