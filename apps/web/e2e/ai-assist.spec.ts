import { expect, test, type Locator, type Page } from '@playwright/test';
import { JUNIPER_RESULT, setupApi } from './helpers';

const AI_NOTICE =
  'AI suggestions help refine your search. Company information is retrieved from our company database.';

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function getSearchInput(page: Page): Locator {
  return page.getByRole('searchbox', { name: /Search companies by current name/i });
}

function getAiPanel(page: Page): Locator {
  return page.getByRole('region', { name: 'AI search suggestions' });
}

async function openApp(page: Page): Promise<void> {
  const statusResponse = page.waitForResponse((response) =>
    response.url().includes('/api/ai/status'),
  );
  await page.goto('/');
  await statusResponse;
}

async function submitQuery(page: Page, query: string): Promise<void> {
  const input = getSearchInput(page);
  await input.fill(query);
  await input.press('Enter');
}

async function reachNoResults(page: Page, query = 'zephyr'): Promise<void> {
  await submitQuery(page, query);
  await expect(
    page.getByRole('heading', { level: 3, name: `No companies matched “${query}”` }),
  ).toBeVisible();
}

test.describe('AI assistant availability', () => {
  test('hides AI and keeps core search working when the assistant is disabled', async ({
    page,
  }) => {
    const api = await setupApi(page, { aiEnabled: false });
    await openApp(page);

    await expect(page.getByRole('button', { name: /Improve my search with AI/i })).toHaveCount(0);

    await submitQuery(page, 'Juniper');
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Improve my search with AI/i })).toHaveCount(0);

    await submitQuery(page, 'zephyr');
    await expect(
      page.getByRole('heading', { level: 3, name: 'No companies matched “zephyr”' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Edit search' }).click();
    await expect(getSearchInput(page)).toBeFocused();

    expect(api.getAssistCalls()).toBe(0);
    expect(api.getSearchCalls()).toBe(2);
  });

  test('offers one secondary AI action beside the search form and never calls AI while typing', async ({
    page,
  }) => {
    const api = await setupApi(page, { aiEnabled: true });
    await openApp(page);

    const input = getSearchInput(page);
    await input.pressSequentially('Juniper', { delay: 20 });
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();

    const formButton = page
      .getByRole('search', { name: 'Company search' })
      .getByRole('button', { name: 'Improve my search with AI' });
    await expect(formButton).toBeVisible();
    await expect(formButton).toHaveAttribute('type', 'button');
    await expect(page.getByRole('button', { name: /Improve my search with AI/i })).toHaveCount(1);
    expect(api.getAssistCalls()).toBe(0);

    await input.pressSequentially(' Vale', { delay: 20 });
    await expect(page.getByRole('heading', { level: 2, name: '“Juniper Vale”' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    await expect(formButton).toBeEnabled();
    expect(api.getAssistCalls()).toBe(0);
  });
});

test.describe('AI suggestion flow', () => {
  test('shows unverified suggestions with the exact notice and retrieves records only after applying', async ({
    page,
  }) => {
    const gate = createDeferred<void>();
    const api = await setupApi(page, {
      aiEnabled: true,
      onAssist: async () => {
        await gate.promise;
        return {
          body: {
            success: true,
            suggestions: ['Juniper Vale', 'Harbor Lantern Works'],
            message: 'Try a shorter version of the name.',
          },
        };
      },
    });
    await openApp(page);
    await reachNoResults(page, 'zephyr');

    const noResultsHeading = page.getByRole('heading', {
      level: 3,
      name: 'No companies matched “zephyr”',
    });
    const trigger = page.getByRole('button', { name: 'Improve my search with AI' });
    await expect(trigger).toHaveCount(1);
    await expect(
      page
        .getByRole('search', { name: 'Company search' })
        .getByRole('button', { name: /Improve my search with AI/i }),
    ).toHaveCount(0);
    expect(api.getAssistCalls()).toBe(0);

    await trigger.click();

    const panel = getAiPanel(page);
    await expect(panel).toBeVisible();
    await expect(panel.getByText('Thinking of better ways to search…')).toBeVisible();
    await expect(panel.getByText(AI_NOTICE, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Finding better search ideas…' })).toBeDisabled();
    await expect(page.locator('article')).toHaveCount(0);
    await expect(noResultsHeading).toBeVisible();
    expect(api.getAssistCalls()).toBe(1);
    expect(api.getAssistQueries()).toEqual(['zephyr']);
    expect(api.getSearchCalls()).toBe(1);

    gate.resolve();

    const juniperSuggestion = panel.getByRole('button', { name: 'Run search for Juniper Vale' });
    await expect(juniperSuggestion).toBeVisible();
    await expect(
      panel.getByRole('button', { name: 'Run search for Harbor Lantern Works' }),
    ).toBeVisible();
    await expect(panel.getByText(/Unverified search ideas based on/)).toBeVisible();
    await expect(panel.getByText(AI_NOTICE, { exact: true })).toBeVisible();
    await expect(
      panel.getByText('Company records appear only if they exist in the company database.'),
    ).toBeVisible();
    await expect(page.locator('article')).toHaveCount(0);
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toHaveCount(0);
    await expect(noResultsHeading).toBeVisible();
    expect(api.getSearchCalls()).toBe(1);

    await juniperSuggestion.click();

    await expect(getAiPanel(page)).toHaveCount(0);
    await expect(getSearchInput(page)).toHaveValue('Juniper Vale');
    const resultsHeading = page.getByRole('heading', { level: 2, name: '“Juniper Vale”' });
    await expect(resultsHeading).toBeVisible();
    await expect(resultsHeading).toBeFocused();
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);
    await expect(page.getByText('Harbor Lantern Works')).toHaveCount(0);
    await expect(page).toHaveURL(/\/\?q=Juniper\+Vale$/);

    expect(api.getSearchQueries()).toEqual(['zephyr', 'Juniper Vale']);
    expect(api.getAssistCalls()).toBe(1);
    expect(api.getAssistQueries()).toEqual(['zephyr']);
  });

  test('shows a neutral note with the exact notice when AI returns no suggestions', async ({
    page,
  }) => {
    const api = await setupApi(page, {
      aiEnabled: true,
      onAssist: () => ({
        body: {
          success: true,
          suggestions: [],
          message: 'No useful search refinements were found. Try a company number or a shorter name.',
        },
      }),
    });
    await openApp(page);
    await reachNoResults(page);

    await page.getByRole('button', { name: 'Improve my search with AI' }).click();
    const panel = getAiPanel(page);
    await expect(
      panel.getByText(
        'No useful search refinements were found. Try a company number or a shorter name.',
      ),
    ).toBeVisible();
    await expect(panel.getByText(AI_NOTICE, { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: /Run search for/ })).toHaveCount(0);
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await expect(page.locator('article')).toHaveCount(0);
    expect(api.getSearchCalls()).toBe(1);
    expect(api.getAssistCalls()).toBe(1);
  });

  test('clears AI suggestions as soon as the query is edited without calling AI again', async ({
    page,
  }) => {
    const api = await setupApi(page, { aiEnabled: true });
    await openApp(page);
    await reachNoResults(page);

    await page.getByRole('button', { name: 'Improve my search with AI' }).click();
    const panel = getAiPanel(page);
    await expect(panel.getByRole('button', { name: 'Run search for Juniper Vale' })).toBeVisible();
    expect(api.getAssistCalls()).toBe(1);

    await getSearchInput(page).fill('zephyr marine');
    await expect(getAiPanel(page)).toHaveCount(0);
    expect(api.getAssistCalls()).toBe(1);

    await expect(
      page.getByRole('heading', { level: 3, name: 'No companies matched “zephyr marine”' }),
    ).toBeVisible();
    await expect(getAiPanel(page)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Improve my search with AI' }),
    ).toBeVisible();
    expect(api.getSearchQueries()).toEqual(['zephyr', 'zephyr marine']);
    expect(api.getAssistCalls()).toBe(1);
  });
});

test.describe('AI failure handling', () => {
  test('handles a rate limit without retry and returns focus to the trigger on dismiss', async ({
    page,
  }) => {
    const api = await setupApi(page, {
      aiEnabled: true,
      onAssist: () => ({
        status: 429,
        body: {
          success: false,
          error: {
            code: 'AI_RATE_LIMITED',
            message:
              'Too many AI requests from this connection. Please wait a minute or continue with a normal search.',
          },
        },
      }),
    });
    await openApp(page);
    await reachNoResults(page);

    await page.getByRole('button', { name: 'Improve my search with AI' }).click();
    const panel = getAiPanel(page);
    const alert = panel.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert.getByText('Too many AI requests for now')).toBeVisible();
    await expect(alert).toContainText('Too many AI requests from this connection.');
    await expect(alert.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(panel.getByText(AI_NOTICE, { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'No companies matched “zephyr”' }),
    ).toBeVisible();
    await expect(page.locator('article')).toHaveCount(0);
    expect(api.getAssistCalls()).toBe(1);
    expect(api.getSearchCalls()).toBe(1);

    await panel.getByRole('button', { name: 'Dismiss AI suggestions' }).click();
    await expect(getAiPanel(page)).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Improve my search with AI' }),
    ).toBeFocused();
    expect(api.getAssistCalls()).toBe(1);
  });

  test('recovers from an upstream AI failure using Try again without re-running search', async ({
    page,
  }) => {
    let calls = 0;
    const api = await setupApi(page, {
      aiEnabled: true,
      onAssist: () => {
        calls += 1;
        if (calls === 1) {
          return {
            status: 502,
            body: {
              success: false,
              error: {
                code: 'AI_UNAVAILABLE',
                message: 'AI suggestions are temporarily unavailable. You can still search normally.',
              },
            },
          };
        }
        return {
          body: {
            success: true,
            suggestions: ['Juniper Vale'],
            message: 'Try this refinement.',
          },
        };
      },
    });
    await openApp(page);
    await reachNoResults(page);

    await page.getByRole('button', { name: 'Improve my search with AI' }).click();
    const panel = getAiPanel(page);
    const alert = panel.getByRole('alert');
    await expect(alert.getByText('AI suggestions aren’t available right now')).toBeVisible();
    await expect(alert).toContainText('AI suggestions are temporarily unavailable.');
    await expect(panel.getByText(AI_NOTICE, { exact: true })).toBeVisible();
    expect(api.getAssistCalls()).toBe(1);

    await alert.getByRole('button', { name: 'Try again' }).click();

    await expect(
      panel.getByRole('button', { name: 'Run search for Juniper Vale' }),
    ).toBeVisible();
    await expect(panel.getByRole('alert')).toHaveCount(0);
    await expect(panel.getByText(AI_NOTICE, { exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'No companies matched “zephyr”' }),
    ).toBeVisible();
    expect(api.getAssistCalls()).toBe(2);
    expect(api.getSearchCalls()).toBe(1);
  });

  test('switches AI off gracefully after AI_DISABLED and keeps manual search usable', async ({
    page,
  }) => {
    const api = await setupApi(page, {
      aiEnabled: true,
      onAssist: () => ({
        status: 503,
        body: {
          success: false,
          error: { code: 'AI_DISABLED', message: 'AI search assistance is not enabled.' },
        },
      }),
    });
    await openApp(page);
    await reachNoResults(page);

    await page.getByRole('button', { name: 'Improve my search with AI' }).click();
    const panel = getAiPanel(page);
    const alert = panel.getByRole('alert');
    await expect(alert.getByText('AI suggestions are switched off')).toBeVisible();
    await expect(alert).toContainText(
      'AI search assistance isn’t available right now. You can still search normally.',
    );
    await expect(alert.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(panel.getByText(AI_NOTICE, { exact: true })).toBeVisible();

    await expect(page.getByRole('button', { name: /Improve my search with AI/i })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Dismiss AI suggestions' }).click();
    await expect(getAiPanel(page)).toHaveCount(0);
    await expect(getSearchInput(page)).toBeFocused();

    await submitQuery(page, 'Juniper');
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /Improve my search with AI/i })).toHaveCount(0);
    expect(api.getAssistCalls()).toBe(1);
    expect(api.getSearchCalls()).toBe(2);
  });
});
