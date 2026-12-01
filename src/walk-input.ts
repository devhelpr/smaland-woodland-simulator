export type WalkAction = 'map' | 'flashlight' | 'pulse' | 'reset';

type WalkInputOptions = {
  canvas: HTMLCanvasElement;
  coarse: MediaQueryList;
  moveButtons: Iterable<HTMLButtonElement>;
  onWalkingChange(active: boolean): void;
  onLockingChange(active: boolean): void;
  onDragFallback(): void;
  look(yaw: number, pitch: number): void;
  onAction(action: WalkAction, repeat: boolean): boolean;
};

const walkKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight',
]);
const actions = new Map<string, WalkAction>([
  ['KeyM', 'map'], ['KeyF', 'flashlight'], ['KeyE', 'pulse'], ['KeyR', 'reset'],
]);
const pointerEnd = ['pointerup', 'pointercancel', 'lostpointercapture'] as const;

export function makeWalkInput({
  canvas, coarse, moveButtons, onWalkingChange, onLockingChange, onDragFallback, look, onAction,
}: WalkInputOptions) {
  let walking = false, locking = false, dragMode = false, walkingWithPointerLock = false;
  let lookAfter = 0;
  let drag: { id: number; x: number; y: number } | null = null;
  const keys = new Set<string>();
  const axis = (positive: string, negative: string) => Number(keys.has(positive)) - Number(keys.has(negative));

  function setWalking(active: boolean) {
    walking = active;
    if (!active) {
      keys.clear();
      drag = null;
    }
    onWalkingChange(active);
  }

  function pause() {
    locking = walkingWithPointerLock = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    onLockingChange(false);
    setWalking(false);
  }

  function dragFallback() {
    if (!locking) return;
    locking = false;
    dragMode = true;
    onLockingChange(false);
    setWalking(true);
    onDragFallback();
  }

  function start(event: MouseEvent) {
    if (walking || locking) return;
    if (event.detail === 0) {
      setWalking(true);
      return;
    }
    if (coarse.matches || dragMode || !canvas.requestPointerLock) {
      if (!coarse.matches) dragMode = true;
      setWalking(true);
      return;
    }
    locking = true;
    onLockingChange(true);
    try {
      const promise = canvas.requestPointerLock();
      promise?.catch(dragFallback);
      window.setTimeout(dragFallback, 1400);
    } catch {
      dragFallback();
    }
  }

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      if (!locking) {
        document.exitPointerLock();
        return;
      }
      dragMode = locking = false;
      walkingWithPointerLock = true;
      lookAfter = performance.now() + 110;
      onLockingChange(false);
      setWalking(true);
    } else if (walkingWithPointerLock) pause();
  });
  document.addEventListener('pointerlockerror', dragFallback);
  window.addEventListener('blur', () => keys.clear());
  canvas.addEventListener('blur', () => keys.clear());
  window.addEventListener('keydown', event => {
    if (event.code === 'Escape' && walking && document.pointerLockElement !== canvas) {
      pause();
      return;
    }
    if (!walking || event.target !== canvas || event.altKey || event.ctrlKey || event.metaKey) return;
    const action = actions.get(event.code);
    if (action) {
      if (onAction(action, event.repeat)) event.preventDefault();
    } else if (walkKeys.has(event.code)) {
      keys.add(event.code);
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  document.addEventListener('mousemove', event => {
    if (document.pointerLockElement === canvas && walking && performance.now() > lookAfter) {
      look(event.movementX * .0022, event.movementY * .0022);
    }
  });
  canvas.addEventListener('pointerdown', event => {
    if (!walking || document.pointerLockElement === canvas || (event.pointerType === 'mouse' && event.button !== 0)) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    look((event.clientX - drag.x) * .0039, (event.clientY - drag.y) * .0039);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  for (const type of pointerEnd) {
    canvas.addEventListener(type, event => { if (drag?.id === event.pointerId) drag = null; });
  }
  for (const button of moveButtons) {
    const code = button.dataset.move!;
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      button.setPointerCapture(event.pointerId);
      keys.add(code);
    });
    for (const type of pointerEnd) button.addEventListener(type, () => keys.delete(code));
  }

  return {
    start, pause,
    get walking() { return walking; },
    get locking() { return locking; },
    get forward() { return axis('KeyW', 'KeyS'); },
    get side() { return axis('KeyD', 'KeyA'); },
    get turn() { return axis('ArrowRight', 'ArrowLeft'); },
    get tilt() { return axis('ArrowDown', 'ArrowUp'); },
    get sprinting() { return keys.has('ShiftLeft') || keys.has('ShiftRight'); },
  };
}
