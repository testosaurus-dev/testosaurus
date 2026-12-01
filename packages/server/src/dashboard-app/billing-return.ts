export function captureBillingReturn(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('billing')) {
      url.searchParams.delete('billing');
      window.history.replaceState({}, '', url.toString());
    }
  } catch { }
}
