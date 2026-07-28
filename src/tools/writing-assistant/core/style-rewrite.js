/**
 * Apollo Dock — Writing Assistant
 * AI Style Rewrite Scaffold (Anthropic Claude)
 *
 * STATUS: not yet implemented — pending internal approval to use the Claude
 * API. This file is a placeholder so the IPC path (renderer → main →
 * rewriteStyle) is wired end-to-end and the renderer can already show a
 * disabled/"not yet available" state for the 4 style buttons.
 *
 * Expected input:
 *   { text: 'raw text from the textbox', style: one of STYLES keys, language: 'auto' }
 *
 * Expected output:
 *   { rewritten: 'rewritten text', model: 'claude-...', usage: { input_tokens, output_tokens } }
 *
 * Implementation plan when API key is available:
 *   1. Read ANTHROPIC_API_KEY from process.env (loaded via a .env file at app
 *      launch; never bundle the key in source, never expose it to the renderer).
 *   2. Use @anthropic-ai/sdk, model: 'claude-sonnet-4-6' (or current default).
 *   3. One system prompt per style in STYLES, cached via cache_control since
 *      the instructions are identical across every request for that style.
 *   4. Pass the raw text as the user message.
 *
 * Until that is built, calling rewriteStyle() throws so the renderer shows
 * "not yet available" instead of Accept/Reject controls.
 */

const STYLES = {
  professional: 'Profesional',
  friendly: 'Amigable',
  concise: 'Conciso',
  expand: 'Extender'
};

async function rewriteStyle(text, style) {
  throw new Error('Style rewriting is not yet available — pending internal approval.');

  // --- Sketch of the eventual call ---
  // const Anthropic = require('@anthropic-ai/sdk');
  // const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  // const response = await client.messages.create({
  //   model: 'claude-sonnet-4-6',
  //   max_tokens: 1024,
  //   system: [{ type: 'text', text: SYSTEM_PROMPTS[style], cache_control: { type: 'ephemeral' } }],
  //   messages: [{ role: 'user', content: text }]
  // });
  // return { rewritten: response.content[0].text, model: response.model, usage: response.usage };
}

module.exports = { STYLES, rewriteStyle };
