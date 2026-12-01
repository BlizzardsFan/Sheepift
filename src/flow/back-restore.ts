// Back or forward in the browser can bring a page back as it was left (the back-forward cache):
// the title under the cloud it drew to go on to a later level, a level shrunk away into the next
// one's paper, the ending blown off. Nothing on such a page is waiting to undo that, so it would
// stand there covered, its buttons dead. Such a page is opened again instead, the way it opens from
// its address: the title with its buttons, a level from the save.

/** What reopenOnRestore needs of the window (a stand-in in tests). */
export interface RestoreWindow {
  addEventListener(type: 'pageshow', fn: (e: { persisted: boolean }) => void): void;
  location: { reload(): void };
}

/** Open the page again whenever the browser shows it back from its cache. */
export function reopenOnRestore(win: RestoreWindow = window as unknown as RestoreWindow): void {
  win.addEventListener('pageshow', (e) => {
    if (e.persisted) win.location.reload();
  });
}
