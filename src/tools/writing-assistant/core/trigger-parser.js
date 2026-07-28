// Pure, dependency-free, DOM-free string parsing for snippet trigger commands
// (e.g. typing "/intro" + a delimiter). No textarea/DOM references on purpose —
// this is the same logic a future system-wide keystroke listener will reuse,
// so it must work on plain strings/indices alone.
(function (root) {
  function parseTriggerAtCursor(value, cursorIndex, options = {}) {
    const prefix = options.prefix || '/';
    const delimiters = options.delimiters || [' ', '\n', '\t'];

    let start = cursorIndex;
    while (start > 0 && !delimiters.includes(value[start - 1])) {
      start -= 1;
    }

    const token = value.slice(start, cursorIndex);
    if (!token.startsWith(prefix) || token.length <= prefix.length) {
      return { matched: false, trigger: null, startIndex: -1, endIndex: -1 };
    }

    return { matched: true, trigger: token, startIndex: start, endIndex: cursorIndex };
  }

  function expandTriggerInText(value, cursorIndex, match, snippetsByTrigger) {
    if (!match || !match.matched) {
      return { text: value, cursorIndex, expanded: false, snippetUsed: null };
    }

    const snippet = snippetsByTrigger.get(match.trigger.toLowerCase());
    if (!snippet) {
      return { text: value, cursorIndex, expanded: false, snippetUsed: null };
    }

    const text = value.slice(0, match.startIndex) + snippet.content + value.slice(match.endIndex);
    const newCursorIndex = match.startIndex + snippet.content.length;
    return { text, cursorIndex: newCursorIndex, expanded: true, snippetUsed: snippet };
  }

  const api = { parseTriggerAtCursor, expandTriggerInText };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.TriggerParser = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
