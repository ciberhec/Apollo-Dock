const axios = require('axios');

// Swap this for a self-hosted LanguageTool instance later — the public API is
// rate-limited (~20 req/min, ~20k chars/request) and not meant for
// production/team-wide use. Nothing outside this file needs to know the URL.
const BASE_URL = process.env.LANGUAGETOOL_BASE_URL || 'https://api.languagetool.org/v2';

async function check({ text, language = 'auto' }) {
  if (!text || !text.trim()) {
    return { matches: [] };
  }

  const params = new URLSearchParams({ text, language });
  const res = await axios.post(`${BASE_URL}/check`, params, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 10000
  });

  const matches = (res.data?.matches || []).map((m) => ({
    offset: m.offset,
    length: m.length,
    message: m.message,
    shortMessage: m.shortMessage || m.message,
    ruleId: m.rule?.id || null,
    replacements: (m.replacements || []).map((r) => r.value).slice(0, 5)
  }));

  return { matches };
}

module.exports = { check, BASE_URL };
