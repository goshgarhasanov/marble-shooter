/**
 * Runs `fn` once the page's `load` event has fired: right away when it
 * already has. Boot awaits the platform SDK, cloud sync and fonts before it
 * gets here, so by then `load` is usually long gone and a plain
 * `addEventListener('load', ...)` would never run (the service worker was
 * never registered that way).
 */
export function afterLoad(
  fn: () => void,
  doc: Pick<Document, 'readyState'> = document,
  win: Pick<Window, 'addEventListener'> = window,
): void {
  if (doc.readyState === 'complete') fn()
  else win.addEventListener('load', () => fn(), { once: true })
}
