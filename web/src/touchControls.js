const coarsePointer = typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(pointer: coarse)').matches;

export const isTouchDevice = Boolean(
  (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) || coarsePointer,
);

let initialized = false;

export function setupTouchControls(getGame) {
  if (initialized) return;
  initialized = true;
  document.body.classList.toggle('touch-device', isTouchDevice);

  const joystick = document.querySelector('#touch-joystick');
  const joystickKnob = document.querySelector('#touch-joystick-knob');
  const lookArea = document.querySelector('#touch-look');
  if (!joystick || !joystickKnob || !lookArea) return;

  let joystickPointer = null;
  let lookPointer = null;
  let lookX = 0;
  let lookY = 0;
  let firePointer = null;

  const updateJoystick = (event) => {
    const game = getGame();
    if (!game) return;
    const rect = joystick.getBoundingClientRect();
    const radius = rect.width * 0.32;
    let dx = event.clientX - (rect.left + rect.width / 2);
    let dy = event.clientY - (rect.top + rect.height / 2);
    const distance = Math.hypot(dx, dy);
    if (distance > radius) {
      dx = (dx / distance) * radius;
      dy = (dy / distance) * radius;
    }
    joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    game.setTouchMove(dx / radius, -dy / radius);
  };

  const endJoystick = (event) => {
    if (joystickPointer !== null && event.pointerId !== joystickPointer) return;
    joystickPointer = null;
    joystickKnob.style.transform = 'translate(0, 0)';
    getGame()?.setTouchMove(0, 0);
  };

  joystick.addEventListener('pointerdown', (event) => {
    const game = getGame();
    if (!game || !game.running || game.paused) return;
    event.preventDefault();
    event.stopPropagation();
    joystickPointer = event.pointerId;
    joystick.setPointerCapture?.(event.pointerId);
    updateJoystick(event);
  });
  joystick.addEventListener('pointermove', (event) => {
    if (event.pointerId !== joystickPointer) return;
    event.preventDefault();
    updateJoystick(event);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    joystick.addEventListener(type, endJoystick);
  }

  lookArea.addEventListener('pointerdown', (event) => {
    const game = getGame();
    if (!game || !game.running || game.paused) return;
    event.preventDefault();
    event.stopPropagation();
    lookPointer = event.pointerId;
    lookX = event.clientX;
    lookY = event.clientY;
    lookArea.setPointerCapture?.(event.pointerId);
  });
  lookArea.addEventListener('pointermove', (event) => {
    if (event.pointerId !== lookPointer) return;
    event.preventDefault();
    const game = getGame();
    if (!game) return;
    const dx = event.clientX - lookX;
    const dy = event.clientY - lookY;
    lookX = event.clientX;
    lookY = event.clientY;
    game.lookTouch(dx, dy);
  });
  const endLook = (event) => {
    if (lookPointer !== null && event.pointerId !== lookPointer) return;
    lookPointer = null;
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    lookArea.addEventListener(type, endLook);
  }

  const releaseFire = (event) => {
    if (firePointer !== null && event.pointerId !== firePointer) return;
    firePointer = null;
    getGame()?.setTouchFire(false);
  };

  document.querySelectorAll('[data-touch-action]').forEach((button) => {
    const action = button.dataset.touchAction;
    button.addEventListener('pointerdown', (event) => {
      const game = getGame();
      if (!game) return;
      event.preventDefault();
      event.stopPropagation();
      if (action === 'fire') {
        firePointer = event.pointerId;
        button.setPointerCapture?.(event.pointerId);
        game.setTouchFire(true);
      } else if (action === 'jump') {
        game.queueTouchJump();
      } else if (action === 'reload') {
        game.startReload();
      } else if (action === 'inspect') {
        game.inspectWeapon();
      } else if (action === 'weapon') {
        game.cycleWeapon(1);
      } else if (action === 'interact') {
        game.interact();
      } else if (action === 'molotov') {
        game.toggleMolotov();
      } else if (action === 'scoreboard') {
        game.toggleTouchScoreboard();
      } else if (action === 'pause') {
        game.togglePause();
      }
    });
    if (action === 'fire') {
      button.addEventListener('pointerup', releaseFire);
      button.addEventListener('pointercancel', releaseFire);
      button.addEventListener('lostpointercapture', releaseFire);
    }
  });
  window.addEventListener('pointerup', releaseFire);
  window.addEventListener('pointercancel', releaseFire);
}
