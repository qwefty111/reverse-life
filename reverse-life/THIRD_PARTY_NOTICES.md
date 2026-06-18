# Third-Party Notices

## SillyTavern

- Source: `https://github.com/SillyTavern/SillyTavern`
- Local research copy: `research/SillyTavern`
- Vendored source copy: `vendor/sillytavern`
- License: GNU Affero General Public License v3.0
- Upstream license copy: `vendor/sillytavern/LICENSE`
- Project license file: `LICENSE`

The following upstream files are copied verbatim under `vendor/sillytavern` for open-source provenance:

- `public/script.js`
- `public/scripts/world-info.js`
- `public/scripts/PromptManager.js`
- `public/scripts/authors-note.js`
- `public/scripts/extensions.js`
- `public/scripts/variables.js`
- `public/scripts/tokenizers.js`
- `src/endpoints/tokenizers.js`
- `src/endpoints/backends/chat-completions.js`

The following project files include design and implementation ideas adapted from SillyTavern:

- `lib/game/world-info.ts`
- `lib/game/prompt-manager.ts`
- `lib/game/prompt-injections.ts`
- `lib/llm-client.ts`
- `lib/token-budget.ts`
- `app/api/admin/prompt-slots/route.ts`
- `app/api/admin/llm-providers/route.ts`
- `app/api/game/sessions/[id]/transfer/route.ts`
- `app/game/page.tsx`
- `tests/world-info.test.ts`
- `tests/prompt-manager.test.ts`
- `tests/llm-client.test.ts`
- `ui-smoke.cjs`
- `SILLYTAVERN_INTEGRATION.md`

Because AGPL-3.0 code and derivative structure are being incorporated, public deployment and distribution of this project should use an AGPL-3.0 compatible open-source license unless the SillyTavern-derived parts are removed or separately relicensed.
