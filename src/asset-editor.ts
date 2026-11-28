import {
  assetFilename, assetGroups, assetName, assetSetFormat, defaultAssets, readAssetFile,
  readAssetValues, sameAssets, singleAssetFormat, type AssetSettings, type AssetSet,
} from './assets';

const storageKey = 'smaland.asset-editor.v1';
const defaults: AssetSet = { id: 'default', name: 'Standaard', values: defaultAssets };

function load() {
  const fallback = { sets: [] as AssetSet[], id: defaults.id, draft: { ...defaultAssets }, name: '' };
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (!raw || !Array.isArray(raw.sets)) return fallback;
    const sets: AssetSet[] = [];
    for (const item of raw.sets) {
      const name = assetName(item?.name);
      const values = readAssetValues(item?.values);
      if (name && typeof item?.id === 'string' && item.id !== defaults.id && values && !sets.some(set => set.id === item.id)) {
        sets.push({ id: item.id, name, values: { ...defaultAssets, ...values } });
      }
    }
    const active = sets.find(set => set.id === raw.id) ?? defaults;
    const draft = { ...active.values, ...readAssetValues(raw.draft) };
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

export function makeAssetEditor(panel: HTMLElement, apply: (values: AssetSettings) => void) {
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

  nameInput.value = state.name;
  const available = () => [defaults, ...state.sets];
  const active = () => state.sets.find(set => set.id === state.id) ?? defaults;
  const changed = () => !sameAssets(state.draft, active().values);

  function persist(message?: string) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
      status.textContent = message ?? (changed() ? 'Gewijzigd · nog niet opgeslagen als set' : 'Wijzigingen zijn direct zichtbaar.');
    } catch {
      status.textContent = 'Lokale opslag is niet beschikbaar. Exporteer de set om deze te bewaren.';
    }
  }

  function refreshChoice() {
    choice.textContent = active().name + (changed() ? ' *' : '');
  }

  function renderOptions() {
    options.replaceChildren(...available().map((set, index) => {
      const option = document.createElement('div');
      option.id = 'asset-option-' + index;
      option.role = 'option';
      option.setAttribute('aria-selected', String(state.id === set.id));
      option.classList.toggle('highlighted', index === cursor);
      option.textContent = set.name;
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
      cursor = available().findIndex(set => set.id === state.id);
      renderOptions();
    } else {
      choice.removeAttribute('aria-activedescendant');
    }
  }

  function select(set: AssetSet, message?: string) {
    state.id = set.id;
    state.draft = { ...set.values };
    nameInput.value = state.name = set === defaults ? '' : set.name;
    toggleOptions(false);
    renderFields();
    refreshChoice();
    apply(state.draft);
    persist(message);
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

  function renderFields() {
    for (const button of groupButtons.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.value === group.id));
    }
    exportGroup.textContent = 'Exporteer · ' + group.label;
    fields.replaceChildren(...group.fields.map(field => {
      const row = document.createElement('div');
      row.className = 'setting asset-field';
      const input = document.createElement('input');
      input.id = 'asset-' + field.key;
      input.type = field.type;
      const label = document.createElement('label');
      label.htmlFor = input.id;
      label.textContent = field.label;
      const output = document.createElement('output');
      output.htmlFor.add(input.id);
      if (field.type === 'range') {
        input.min = String(field.min);
        input.max = String(field.max);
        input.step = '1';
        row.append(label, output, input);
      } else {
        row.classList.add('asset-color');
        row.append(label, input);
      }
      input.value = String(state.draft[field.key]);
      const sync = () => {
        if (field.type === 'range') {
          output.value = input.value + field.unit;
          input.style.setProperty('--fill', (input.valueAsNumber - field.min) * 100 / (field.max - field.min) + '%');
        }
      };
      sync();
      input.addEventListener('input', () => {
        state.draft = { ...state.draft, [field.key]: field.type === 'range' ? input.valueAsNumber : input.value };
        sync();
        refreshChoice();
        if (pendingFrame) return;
        pendingFrame = requestAnimationFrame(() => {
          pendingFrame = 0;
          apply(state.draft);
          persist();
        });
      });
      return row;
    }));
  }

  for (const candidate of assetGroups) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = candidate.id;
    button.textContent = candidate.label;
    button.addEventListener('click', () => {
      group = candidate;
      renderFields();
    });
    groupButtons.append(button);
  }

  function save(name: string, id: string, values: AssetSettings) {
    const set = { name, id, values: { ...values } };
    const index = state.sets.findIndex(existing => existing.id === id);
    if (index < 0) state.sets.push(set);
    else state.sets[index] = set;
    select(set, 'Opgeslagen · ' + name);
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
      status.textContent = 'Vul een naam in voor deze set.';
      return;
    }
    const current = active();
    const id = current !== defaults && current.name.toLowerCase() === name.toLowerCase() ? current.id : newId();
    if (hasName(name, id)) {
      status.textContent = 'Deze naam is al in gebruik. Kies een andere naam.';
      return;
    }
    save(name, id, state.draft);
  });
  find('asset-reset').addEventListener('click', () => select(defaults, 'Standaardassets hersteld.'));
  find('asset-export').addEventListener('click', () => {
    const name = assetName(nameInput.value) || active().name;
    download(name, { format: assetSetFormat, version: 1, name, values: state.draft });
    status.textContent = 'Set geëxporteerd · ' + name;
  });
  exportGroup.addEventListener('click', () => {
    const suffix = ' · ' + group.label;
    const name = (assetName(nameInput.value) || active().name).slice(0, 60 - suffix.length) + suffix;
    const values = Object.fromEntries(group.fields.map(({ key }) => [key, state.draft[key]]));
    download(name, { format: singleAssetFormat, version: 1, name, category: group.id, values });
    status.textContent = 'Asset geëxporteerd · ' + group.label;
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
        apply(state.draft);
        persist('Asset toegepast · ' + group.label);
      } else {
        let name = imported.name;
        for (let count = 2; hasName(name); count++) {
          const suffix = ' (' + count + ')';
          name = imported.name.slice(0, 60 - suffix.length) + suffix;
        }
        save(name, newId(), { ...defaultAssets, ...imported.values });
      }
    } catch {
      status.textContent = 'Dit bestand is geen geldige Småland-asset of assetset.';
    }
  });
  refreshChoice();
  renderFields();
  persist();
  return {
    get values() { return state.draft; },
    close: () => toggleOptions(false),
  };
}
