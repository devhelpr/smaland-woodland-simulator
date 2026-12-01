import { MathUtils } from 'three';
import { makeAdventureModels } from './adventure-models';
import type { AdventureSurfaces } from './adventure-materials';
import { heightAt, pathX, SPAWN_Z } from '../../world/terrain';

type Point = { x: number; z: number };
type Player = Point & { feet: number };
type Phase = 'intro' | 'playing' | 'won' | 'dead';

export type AdventureMarker = Point & { symbol: string };

const duration = 180;
const maxHealth = 4;
const pulseRange = 5.5;
const recharge = 3.2;
const recordKey = 'smaland-dwaallicht-record';
const introStory = 'Boswachter Liv is verdwenen. Haar lantaarn bij het startpad hield de schaduwen uit Holmahult, tot het glas brak. Je hebt drie minuten om haar licht terug te brengen.';
const beaconZ = SPAWN_Z - 4;
const home = { x: pathX(beaconZ) + 1.13, z: beaconZ, symbol: '⌂', name: 'Steek Livs lantaarn weer aan' };
const chapters = [
  {
    name: 'De zwerfkei', x: -8.15, z: 10.3, color: '#ffbd62', watcher: { x: -7, z: 7.7 },
    story: 'In het glas hoor je Liv. “De wachters waren ooit bomen. Toen wij hun oudste spar velden, leerden ze lopen.”',
  },
  {
    name: 'De jachttoren', x: 17.3, z: 11.3, color: '#a7e4a0', watcher: { x: 20, z: 15 },
    story: 'Liv kraste een bericht in de ladder. “Ik brak het licht zelf. Eén felle vlam trok ze aan, maar drie kleine wijzen ons de weg.”',
  },
  {
    name: 'De steiger', x: -4.3, z: -24.2, color: '#86ddff', watcher: { x: -4.1, z: -17.5 },
    story: 'Op het water verschijnt Livs spiegelbeeld. “Laat de lantaarn aan het pad weer branden. Dan vinden wij allebei de weg naar huis.”',
  },
].map(chapter => ({ ...chapter, symbol: '✦' }));

function clock(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function loadRecord() {
  try {
    return Math.max(0, Number(localStorage.getItem(recordKey)) || 0);
  } catch {
    return 0;
  }
}

export function makeAdventure(
  element: (id: string) => HTMLElement,
  canWalk: (x: number, z: number, feet: number) => boolean,
  surfaces: AdventureSurfaces,
) {
  const models = makeAdventureModels(surfaces);
  const { group, beacon, flame, light, ring } = models;
  const shards = chapters.map(chapter => ({ ...chapter, ...models.makeShard(chapter.color) }));
  const watchers = chapters.map(({ watcher }, index) => ({
    ...models.makeWatcher(index), anchor: watcher, windup: 0, recovery: 0, stunned: 0, warded: false,
    gait: 0, stride: 0,
  }));
  const healthText = element('adventure-health');
  const shardText = element('adventure-shards');
  const timeText = element('adventure-time');
  const scoreText = element('adventure-score');
  const targetText = element('adventure-target');
  const direction = element('adventure-direction');
  const distanceText = element('adventure-distance');
  const storyText = element('adventure-story');
  const lampText = element('adventure-lamp');
  const pulseButton = element('adventure-pulse') as HTMLButtonElement;
  const pulseLabel = element('adventure-pulse-label');
  const damageFlash = element('adventure-hit');
  const menu = element('adventure-menu');
  const title = element('adventure-title');
  const summary = element('adventure-summary');
  const memory = element('adventure-memory');
  const instructions = element('adventure-instructions');
  const results = element('adventure-results');
  const playButton = element('adventure-play') as HTMLButtonElement;
  const hud = element('adventure-hud');

  let phase: Phase = 'intro';
  let shardCount = 0, health = maxHealth, score = 0, remaining = duration;
  let age = 0, charge = 0, invulnerable = 0, flash = 0, storyUntil = 0;
  let ending = '', record = loadRecord();
  const target = () => chapters[shardCount] ?? home;
  const setText = (node: HTMLElement, value: string) => {
    if (node.textContent !== value) node.textContent = value;
  };

  function place(root: typeof group, x: number, z: number) {
    root.position.set(x, heightAt(x, z), z);
  }
  place(beacon, home.x, home.z);
  for (const shard of shards) place(shard.root, shard.x, shard.z);

  function begin() {
    phase = 'playing';
    shardCount = score = age = charge = invulnerable = flash = storyUntil = 0;
    health = maxHealth;
    remaining = duration;
    ending = '';
    storyText.textContent = 'Livs eerste scherf ligt bij de zwerfkei ten westen van het pad.';
    storyUntil = 9;
    for (const watcher of watchers) {
      place(watcher.root, watcher.anchor.x, watcher.anchor.z);
      watcher.root.rotation.y = 0;
      watcher.windup = watcher.recovery = watcher.stunned = 0;
      watcher.warded = false;
      watcher.gait = watcher.stride = watcher.body.position.y = 0;
      watcher.body.rotation.x = 0;
      watcher.pose(0, 0);
      watcher.setEyes('calm');
    }
    flame.material = models.deadLight;
    damageFlash.hidden = ring.visible = false;
    updateTarget();
    group.visible = true;
  }

  function updateTarget() {
    const next = target();
    setText(targetText, next.name);
    for (const [i, shard] of shards.entries()) shard.root.visible = i === shardCount;
    // Previous watchers stay in the forest, so heading back can cross their patrols.
    for (const [i, watcher] of watchers.entries()) watcher.root.visible = i <= shardCount;
    light.color.set(shards[shardCount]?.color ?? '#ffc36b');
    light.position.set(next.x, heightAt(next.x, next.z) + 1.27, next.z);
  }

  function updateHud(player: Player, yaw: number) {
    const { x, z } = target();
    const angle = Math.atan2(x - player.x, player.z - z);
    direction.style.transform = `rotate(${angle + yaw}rad)`;
    setText(distanceText, `${Math.round(Math.hypot(x - player.x, z - player.z))} m`);
    setText(healthText, '♥'.repeat(health) + '♡'.repeat(maxHealth - health));
    healthText.setAttribute('aria-label', `${health} van ${maxHealth} levens`);
    setText(shardText, `${shardCount} / ${chapters.length}`);
    setText(timeText, clock(remaining));
    timeText.classList.toggle('urgent', remaining <= 30);
    setText(scoreText, String(score));
    setText(lampText, charge > 0 ? `Lantaarn laadt · ${charge.toFixed(1)} s` : 'Lichtpuls klaar · E');
    setText(pulseLabel, charge > 0 ? `Lichtpuls · ${Math.ceil(charge)} s` : 'Lichtpuls');
    pulseButton.setAttribute('aria-disabled', String(charge > 0));
  }

  function finish(outcome: 'won' | 'dead', story: string) {
    phase = outcome;
    ending = story;
    if (score > record) {
      record = score;
      try { localStorage.setItem(recordKey, String(record)); } catch { /* Keep the record for this session. */ }
    }
  }

  function pulse(player: Player) {
    if (phase !== 'playing' || charge > 0) return;
    charge = recharge;
    ring.position.set(player.x, player.feet + .84, player.z);
    for (const watcher of watchers) {
      const position = watcher.root.position;
      if (!watcher.root.visible || Math.abs(player.feet - position.y) > 1.55
        || Math.hypot(player.x - position.x, player.z - position.z) > pulseRange) continue;
      watcher.windup = 0;
      watcher.stunned = 2;
      if (!watcher.warded) {
        watcher.warded = true;
        score += 50;
      }
    }
  }

  function moveWatcher(watcher: typeof watchers[number], angle: number, distance: number) {
    const p = watcher.root.position;
    for (const offset of [0, .85, -.85, 1.45, -1.45]) {
      const x = p.x + Math.sin(angle + offset) * distance;
      const z = p.z + Math.cos(angle + offset) * distance;
      if (!canWalk(x, z, p.y)) continue;
      place(watcher.root, x, z);
      return;
    }
  }

  function updateWatcher(watcher: typeof watchers[number], i: number, player: Player, delta: number) {
    const p = watcher.root.position;
    const dx = player.x - p.x, dz = player.z - p.z;
    const gap = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const close = Math.abs(player.feet - p.y) < 1.36;
    watcher.stunned = Math.max(0, watcher.stunned - delta);
    watcher.recovery = Math.max(0, watcher.recovery - delta);

    if (watcher.stunned > 0) {
      watcher.setEyes('stunned');
      watcher.body.rotation.x = -.25;
      if (gap < 7) moveWatcher(watcher, angle + Math.PI, delta * 2);
      return;
    }

    watcher.setEyes(watcher.windup > 0 ? 'attack' : 'calm');
    watcher.body.rotation.x = watcher.windup > 0 ? -.22 - Math.sin(age * 29) * .10 : 0;
    if (watcher.windup > 0) {
      watcher.windup -= delta;
      if (watcher.windup <= 0) {
        watcher.recovery = .95;
        if (gap < 2.25 && close && invulnerable <= 0) {
          health--;
          invulnerable = 1.3;
          flash = .44;
          if (health === 0) finish('dead', 'De wachters omsingelden je. Je lantaarn viel in het mos en doofde.');
        }
      }
      return;
    }
    if (gap < 1.85 && close && watcher.recovery <= 0) {
      watcher.windup = .62;
      watcher.root.rotation.y = angle;
    } else if (gap < 12 && close && gap > 1.46) {
      watcher.root.rotation.y = angle;
      if (watcher.recovery <= 0) moveWatcher(watcher, angle, delta * (2.9 + i * .26));
    } else if (gap >= 12 || !close) {
      const patrolX = watcher.anchor.x + Math.sin(age * .53 + i) * 1.5;
      const patrolZ = watcher.anchor.z + Math.cos(age * .53 + i) * 1.5;
      if (Math.hypot(patrolX - p.x, patrolZ - p.z) > .25) {
        watcher.root.rotation.y = Math.atan2(patrolX - p.x, patrolZ - p.z);
        moveWatcher(watcher, watcher.root.rotation.y, delta * 1.3);
      }
    }
  }

  function update(player: Player, yaw: number, delta: number, elapsed: number) {
    if (phase !== 'playing') return;
    age += delta;
    remaining = Math.max(0, remaining - elapsed);
    charge = Math.max(0, charge - delta);
    invulnerable = Math.max(0, invulnerable - delta);
    flash = Math.max(0, flash - delta);
    const pulseAge = recharge - charge;
    ring.visible = pulseAge < .42;
    if (ring.visible) {
      ring.scale.setScalar(MathUtils.lerp(.5, pulseRange, pulseAge / .42));
      ring.material.opacity = .84 * (1 - pulseAge / .42);
    }
    damageFlash.style.opacity = String(flash * 1.9);
    if (storyUntil <= age && storyText.textContent) storyText.textContent = '';

    const next = target();
    const near = Math.hypot(player.x - next.x, player.z - next.z) < (next === home ? 2 : 1.6)
      && Math.abs(player.feet - heightAt(next.x, next.z)) < 1.3;
    if (remaining === 0) {
      finish('dead', 'De laatste vonk doofde. Zonder Livs licht vond je geen weg meer uit het bos.');
    } else if (near && next === home) {
      flame.material = models.liveLight;
      score += 200 + Math.floor(remaining) * 3 + health * 50;
      finish('won', 'De lantaarn brandt weer. De wachters wortelen in de berm. Verderop op het pad zwaait Liv, met modder aan haar laarzen.');
    } else {
      const shard = shards[shardCount];
      if (near && shard) {
        score += 250;
        shardCount++;
        health = Math.min(maxHealth, health + 1);
        storyText.textContent = shard.story;
        storyUntil = age + 13;
        updateTarget();
      }
      const activeShard = shards[shardCount];
      if (activeShard) {
        activeShard.core.position.y = 1.19 + Math.sin(age * 2.7) * .13;
        activeShard.core.rotation.y = age * 1.4;
      }
      light.intensity = 17 + Math.sin(age * 4.3) * 3.2;
      for (const [i, watcher] of watchers.entries()) {
        if (phase !== 'playing') break;
        if (!watcher.root.visible) continue;
        const { x, z } = watcher.root.position;
        updateWatcher(watcher, i, player, delta);
        const position = watcher.root.position;
        const step = Math.hypot(position.x - x, position.z - z);
        watcher.gait += step * 7;
        watcher.stride = MathUtils.damp(watcher.stride, delta > 0 ? Math.min(1, step / delta / 2) : 0, 11, delta);
        watcher.body.position.y = Math.sin(watcher.gait * 2) * .035 * watcher.stride;
        watcher.pose(watcher.gait, watcher.stride);
      }
    }
    updateHud(player, yaw);
  }

  function showMenu() {
    const finished = phase === 'won' || phase === 'dead';
    title.textContent = phase === 'won' ? 'Liv is thuis' : phase === 'dead' ? 'Je bent gestorven'
      : phase === 'playing' ? 'Avontuur gepauzeerd' : 'Het laatste dwaallicht';
    summary.textContent = finished ? ending : phase === 'intro' ? introStory
      : `${target().name} · ${clock(remaining)} over`;
    const lastStory = phase === 'playing' ? shards[shardCount - 1]?.story : undefined;
    memory.hidden = !lastStory;
    memory.textContent = lastStory ?? '';
    instructions.hidden = finished;
    results.hidden = !finished;
    if (finished) {
      element('adventure-final-score').textContent = String(score);
      element('adventure-final-time').textContent = clock(duration - remaining);
      element('adventure-record').textContent = String(record);
    }
    playButton.textContent = finished ? 'Opnieuw proberen' : phase === 'intro' ? 'Steek je lantaarn aan' : 'Verder spelen';
    hud.hidden = damageFlash.hidden = true;
    menu.hidden = false;
    playButton.focus({ preventScroll: true });
  }

  function showPlay(player: Player, yaw: number) {
    updateHud(player, yaw);
    menu.hidden = true;
    hud.hidden = damageFlash.hidden = false;
    damageFlash.style.opacity = String(flash * 1.9);
  }

  function enter() {
    phase = 'intro';
    group.visible = false;
    showMenu();
  }

  function leave() {
    group.visible = false;
    menu.hidden = true;
  }

  return {
    group, enter, begin, leave, update, pulse, showMenu, showPlay,
    get phase() { return phase; },
    get marker(): AdventureMarker | undefined { return group.visible ? target() : undefined; },
  };
}
