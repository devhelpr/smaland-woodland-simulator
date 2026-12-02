import { onLanguageChange, t, translateMarkup, type MessageKey } from '../ui/i18n';
import {
  assetFilename, assetGroups, assetName, assetSetFormat, assetVersion, defaultAssets, isAssetVersion, readAssetFile,
  readAssetValues, sameAssets, singleAssetFormat, treeGeometryKeys, type AssetSettings, type AssetSet,
} from './settings';

const storageKey = 'smaland.asset-editor.v1';
const draftKey = storageKey + '.draft';
const setPrefix = storageKey + '.set.';
const defaults: AssetSet = { id: 'default', name: 'Standaard', values: defaultAssets };
type StatusMessage = () => string;
const storageError = () => t('storageError');

function readStorage(key: string) {
  const raw = localStorage.getItem(key);
  try { return JSON.parse(raw ?? 'null'); } catch { return null; }
}

function readSet(item: { id?: unknown; name?: unknown; values?: unknown } | null, version: number) {
  const name = assetName(item?.name);
  const values = readAssetValues(item?.values, undefined, version);
  if (!name || !values || typeof item?.id !== 'string' || item.id === defaults.id) return null;
  return { id: item.id, name, values: { ...defaultAssets, ...values } };
}

function readSavedSets(sets: AssetSet[]) {
  const byId = new Map(sets.map(set => [set.id, set]));
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(setPrefix)) continue;
    const raw = readStorage(key);
    if (!isAssetVersion(raw?.version)) continue;
    const set = readSet(raw, raw.version);
    if (set && key === setPrefix + set.id) byId.set(set.id, set);
  }
  return [...byId.values()];
}

function load() {
  const fallback = { sets: [] as AssetSet[], id: defaults.id, draft: { ...defaultAssets }, name: '' };
  try {
    const legacy = readStorage(storageKey);
    const version = legacy?.version ?? 1;
    const legacySets = new Map<string, AssetSet>();
    if (Array.isArray(legacy?.sets) && isAssetVersion(version)) {
      for (const item of legacy.sets) {
        const set = readSet(item, version);
        if (set && !legacySets.has(set.id)) legacySets.set(set.id, set);
      }
    }
    const sets = readSavedSets([...legacySets.values()]);
    const storedDraft = readStorage(draftKey);
    const raw = isAssetVersion(storedDraft?.version) ? storedDraft : legacy;
    const draftVersion = raw?.version ?? 1;
    if (!raw || !isAssetVersion(draftVersion)) return { ...fallback, sets };
    const active = sets.find(set => set.id === raw.id) ?? defaults;
    const draft = { ...active.values, ...readAssetValues(raw.draft, undefined, draftVersion) };
    return { sets, id: active.id, draft, name: assetName(raw.name) };
  } catch {
    return fallback;
  }
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('');
}

function download(name: string, data: object) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = assetFilename(name) + '.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function makeAssetEditor(panel: HTMLElement, apply: (values: AssetSettings, previewOnly?: boolean) => void, selectGroup: (id: string) => void) {
  const find = <T extends HTMLElement>(id: string) => panel.querySelector<T>('#' + id)!;
  const choice = find<HTMLButtonElement>('asset-choice');
  const options = find('asset-options');
  const nameInput = find<HTMLInputElement>('asset-name');
  const status = find('asset-status');
  const file = find<HTMLInputElement>('asset-file');
  const fields = find('asset-fields');
  const groupButtons = find('asset-groups');
  const exportGroup = find<HTMLButtonElement>('asset-export-group');
  const state = load();
  let group = assetGroups[0];
  let cursor = 0;
  let pendingFrame = 0;
  let geometryPending = false;
  let statusMessage: StatusMessage;

  nameInput.value = state.name;
  const available = () => [defaults, ...state.sets];
  const active = () => state.sets.find(set => set.id === state.id) ?? defaults;
  const setLabel = (set: AssetSet) => set === defaults ? t('defaultSet') : set.name;
  const changed = () => !sameAssets(state.draft, active().values);

  function setStatus(message = () => t(changed() ? 'unsavedAssets' : 'liveAssets')) {
    statusMessage = message;
    status.textContent = statusMessage();
  }

  function persist(message?: StatusMessage) {
    try {
      const { id, draft, name } = state;
      localStorage.setItem(draftKey, JSON.stringify({ version: assetVersion, id, draft, name }));
      setStatus(message);
    } catch {
      setStatus(storageError);
    }
  }

  function refreshSavedSets() {
    try { state.sets = readSavedSets(state.sets); } catch { /* Keep the in-memory sets. */ }
  }

  function commit(message?: StatusMessage) {
    cancelAnimationFrame(pendingFrame);
    pendingFrame = 0;
    geometryPending = false;
    apply(state.draft);
    persist(message);
  }

  function scheduleApply(previewOnly: boolean) {
    cancelAnimationFrame(pendingFrame);
    pendingFrame = requestAnimationFrame(() => {
      pendingFrame = 0;
      if (previewOnly) apply(state.draft, true);
      else commit();
    });
  }

  function refreshChoice() {
    choice.textContent = setLabel(active()) + (changed() ? ' *' : '');
  }

  function renderOptions() {
    options.replaceChildren(...available().map((set, index) => {
      const option = document.createElement('div');
      option.id = 'asset-option-' + index;
      option.role = 'option';
      option.setAttribute('aria-selected', String(state.id === set.id));
      option.classList.toggle('highlighted', index === cursor);
      option.textContent = setLabel(set);
      option.addEventListener('click', () => select(set));
      return option;
    }));
    choice.setAttribute('aria-activedescendant', 'asset-option-' + cursor);
    options.children[cursor]?.scrollIntoView({ block: 'nearest' });
  }

  function toggleOptions(open: boolean) {
    options.hidden = !open;
    choice.setAttribute('aria-expanded', String(open));
    if (open) {
      refreshSavedSets();
      refreshChoice();
      cursor = available().findIndex(set => set.id === state.id);
      renderOptions();
    } else {
      choice.removeAttribute('aria-activedescendant');
    }
  }

  function select(set: AssetSet, message?: StatusMessage) {
    state.id = set.id;
    state.draft = { ...set.values };
    nameInput.value = state.name = set === defaults ? '' : set.name;
    toggleOptions(false);
    renderFields();
    refreshChoice();
    commit(message);
  }

  choice.addEventListener('click', () => toggleOptions(options.hidden));
  choice.addEventListener('keydown', event => {
    const key = event.key;
    if (key === 'Tab') return toggleOptions(false);
    if (key === 'Escape' && !options.hidden) {
      event.preventDefault();
      return toggleOptions(false);
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (options.hidden) toggleOptions(true);
      else select(available()[cursor]);
      return;
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    if (options.hidden) toggleOptions(true);
    else {
      const last = available().length - 1;
      if (key === 'Home') cursor = 0;
      if (key === 'End') cursor = last;
      if (key === 'ArrowUp') cursor = Math.max(0, cursor - 1);
      if (key === 'ArrowDown') cursor = Math.min(last, cursor + 1);
      renderOptions();
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!options.hidden && !choice.parentElement!.contains(event.target as Node)) toggleOptions(false);
  });

  function updateExportLabel() {
    exportGroup.textContent = t('exportGroup', { group: t(group.label) });
  }

  function groupStatus(key: MessageKey, label: MessageKey): StatusMessage {
    return () => t(key, { group: t(label) });
  }

  function renderFields() {
    for (const button of groupButtons.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === group.id));
    }
    selectGroup(group.id);
    updateExportLabel();
    const controls: HTMLElement[] = [];
    for (const field of group.fields) {
      if (field.section) {
        const heading = document.createElement('h3');
        heading.dataset.i18n = field.section;
        controls.push(heading);
      }
      const row = document.createElement('div');
      row.className = 'setting asset-field';
      const input = document.createElement('input');
      input.id = 'asset-' + field.key;
      input.type = field.type;
      input.value = String(state.draft[field.key]);
      const label = document.createElement('label');
      label.htmlFor = input.id;
      label.id = input.id + '-label';
      label.dataset.i18n = field.label;

      function update(value: number | string, previewOnly = false) {
        if (value === state.draft[field.key]) return;
        state.draft = { ...state.draft, [field.key]: value };
        refreshChoice();
        geometryPending ||= previewOnly;
        scheduleApply(previewOnly);
      }
      if (field.type === 'range') {
        const exact = document.createElement('input');
        exact.type = 'number';
        exact.setAttribute('aria-labelledby', label.id);
        for (const control of [input, exact]) {
          control.min = String(field.min);
          control.max = String(field.max);
          control.step = '1';
          control.value = String(state.draft[field.key]);
        }
        const number = document.createElement('span');
        number.className = 'asset-number';
        number.append(exact);
        if (field.unit) {
          const unit = document.createElement('span');
          unit.id = input.id + '-unit';
          unit.textContent = field.unit;
          number.append(unit);
          exact.setAttribute('aria-describedby', unit.id);
        }
        row.append(label, number, input);
        const syncSlider = () => input.style.setProperty('--fill',
          (input.valueAsNumber - field.min) * 100 / (field.max - field.min) + '%');
        syncSlider();
        const deferGeometry = treeGeometryKeys.has(field.key);
        const finishGeometryEdit = () => {
          if (geometryPending) scheduleApply(false);
        };
        input.addEventListener('input', () => {
          exact.value = input.value;
          syncSlider();
          update(input.valueAsNumber, deferGeometry);
        });
        if (deferGeometry) {
          input.addEventListener('change', finishGeometryEdit);
          input.addEventListener('pointercancel', finishGeometryEdit);
          input.addEventListener('blur', finishGeometryEdit);
        }
        exact.addEventListener('change', () => {
          const value = Number.isFinite(exact.valueAsNumber)
            ? Math.max(field.min, Math.min(field.max, Math.round(exact.valueAsNumber)))
            : state.draft[field.key];
          input.value = exact.value = String(value);
          syncSlider();
          update(value);
        });
        exact.addEventListener('keydown', event => {
          if (event.key === 'Enter') exact.blur();
        });
      } else {
        row.classList.add('asset-color');
        row.append(label, input);
        input.addEventListener('input', () => update(input.value));
      }
      controls.push(row);
    }
    fields.replaceChildren(...controls);
    translateMarkup(fields);
  }

  for (const candidate of assetGroups) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = candidate.id;
    button.dataset.i18n = candidate.label;
    button.addEventListener('click', () => {
      group = candidate;
      renderFields();
    });
    groupButtons.append(button);
  }

  translateMarkup(groupButtons);

  function save(name: string, id: string, values: AssetSettings) {
    const set = { name, id, values: { ...values } };
    const index = state.sets.findIndex(existing => existing.id === id);
    if (index < 0) state.sets.push(set);
    else state.sets[index] = set;
    let message = () => t('savedSet', { name });
    try {
      localStorage.setItem(setPrefix + id, JSON.stringify({ version: assetVersion, ...set }));
    } catch {
      message = storageError;
    }
    select(set, message);
  }

  function hasName(name: string, except?: string) {
    return available().some(set => set.id !== except && set.name.toLowerCase() === name.toLowerCase());
  }

  nameInput.addEventListener('input', () => {
    state.name = nameInput.value;
    persist();
  });
  find('asset-save').addEventListener('submit', event => {
    event.preventDefault();
    const name = assetName(nameInput.value);
    if (!name) {
      setStatus(() => t('missingSetName'));
      nameInput.focus();
      return;
    }
    refreshSavedSets();
    const current = active();
    const id = current !== defaults && current.name.toLowerCase() === name.toLowerCase() ? current.id : newId();
    if (hasName(name, id)) {
      setStatus(() => t('duplicateSetName'));
      return;
    }
    save(name, id, state.draft);
  });
  find('asset-reset').addEventListener('click', () => select(defaults, () => t('assetsReset')));
  find('asset-export').addEventListener('click', () => {
    const name = assetName(nameInput.value) || setLabel(active());
    download(name, { format: assetSetFormat, version: assetVersion, name, values: state.draft });
    setStatus(() => t('setExported', { name }));
  });
  exportGroup.addEventListener('click', () => {
    const suffix = ' · ' + t(group.label);
    const name = (assetName(nameInput.value) || setLabel(active())).slice(0, 60 - suffix.length) + suffix;
    const values = Object.fromEntries(group.fields.map(({ key }) => [key, state.draft[key]]));
    download(name, { format: singleAssetFormat, version: assetVersion, name, category: group.id, values });
    setStatus(groupStatus('assetExported', group.label));
  });
  find('asset-import').addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const source = file.files?.[0];
    file.value = '';
    if (!source) return;
    try {
      const imported = readAssetFile(JSON.parse(await source.text()));
      if (!imported) throw new Error('Invalid asset format');
      if (imported.group) {
        group = imported.group;
        state.draft = { ...state.draft, ...imported.values };
        renderFields();
        refreshChoice();
        commit(groupStatus('assetApplied', group.label));
      } else {
        refreshSavedSets();
        let name = imported.name;
        for (let count = 2; hasName(name); count++) {
          const suffix = ' (' + count + ')';
          name = imported.name.slice(0, 60 - suffix.length) + suffix;
        }
        save(name, newId(), { ...defaultAssets, ...imported.values });
      }
    } catch {
      setStatus(() => t('invalidAsset'));
    }
  });
  refreshChoice();
  renderFields();
  setStatus();
  onLanguageChange(() => {
    refreshChoice();
    if (!options.hidden) renderOptions();
    updateExportLabel();
    status.textContent = statusMessage();
  });
  return {
    get values() { return state.draft; },
    close() {
      toggleOptions(false);
      if (pendingFrame || geometryPending) commit();
    },
  };
}
