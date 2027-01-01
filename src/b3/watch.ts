/** Turns the page's standing warnings into alerts: once each, only during a session, and only if they last two checks. */
export class WarningWatch {
  private before: string[] = [];
  private alerted = new Set<string>();

  check(warnings: string[], sessionOpen: boolean): string[] {
    const now = sessionOpen ? warnings : [];
    const fresh = now.filter((w) => this.before.includes(w) && !this.alerted.has(w));
    this.alerted = new Set(now.filter((w) => this.alerted.has(w) || fresh.includes(w)));
    this.before = now;
    return fresh;
  }
}
