let requestUpdate: ((reloadPage?: boolean) => Promise<void>) | null = null;

export function setServiceWorkerUpdater(updater: (reloadPage?: boolean) => Promise<void>): void {
  requestUpdate = updater;
}

export async function updateServiceWorker(): Promise<void> {
  await requestUpdate?.(true);
}
