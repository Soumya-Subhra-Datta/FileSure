import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ApiError } from './lib/api';
import { AI_SUGGESTION_NOTICE } from './lib/config';
import {
  getAiPanel,
  getSearchInput,
  renderApp,
  setQuery,
  setupApi,
  submitQuery,
  type SearchMock,
} from './test/app-helpers';
import {
  ASTER_RESULT,
  createDeferred,
  makeEmptySearchResponse,
  makeSearchResponse,
} from './test/fixtures';
import type { AiAssistResponse } from './types/api';

const searchUnlessAsterr: SearchMock = async (params) =>
  params.q === 'asterr'
    ? makeEmptySearchResponse(params.q)
    : makeSearchResponse([ASTER_RESULT], { query: params.q });

async function reachNoResults(): Promise<void> {
  submitQuery('asterr');
  await screen.findByRole('heading', { level: 3, name: 'No companies matched “asterr”' });
}

describe('AI availability and trigger rules', () => {
  it('hides the AI action when the assistant is disabled and keeps core search working', async () => {
    const { searchSpy, assistSpy, statusSpy } = setupApi({
      aiEnabled: false,
      search: searchUnlessAsterr,
    });
    renderApp();
    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));

    submitQuery('aster');
    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Improve my search with AI/i })).not.toBeInTheDocument();
    expect(assistSpy).not.toHaveBeenCalled();
    expect(searchSpy).toHaveBeenCalledTimes(1);
  });

  it('hides the AI action when the status check fails, without affecting search', async () => {
    const { searchSpy, assistSpy, statusSpy } = setupApi({
      aiEnabled: true,
      aiStatusError: true,
      search: searchUnlessAsterr,
    });
    renderApp();
    await waitFor(() => expect(statusSpy).toHaveBeenCalledTimes(1));

    submitQuery('aster');
    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Improve my search with AI/i })).not.toBeInTheDocument();
    expect(assistSpy).not.toHaveBeenCalled();
    expect(searchSpy).toHaveBeenCalledTimes(1);
  });

  it('shows the action only for eligible queries and never calls AI while typing', async () => {
    const { assistSpy, searchSpy, statusSpy } = setupApi({
      aiEnabled: true,
      search: searchUnlessAsterr,
    });
    renderApp({ debounceMs: 150 });
    await waitFor(() => expect(statusSpy).toHaveBeenCalled());

    setQuery('a');
    await screen.findByRole('heading', { level: 3, name: 'Keep typing to search' });
    expect(screen.queryByRole('button', { name: /Improve my search with AI/i })).not.toBeInTheDocument();

    setQuery('a'.repeat(201));
    await screen.findByRole('heading', { level: 3, name: 'That search is a little too long' });
    expect(screen.queryByRole('button', { name: /Improve my search with AI/i })).not.toBeInTheDocument();

    setQuery('as');
    setQuery('aste');
    setQuery('aster');
    expect(
      await screen.findByRole('button', { name: 'Improve my search with AI' }),
    ).toBeInTheDocument();
    expect(assistSpy).not.toHaveBeenCalled();

    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(assistSpy).not.toHaveBeenCalled();
    expect(searchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'aster', page: 1, limit: 10 }),
      expect.anything(),
    );
  });

  it('places the action next to the search form when results are shown, as a secondary control', async () => {
    const { assistSpy } = setupApi({
      aiEnabled: true,
      search: searchUnlessAsterr,
    });
    renderApp();

    submitQuery('aster');
    await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name });
    const form = screen.getByRole('search', { name: 'Company search' });
    const button = await within(form).findByRole('button', {
      name: 'Improve my search with AI',
    });

    expect(button).toHaveAttribute('type', 'button');
    expect(screen.getAllByRole('button', { name: /Improve my search with AI/i })).toHaveLength(1);
    expect(assistSpy).not.toHaveBeenCalled();
  });
});

describe('AI suggestion flow', () => {
  it('requests suggestions only on click, shows the exact notice, and shows records only after applying via search', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<AiAssistResponse>();
    const { searchSpy, assistSpy } = setupApi({
      aiEnabled: true,
      search: searchUnlessAsterr,
      assist: () => deferred.promise,
    });
    renderApp();
    await reachNoResults();

    const trigger = await screen.findByRole('button', {
      name: 'Improve my search with AI',
    });
    expect(assistSpy).not.toHaveBeenCalled();
    await user.click(trigger);

    expect(assistSpy).toHaveBeenCalledTimes(1);
    expect(assistSpy).toHaveBeenCalledWith(
      'asterr',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    const loadingPanel = getAiPanel();
    expect(within(loadingPanel).getByText('Thinking of better ways to search…')).toBeInTheDocument();
    expect(within(loadingPanel).getByText(AI_SUGGESTION_NOTICE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finding better search ideas…' })).toBeDisabled();
    expect(screen.queryByText(ASTER_RESULT.name)).not.toBeInTheDocument();
    expect(searchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      deferred.resolve({
        success: true,
        suggestions: ['Aster & Birch', 'Aster Birch Advisory'],
        message: 'Two ways to refine that search.',
      });
      await Promise.resolve();
    });

    const suggestionsPanel = getAiPanel();
    expect(within(suggestionsPanel).getByText(/Unverified search ideas based on/)).toBeInTheDocument();
    expect(within(suggestionsPanel).getByText(AI_SUGGESTION_NOTICE)).toBeInTheDocument();
    expect(
      within(suggestionsPanel).getByRole('button', { name: 'Run search for Aster & Birch' }),
    ).toBeInTheDocument();
    expect(
      within(suggestionsPanel).getByRole('button', { name: 'Run search for Aster Birch Advisory' }),
    ).toBeInTheDocument();
    expect(within(suggestionsPanel).getByText(/Company records appear only if they exist/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: ASTER_RESULT.name })).not.toBeInTheDocument();
    expect(searchSpy).toHaveBeenCalledTimes(1);

    await user.click(
      within(suggestionsPanel).getByRole('button', { name: 'Run search for Aster & Birch' }),
    );

    expect(
      screen.queryByRole('region', { name: 'AI search suggestions' }),
    ).not.toBeInTheDocument();
    expect(getSearchInput()).toHaveValue('Aster & Birch');
    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(2));
    expect(searchSpy.mock.calls[1]![0]).toEqual({
      q: 'Aster & Birch',
      state: undefined,
      status: undefined,
      page: 1,
      limit: 10,
    });

    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }),
    ).toBeInTheDocument();
    expect(assistSpy).toHaveBeenCalledTimes(1);
    const resultsHeading = screen.getByRole('heading', { level: 2, name: '“Aster & Birch”' });
    await waitFor(() => expect(resultsHeading).toHaveFocus());
    expect(new URLSearchParams(window.location.search).get('q')).toBe('Aster & Birch');
  });

  it('re-submits a suggestion identical to the committed query through the search API', async () => {
    let searchCount = 0;
    const { searchSpy } = setupApi({
      aiEnabled: true,
      search: async (params) => {
        searchCount += 1;
        return searchCount === 1
          ? makeEmptySearchResponse(params.q)
          : makeSearchResponse([ASTER_RESULT], { query: params.q });
      },
      assist: async () => ({
        success: true,
        suggestions: ['asterr'],
        message: 'Run that exact search again.',
      }),
    });
    renderApp();
    await reachNoResults();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Improve my search with AI' }),
    );
    const panel = getAiPanel();
    const suggestion = await within(panel).findByRole('button', { name: 'Run search for asterr' });
    fireEvent.click(suggestion);

    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(2));
    expect(searchSpy.mock.calls[1]![0]).toMatchObject({ q: 'asterr', page: 1, limit: 10 });
    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'AI search suggestions' }),
    ).not.toBeInTheDocument();
  });

  it('shows a neutral message with the exact notice when the assistant has no suggestions', async () => {
    setupApi({
      aiEnabled: true,
      search: searchUnlessAsterr,
      assist: async () => ({
        success: true,
        suggestions: [],
        message: 'No useful search refinements were found. Try a company number or a shorter name.',
      }),
    });
    renderApp();
    await reachNoResults();

    fireEvent.click(
      await screen.findByRole('button', { name: 'Improve my search with AI' }),
    );
    const panel = getAiPanel();
    expect(
      await within(panel).findByText(
        'No useful search refinements were found. Try a company number or a shorter name.',
      ),
    ).toBeInTheDocument();
    expect(within(panel).getByText(AI_SUGGESTION_NOTICE)).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: /Run search for/ })).not.toBeInTheDocument();
    expect(within(panel).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('dismisses suggestions back to the trigger and clears the panel when the query is edited', async () => {
    const user = userEvent.setup();
    const { assistSpy } = setupApi({
      aiEnabled: true,
      search: searchUnlessAsterr,
      assist: async () => ({
        success: true,
        suggestions: ['Aster & Birch'],
        message: 'Try this refinement.',
      }),
    });
    renderApp({ debounceMs: 300 });
    await reachNoResults();

    await user.click(await screen.findByRole('button', { name: 'Improve my search with AI' }));
    let panel = getAiPanel();
    await within(panel).findByRole('button', { name: 'Run search for Aster & Birch' });

    await user.click(within(panel).getByRole('button', { name: 'Dismiss AI suggestions' }));
    expect(
      screen.queryByRole('region', { name: 'AI search suggestions' }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Improve my search with AI' })).toHaveFocus(),
    );
    expect(assistSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Improve my search with AI' }));
    panel = getAiPanel();
    await within(panel).findByRole('button', { name: 'Run search for Aster & Birch' });
    expect(assistSpy).toHaveBeenCalledTimes(2);

    setQuery('Aster & Birch');
    expect(
      screen.queryByRole('region', { name: 'AI search suggestions' }),
    ).not.toBeInTheDocument();
    expect(assistSpy).toHaveBeenCalledTimes(2);

    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'AI search suggestions' }),
    ).not.toBeInTheDocument();
  });
});

describe('AI failure handling', () => {
  const errorCases: Array<{
    name: string;
    error: ApiError;
    title: string;
    body: RegExp;
    canRetry: boolean;
  }> = [
    {
      name: 'rate limit (429)',
      error: new ApiError(
        'AI_RATE_LIMITED',
        'Too many AI requests from this connection. Please wait a minute or continue with a normal search.',
        429,
      ),
      title: 'Too many AI requests for now',
      body: /Too many AI requests from this connection/,
      canRetry: false,
    },
    {
      name: 'generic 429',
      error: new ApiError(
        'RATE_LIMITED',
        'Too many requests. Please wait a moment and try again.',
        429,
      ),
      title: 'Too many AI requests for now',
      body: /Too many requests/,
      canRetry: false,
    },
    {
      name: 'provider outage (503)',
      error: new ApiError(
        'AI_UNAVAILABLE',
        'AI suggestions are temporarily unavailable. You can still search normally.',
        503,
      ),
      title: 'AI suggestions aren’t available right now',
      body: /temporarily unavailable/,
      canRetry: true,
    },
    {
      name: 'invalid model output',
      error: new ApiError(
        'AI_INVALID_RESPONSE',
        'The AI assistant returned an unusable response.',
        502,
      ),
      title: 'The AI assistant sent an unusable reply',
      body: /unusable response/,
      canRetry: true,
    },
    {
      name: 'client timeout',
      error: new ApiError('TIMEOUT', 'The request took too long to complete. Please try again.'),
      title: 'The AI assistant took too long',
      body: /took too long to respond/,
      canRetry: true,
    },
    {
      name: 'network failure',
      error: new ApiError('NETWORK_ERROR', 'Network unavailable.'),
      title: 'Couldn’t reach the AI assistant',
      body: /keep refining your search manually/,
      canRetry: true,
    },
  ];

  it.each(errorCases)(
    'handles $name gracefully with the exact notice and unaffected search results',
    async ({ error, title, body, canRetry }) => {
      const { assistSpy } = setupApi({
        aiEnabled: true,
        search: searchUnlessAsterr,
        assist: async () => {
          throw error;
        },
      });
      renderApp();
      await reachNoResults();

      fireEvent.click(
        await screen.findByRole('button', { name: 'Improve my search with AI' }),
      );
      const panel = getAiPanel();
      const alert = await within(panel).findByRole('alert');

      expect(within(alert).getByText(title)).toBeInTheDocument();
      expect(alert).toHaveTextContent(body);
      expect(within(panel).getByText(AI_SUGGESTION_NOTICE)).toBeInTheDocument();
      if (canRetry) {
        expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
      } else {
        expect(within(alert).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
      }
      expect(assistSpy).toHaveBeenCalledTimes(1);
      expect(
        screen.getByRole('heading', { level: 3, name: 'No companies matched “asterr”' }),
      ).toBeInTheDocument();
    },
  );

  it('retries a failed AI request from the panel and recovers without touching search', async () => {
    const user = userEvent.setup();
    const { assistSpy, searchSpy } = setupApi({
      aiEnabled: true,
      search: searchUnlessAsterr,
    });
    assistSpy
      .mockRejectedValueOnce(
        new ApiError(
          'AI_UNAVAILABLE',
          'AI suggestions are temporarily unavailable. You can still search normally.',
          503,
        ),
      )
      .mockResolvedValueOnce({
        success: true,
        suggestions: ['Aster & Birch'],
        message: 'Try this refinement.',
      });
    renderApp();
    await reachNoResults();

    await user.click(await screen.findByRole('button', { name: 'Improve my search with AI' }));
    let panel = getAiPanel();
    const alert = await within(panel).findByRole('alert');
    expect(alert).toHaveTextContent('AI suggestions are temporarily unavailable. You can still search normally.');

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    panel = getAiPanel();
    expect(
      await within(panel).findByRole('button', { name: 'Run search for Aster & Birch' }),
    ).toBeInTheDocument();
    expect(within(panel).getByText(AI_SUGGESTION_NOTICE)).toBeInTheDocument();
    expect(assistSpy).toHaveBeenCalledTimes(2);
    expect(assistSpy).toHaveBeenNthCalledWith(
      1,
      'asterr',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(assistSpy).toHaveBeenNthCalledWith(
      2,
      'asterr',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(searchSpy).toHaveBeenCalledTimes(1);
  });

  it('turns the assistant off gracefully when the API reports it is disabled', async () => {
    const { assistSpy, searchSpy } = setupApi({
      aiEnabled: true,
      search: searchUnlessAsterr,
    });
    assistSpy.mockRejectedValueOnce(
      new ApiError('AI_DISABLED', 'AI search assistance is not enabled.', 503),
    );
    renderApp();
    await reachNoResults();

    fireEvent.click(await screen.findByRole('button', { name: 'Improve my search with AI' }));
    const panel = getAiPanel();
    const alert = await within(panel).findByRole('alert');

    expect(within(alert).getByText('AI suggestions are switched off')).toBeInTheDocument();
    expect(alert).toHaveTextContent(
      'AI search assistance isn’t available right now. You can still search normally.',
    );
    expect(within(alert).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(within(panel).getByText(AI_SUGGESTION_NOTICE)).toBeInTheDocument();

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /Improve my search with AI/i }),
      ).not.toBeInTheDocument(),
    );

    fireEvent.click(within(panel).getByRole('button', { name: 'Dismiss AI suggestions' }));
    expect(
      screen.queryByRole('region', { name: 'AI search suggestions' }),
    ).not.toBeInTheDocument();
    expect(getSearchInput()).toHaveFocus();

    submitQuery('aster');
    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }),
    ).toBeInTheDocument();
    expect(searchSpy).toHaveBeenCalledTimes(2);
    expect(assistSpy).toHaveBeenCalledTimes(1);
  });
});
