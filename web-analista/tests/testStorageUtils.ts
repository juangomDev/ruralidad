/**
 * Limpia `localStorage` y `sessionStorage` y dispara el evento real `storage` (`key: null`)
 * que invalidan las cachés en memoria de producción sin exponer métodos `resetCache` solo-para-tests.
 */
export function clearBrowserStorageAndCaches(): void {
  localStorage.clear();
  sessionStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
}
