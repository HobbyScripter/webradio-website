/**
 * Popstate guard for unsaved news assistant input.
 *
 * The guard must be installed before Next.js registers its own popstate
 * listener (see `src/instrumentation-client.ts`). It never adds a history
 * entry. On a cancelled traversal it restores the exact previous history
 * index; on a confirmed traversal it lets the already-triggered navigation
 * propagate to Next.js unchanged.
 */

type HistoryNavigation = {
  currentEntry?: { index?: number } | null;
};

type ActiveHistoryGuard = {
  protectedUrl: string;
  protectedIndex: number | null;
  protectedState: unknown;
  confirmLeave: () => boolean;
  confirmed: boolean;
  confirmResetTimer: number | null;
};

let guardInstalled = false;
let restoringTraversal = false;
let activeGuard: ActiveHistoryGuard | null = null;

function readNavigationIndex(): number | null {
  if (typeof window === 'undefined') return null;
  const navigation = (window as typeof window & { navigation?: HistoryNavigation }).navigation;
  const index = navigation?.currentEntry?.index;
  return typeof index === 'number' && Number.isFinite(index) ? index : null;
}

function isSamePage(targetUrl: string, protectedUrl: string): boolean {
  try {
    const target = new URL(targetUrl);
    const protectedLocation = new URL(protectedUrl);
    return (
      target.origin === protectedLocation.origin &&
      target.pathname === protectedLocation.pathname &&
      target.search === protectedLocation.search
    );
  } catch {
    return false;
  }
}

function handlePopState(event: PopStateEvent): void {
  const guard = activeGuard;
  if (!guard) return;

  if (restoringTraversal) {
    restoringTraversal = false;
    event.stopImmediatePropagation();
    return;
  }

  if (guard.confirmed) return;

  if (isSamePage(window.location.href, guard.protectedUrl)) {
    guard.protectedIndex = readNavigationIndex();
    guard.protectedUrl = window.location.href;
    guard.protectedState = window.history.state;
    return;
  }

  if (guard.confirmLeave()) {
    guard.confirmed = true;
    if (guard.confirmResetTimer !== null) window.clearTimeout(guard.confirmResetTimer);
    guard.confirmResetTimer = window.setTimeout(() => {
      guard.confirmResetTimer = null;
      if (activeGuard === guard) guard.confirmed = false;
    }, 1000);
    return;
  }

  event.stopImmediatePropagation();

  const currentIndex = readNavigationIndex();
  if (guard.protectedIndex !== null && currentIndex !== null) {
    const delta = guard.protectedIndex - currentIndex;
    if (delta !== 0) {
      restoringTraversal = true;
      try {
        window.history.go(delta);
        return;
      } catch {
        restoringTraversal = false;
      }
    }
  }

  // Fallback for browsers without the Navigation API: restore the protected
  // entry directly without calling history.back()/forward().
  window.history.pushState(guard.protectedState, '', guard.protectedUrl);
}

export function ensureNewsAssistantHistoryGuard(): void {
  if (guardInstalled || typeof window === 'undefined') return;
  guardInstalled = true;
  // Registered before Next.js's own popstate listener so a cancelled
  // traversal can stop propagation before the App Router reacts to it.
  window.addEventListener('popstate', handlePopState, true);
}

export function isNewsAssistantLeaveConfirmed(): boolean {
  return activeGuard?.confirmed === true;
}

export function activateNewsAssistantHistoryGuard({
  confirmLeave,
}: {
  confirmLeave: () => boolean;
}): () => void {
  ensureNewsAssistantHistoryGuard();
  if (activeGuard?.confirmResetTimer != null) {
    window.clearTimeout(activeGuard.confirmResetTimer);
  }
  const guard: ActiveHistoryGuard = {
    protectedUrl: window.location.href,
    protectedIndex: readNavigationIndex(),
    protectedState: window.history.state,
    confirmLeave,
    confirmed: false,
    confirmResetTimer: null,
  };
  activeGuard = guard;
  restoringTraversal = false;
  return () => {
    if (activeGuard === guard) {
      if (guard.confirmResetTimer !== null) window.clearTimeout(guard.confirmResetTimer);
      activeGuard = null;
      restoringTraversal = false;
    }
  };
}
