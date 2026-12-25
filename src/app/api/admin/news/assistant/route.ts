import { ZodError } from 'zod';
import { authorizePermissionMutation } from '@/lib/admin-api';
import { errorResponse, noStoreJson, readJsonObject } from '@/lib/api-response';
import { buildNewsAssistantPrompt } from '@/lib/news-assistant/prompt';
import { newsAssistantInputSchema } from '@/lib/news-assistant/schema';

/**
 * POST /api/admin/news/assistant
 *
 * Builds a ChatGPT prompt from validated editorial input. The endpoint is
 * read-only with respect to news data: it creates no article, changes no
 * workflow state, writes no audit row and publishes nothing. It requires
 * `news.create`, enforces a same-origin request and the existing admin write
 * rate limit. No AI service and no outbound HTTP request are used.
 */
export async function POST(request: Request) {
  const authorized = await authorizePermissionMutation(request, 'contentWrite', 'news.create');
  if ('response' in authorized) {
    return authorized.response;
  }

  const parsedBody = await readJsonObject(request);
  if (!parsedBody.ok) {
    return parsedBody.response;
  }

  try {
    const input = newsAssistantInputSchema.parse(parsedBody.body);
    const prompt = buildNewsAssistantPrompt(input);
    return noStoreJson({ prompt });
  } catch (error) {
    if (error instanceof ZodError) {
      // Only field paths and message keys are returned; values and internal
      // details never leave the server. The browser translates the keys.
      return noStoreJson(
        {
          error: 'VALIDATION_ERROR',
          issues: error.issues.map((issue) => ({
            path: issue.path.map(String).join('.'),
            key:
              typeof issue.message === 'string' &&
              issue.message.startsWith('newsAssistant.')
                ? issue.message
                : 'newsAssistant.errors.validation',
          })),
        },
        400,
      );
    }
    return errorResponse('api:admin:news:assistant:POST', error);
  }
}
