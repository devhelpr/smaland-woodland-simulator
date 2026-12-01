import * as THREE from 'three';
import type { makeForestView } from '../rendering/forest-view';
import { makeLake } from '../rendering/lake';
import { element } from '../ui/dom';
import { makeAssetEditor } from './asset-editor';
import { makeAssetPreview } from './asset-preview';
import type { AssetSettings } from './settings';

type EditorView = Pick<Awaited<ReturnType<typeof makeForestView>>,
  'renderer' | 'skydome' | 'sun' | 'sunDirection' | 'world' | 'invalidateAssets'>;

export function makeWorldEditor(app: HTMLElement, view: EditorView,
  isNight: () => boolean, beforeIsolating: () => void) {
  const { renderer, skydome, sun, sunDirection, world } = view;
  const { uniforms, forest, forestFloor, water, ground, structures } = world;
  const groundSample = new THREE.Mesh(new THREE.BoxGeometry(4, .42, 4), ground.material);
  groundSample.position.set(16, 0, 11);
  let lakeSample: ReturnType<typeof makeLake> | undefined;
  let previewDraft: AssetSettings | undefined;
  const assetPreview = makeAssetPreview(app, renderer, (id, foliage) => {
    if (id === 'sky') return skydome.dome.clone();
    if (id === 'soil') return groundSample;
    if (id === 'lake') {
      if (!lakeSample) {
        lakeSample = makeLake(uniforms, sunDirection, sun.color);
        lakeSample.resize(512, 1);
      }
      lakeSample.setAssets(assetEditor.values);
      lakeSample.setLight(sun.intensity / 3.7, isNight());
      const sample = new THREE.Group();
      sample.add(lakeSample.surface, skydome.dome.clone());
      return sample;
    }
    return forest.preview(id, foliage, previewDraft) ?? forestFloor.preview(id) ?? structures.preview(id);
  });
  const isolateButton = element<HTMLButtonElement>('asset-isolate');
  isolateButton.addEventListener('click', () => {
    beforeIsolating();
    assetPreview.setOpen(!assetPreview.visible);
  });
  function applyAssets(assets: AssetSettings, previewOnly?: boolean) {
    previewDraft = previewOnly ? assets : undefined;
    if (previewOnly) {
      assetPreview.refresh();
      return;
    }
    skydome.setAssets(assets);
    ground.setAssets(assets);
    const { shadowChanged, detailChanged } = forest.setAssets(assets);
    forestFloor.setAssets(assets);
    water.setAssets(assets);
    structures.setAssets(assets);
    view.invalidateAssets({ shadowChanged, detailChanged });
    assetPreview.refresh();
  }

  const assetEditor = makeAssetEditor(element('asset-panel'), applyAssets, assetPreview.selectGroup);
  applyAssets(assetEditor.values);
  return {
    preview: assetPreview,
    close() {
      assetPreview.setOpen(false);
      assetEditor.close();
    },
    setReady(ready: boolean) { isolateButton.disabled = !ready; },
  };
}
