/** Merkt sich Kleinigkeiten nur im Browser. Ist der Speicher gesperrt, geht es ohne weiter. */
export const remember = {
  get(key: string): string | null {
    try { return localStorage.getItem(`haven-${key}`); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(`haven-${key}`, value); } catch { /* dann eben nur für diesen Besuch */ }
  },
};
