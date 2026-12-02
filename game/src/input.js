// Keyboard + mouse input. Arrows/WASD drive, Space brakes, P pauses, M mutes,
// Enter starts/restarts, R restarts the race. Mouse clicks buttons on the menus.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered, consumed by the game each frame
    this.mouse = { x: 0, y: 0, clicked: false };
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      this.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
    });
    canvas.addEventListener('pointerdown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
      this.mouse.clicked = true;
    });
    // Any key or click wakes the audio context (browsers require a gesture).
    window.addEventListener('pointerdown', () => this.onGesture && this.onGesture(), { passive: true });
    window.addEventListener('keydown', () => this.onGesture && this.onGesture());
  }

  held(...names) {
    return names.some((n) => this.keys.has(n));
  }

  wasPressed(...names) {
    return names.some((n) => this.pressed.has(n));
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }

  // Driving axes from the current keys: throttle -1..1, steer -1..1.
  drive() {
    const up = this.held('ArrowUp', 'w');
    const down = this.held('ArrowDown', 's');
    const left = this.held('ArrowLeft', 'a');
    const right = this.held('ArrowRight', 'd');
    const brake = this.held(' ');
    return {
      throttle: up ? 1 : down ? -0.6 : 0,
      brake: brake ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
    };
  }
}
