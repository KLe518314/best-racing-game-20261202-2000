// Keyboard and mouse input. Keys are tracked by code (ArrowUp, KeyW, ...)
// so WASD and arrows drive the same way. `pressed` is an edge trigger: it
// fires once per physical press and is cleared at the end of each frame.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressedKeys = new Set();
    this.mouse = { x: 0, y: 0, clicked: false };
    this._canvas = canvas;

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      this.keys.add(event.code);
      this.pressedKeys.add(event.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    canvas.addEventListener('pointerdown', (event) => {
      const rect = canvas.getBoundingClientRect();
      // The canvas is shown at its own pixel size, so client coords map 1:1
      // onto canvas coords; scale defensively anyway.
      this.mouse.x = (event.clientX - rect.left) * (canvas.width / rect.width);
      this.mouse.y = (event.clientY - rect.top) * (canvas.height / rect.height);
      this.mouse.clicked = true;
    });
  }

  down(code) {
    return this.keys.has(code);
  }

  pressed(code) {
    return this.pressedKeys.has(code);
  }

  // Driving intents, merging arrows and WASD.
  get throttle() {
    return this.down('ArrowUp') || this.down('KeyW');
  }

  get reverse() {
    return this.down('ArrowDown') || this.down('KeyS');
  }

  get brake() {
    return this.down('Space');
  }

  get steer() {
    let s = 0;
    if (this.down('ArrowLeft') || this.down('KeyA')) s -= 1;
    if (this.down('ArrowRight') || this.down('KeyD')) s += 1;
    return s;
  }

  // True when the pointer went down inside the given rectangle this frame.
  clickedIn(rect) {
    if (!this.mouse.clicked) return false;
    return (
      this.mouse.x >= rect.x && this.mouse.x <= rect.x + rect.w &&
      this.mouse.y >= rect.y && this.mouse.y <= rect.y + rect.h
    );
  }

  // Call once per frame, after the game has read the edges.
  endFrame() {
    this.pressedKeys.clear();
    this.mouse.clicked = false;
  }
}
