// Tells the boot watchdog (public/boot.js) whether the site started.
type EventWindow = Window & typeof globalThis;

export function signalBootReady(win: EventWindow = window): void {
  win.dispatchEvent(new win.Event('site:ready'));
}

export function signalBootFailed(win: EventWindow = window): void {
  win.dispatchEvent(new win.Event('site:boot-failed'));
}
