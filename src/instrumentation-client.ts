import { ensureNewsAssistantHistoryGuard } from './lib/news-assistant/history-guard';

// Must run before React hydration so the guard's popstate listener is
// registered before the Next.js App Router listener.
ensureNewsAssistantHistoryGuard();
