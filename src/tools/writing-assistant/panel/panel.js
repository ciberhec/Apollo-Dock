(function () {
  const api = window.writingAssistant;
  const DELIMITERS = [' ', '\n', '\t'];
  const GRAMMAR_DEBOUNCE_MS = 700;

  const els = {
    panel: document.getElementById('waPanel'),
    closeBtn: document.getElementById('waCloseBtn'),
    snippetList: document.getElementById('waSnippetList'),
    addSnippetBtn: document.getElementById('waAddSnippetBtn'),
    snippetForm: document.getElementById('waSnippetForm'),
    snippetTrigger: document.getElementById('waSnippetTrigger'),
    snippetLabel: document.getElementById('waSnippetLabel'),
    snippetContent: document.getElementById('waSnippetContent'),
    snippetError: document.getElementById('waSnippetError'),
    snippetCancelBtn: document.getElementById('waSnippetCancelBtn'),
    styleRow: document.getElementById('waStyleRow'),
    checkStatus: document.getElementById('waCheckStatus'),
    textbox: document.getElementById('waTextbox'),
    matches: document.getElementById('waMatches'),
    suggestion: document.getElementById('waSuggestion'),
    suggestionLabel: document.getElementById('waSuggestionLabel'),
    suggestionText: document.getElementById('waSuggestionText'),
    suggestionActions: document.getElementById('waSuggestionActions'),
    suggestionAccept: document.getElementById('waSuggestionAccept'),
    suggestionReject: document.getElementById('waSuggestionReject')
  };

  let snippets = [];
  let triggerPrefix = '/';
  let editingSnippetId = null;
  let grammarDebounce = null;
  let checkRequestId = 0;

  function clearChildren(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  // ---------------------------------------------------------------------
  // Snippets
  // ---------------------------------------------------------------------

  async function loadStore() {
    const store = await api.getStore();
    snippets = store.snippets || [];
    triggerPrefix = store.triggerPrefix || '/';
    renderSnippetList();
  }

  function renderSnippetList() {
    clearChildren(els.snippetList);

    if (!snippets.length) {
      const empty = document.createElement('div');
      empty.className = 'wa-snippet-empty';
      empty.textContent = 'No snippets yet — add one below.';
      els.snippetList.appendChild(empty);
      return;
    }

    snippets.forEach((snippet) => {
      const row = document.createElement('div');
      row.className = 'wa-snippet-row';

      const trigger = document.createElement('span');
      trigger.className = 'wa-snippet-trigger';
      trigger.textContent = snippet.trigger;

      const label = document.createElement('span');
      label.className = 'wa-snippet-label';
      label.textContent = snippet.label;

      const actions = document.createElement('span');
      actions.className = 'wa-snippet-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.title = 'Edit';
      editBtn.textContent = '✎';
      editBtn.addEventListener('click', () => showSnippetForm(snippet));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.title = 'Delete';
      deleteBtn.textContent = '🗑';
      deleteBtn.addEventListener('click', () => handleDeleteSnippet(snippet.id));

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      row.appendChild(trigger);
      row.appendChild(label);
      row.appendChild(actions);
      els.snippetList.appendChild(row);
    });
  }

  function showSnippetForm(snippet) {
    editingSnippetId = snippet ? snippet.id : null;
    els.snippetTrigger.value = snippet ? snippet.trigger : triggerPrefix;
    els.snippetLabel.value = snippet ? snippet.label : '';
    els.snippetContent.value = snippet ? snippet.content : '';
    els.snippetError.hidden = true;
    els.snippetForm.hidden = false;
    els.snippetTrigger.focus();
  }

  function hideSnippetForm() {
    editingSnippetId = null;
    els.snippetForm.hidden = true;
    els.snippetForm.reset();
    els.snippetError.hidden = true;
  }

  async function handleSnippetSubmit(e) {
    e.preventDefault();
    try {
      const result = await api.saveSnippet({
        id: editingSnippetId,
        trigger: els.snippetTrigger.value,
        label: els.snippetLabel.value,
        content: els.snippetContent.value
      });
      if (!result.ok) {
        els.snippetError.textContent = result.error;
        els.snippetError.hidden = false;
        return;
      }
      snippets = result.store.snippets;
      hideSnippetForm();
      renderSnippetList();
    } catch (err) {
      els.snippetError.textContent = err.message || String(err);
      els.snippetError.hidden = false;
    }
  }

  async function handleDeleteSnippet(id) {
    const result = await api.deleteSnippet(id);
    snippets = result.store.snippets;
    renderSnippetList();
  }

  // ---------------------------------------------------------------------
  // Trigger expansion (local to this textbox — see core/trigger-parser.js)
  // ---------------------------------------------------------------------

  function maybeExpandTrigger() {
    const value = els.textbox.value;
    const cursorIndex = els.textbox.selectionStart;
    if (cursorIndex === 0 || !DELIMITERS.includes(value[cursorIndex - 1])) return;

    const match = window.TriggerParser.parseTriggerAtCursor(value, cursorIndex - 1, {
      prefix: triggerPrefix,
      delimiters: DELIMITERS
    });
    if (!match.matched) return;

    const byTrigger = new Map(snippets.map((s) => [s.trigger.toLowerCase(), s]));
    const result = window.TriggerParser.expandTriggerInText(value, cursorIndex, match, byTrigger);
    if (!result.expanded) return;

    els.textbox.value = result.text;
    els.textbox.setSelectionRange(result.cursorIndex, result.cursorIndex);
  }

  // ---------------------------------------------------------------------
  // Live grammar/spelling check
  // ---------------------------------------------------------------------

  function scheduleGrammarCheck() {
    clearTimeout(grammarDebounce);
    grammarDebounce = setTimeout(runGrammarCheck, GRAMMAR_DEBOUNCE_MS);
  }

  async function runGrammarCheck() {
    const text = els.textbox.value;
    if (!text.trim()) {
      els.checkStatus.textContent = '';
      renderMatches([]);
      return;
    }

    const requestId = ++checkRequestId;
    els.checkStatus.textContent = 'Revisando…';

    const res = await api.checkGrammar({ text, language: 'auto' });
    if (requestId !== checkRequestId) return; // a newer request has since completed

    if (!res.ok) {
      const rateLimited = /429|rate.?limit/i.test(res.error || '');
      els.checkStatus.textContent = rateLimited
        ? 'Límite de la API gratuita alcanzado — intenta de nuevo en un momento.'
        : 'No se pudo verificar la gramática.';
      renderMatches([]);
      return;
    }

    const matches = res.result.matches;
    els.checkStatus.textContent = matches.length ? `${matches.length} sugerencia(s)` : 'Sin errores detectados';
    renderMatches(matches);
  }

  function renderMatches(matches) {
    clearChildren(els.matches);

    matches.forEach((match) => {
      const card = document.createElement('div');
      card.className = 'wa-match';

      const message = document.createElement('div');
      message.className = 'wa-match-message';
      message.textContent = match.shortMessage || match.message;
      card.appendChild(message);

      if (match.replacements.length) {
        const chips = document.createElement('div');
        chips.className = 'wa-match-replacements';
        match.replacements.forEach((replacement) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'wa-match-chip';
          chip.textContent = replacement;
          chip.addEventListener('click', () => applyReplacement(match, replacement));
          chips.appendChild(chip);
        });
        card.appendChild(chips);
      }

      els.matches.appendChild(card);
    });
  }

  function applyReplacement(match, replacement) {
    const value = els.textbox.value;
    els.textbox.value = value.slice(0, match.offset) + replacement + value.slice(match.offset + match.length);
    const cursorIndex = match.offset + replacement.length;
    els.textbox.setSelectionRange(cursorIndex, cursorIndex);
    els.textbox.focus();
    scheduleGrammarCheck();
  }

  // ---------------------------------------------------------------------
  // Style rewrite (Claude — stubbed, see core/style-rewrite.js)
  // ---------------------------------------------------------------------

  async function handleStyleClick(style, label) {
    const text = els.textbox.value.trim();
    if (!text) return;

    els.suggestion.hidden = false;
    els.suggestionLabel.textContent = label;
    els.suggestionText.textContent = 'Generando sugerencia…';
    els.suggestionActions.hidden = true;

    const res = await api.rewriteStyle({ text, style });

    if (!res.ok) {
      els.suggestionText.textContent = 'Reescritura de estilo aún no disponible (pendiente de aprobación interna).';
      els.suggestionActions.hidden = true;
      return;
    }

    els.suggestionText.textContent = res.result.rewritten;
    els.suggestionActions.hidden = false;
    els.suggestionAccept.onclick = () => {
      els.textbox.value = res.result.rewritten;
      hideSuggestion();
      scheduleGrammarCheck();
    };
  }

  function hideSuggestion() {
    els.suggestion.hidden = true;
    els.suggestionText.textContent = '';
  }

  // ---------------------------------------------------------------------
  // Panel open/close
  // ---------------------------------------------------------------------

  function resetComposer() {
    els.textbox.value = '';
    els.checkStatus.textContent = '';
    clearChildren(els.matches);
    hideSuggestion();
    hideSnippetForm();
  }

  window.WAPanel = {
    async open(tool) {
      await window.apolloDock.expandPanel(tool.panelSize || { width: 640, height: 780 });
      els.panel.hidden = false;
      resetComposer();
      await loadStore();
    },
    async close() {
      els.panel.hidden = true;
      resetComposer();
      await window.apolloDock.collapsePanel();
    }
  };

  els.closeBtn.addEventListener('click', () => window.WAPanel.close());
  els.addSnippetBtn.addEventListener('click', () => showSnippetForm(null));
  els.snippetForm.addEventListener('submit', handleSnippetSubmit);
  els.snippetCancelBtn.addEventListener('click', hideSnippetForm);
  els.textbox.addEventListener('input', () => {
    maybeExpandTrigger();
    scheduleGrammarCheck();
  });
  els.styleRow.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-style]');
    if (btn) handleStyleClick(btn.dataset.style, btn.textContent);
  });
  els.suggestionReject.addEventListener('click', hideSuggestion);
})();
