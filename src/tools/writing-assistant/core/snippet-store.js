const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { app } = require('electron');

const STORE_FILE = () => path.join(app.getPath('userData'), 'writing-assistant-snippets.json');

const DEFAULT_STORE = {
  triggerPrefix: '/',
  snippets: []
};

function loadStore() {
  try {
    const raw = fs.readFileSync(STORE_FILE(), 'utf8');
    return { ...DEFAULT_STORE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_STORE };
  }
}

function saveStore(store) {
  try {
    fs.writeFileSync(STORE_FILE(), JSON.stringify(store, null, 2));
  } catch (err) {
    console.error('Failed to save writing-assistant snippets:', err);
  }
}

function getStore() {
  return loadStore();
}

function upsertSnippet(snippet) {
  const store = loadStore();
  const trigger = String(snippet.trigger || '').trim();
  const label = String(snippet.label || '').trim();
  const content = String(snippet.content || '');

  if (!trigger || !label) {
    throw new Error('Snippet needs both a trigger and a label.');
  }

  const now = new Date().toISOString();
  const isEditing = Boolean(snippet.id);
  const duplicate = store.snippets.find(
    (s) => s.trigger.toLowerCase() === trigger.toLowerCase() && s.id !== snippet.id
  );
  if (duplicate) {
    throw new Error(`Trigger "${trigger}" is already used by "${duplicate.label}".`);
  }

  if (isEditing) {
    const existing = store.snippets.find((s) => s.id === snippet.id);
    if (!existing) throw new Error('Snippet not found.');
    existing.trigger = trigger;
    existing.label = label;
    existing.content = content;
    existing.updatedAt = now;
  } else {
    store.snippets.push({
      id: crypto.randomUUID(),
      trigger,
      label,
      content,
      createdAt: now,
      updatedAt: now
    });
  }

  saveStore(store);
  return store;
}

function deleteSnippet(id) {
  const store = loadStore();
  store.snippets = store.snippets.filter((s) => s.id !== id);
  saveStore(store);
  return store;
}

function setTriggerPrefix(prefix) {
  const store = loadStore();
  const clean = String(prefix || '').trim();
  store.triggerPrefix = clean || DEFAULT_STORE.triggerPrefix;
  saveStore(store);
  return store;
}

module.exports = { getStore, upsertSnippet, deleteSnippet, setTriggerPrefix };
