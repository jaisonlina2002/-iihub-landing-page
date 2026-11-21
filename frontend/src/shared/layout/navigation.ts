/** Leaves the current page for another one (a full page load). A function of its own so tests can replace it; jsdom cannot redefine window.location. */
export function navigateTo(path: string): void {
  window.location.assign(path);
}
