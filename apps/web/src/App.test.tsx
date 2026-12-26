import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, type RequestControl } from './lib/api';
import {
  getSearchInput,
  renderApp,
  setQuery,
  setupApi,
  submitQuery,
} from './test/app-helpers';
import {
  ASTER_RESULT,
  BANYAN_RESULT,
  SYNTHETIC_FILTERS,
  createDeferred,
  makeCompanyDetail,
  makeEmptySearchResponse,
  makeSearchResponse,
} from './test/fixtures';
import type { CompanyDetail, SearchResponse } from './types/api';

describe('idle workspace', () => {
  it('renders the editorial hero, live examples, features and disclaimer without calling search or AI', async () => {
    const { searchSpy, assistSpy } = setupApi();
    renderApp();

    expect(
      screen.getByRole('heading', { level: 1, name: /Search companies by every name/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('search', { name: 'Company search' })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Every name it has used' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Spelling doesn’t have to be perfect' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Numbers settle duplicates' }),
    ).toBeInTheDocument();

    expect(
      await screen.findByRole('button', { name: /U00000DL2001PTC000001/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Aster & Birch$/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Banyan Leaf Foods Pvt Ltd/ })).toBeInTheDocument();
    expect(await screen.findByText('4 companies')).toBeInTheDocument();

    expect(
      screen.getByText(/Company details are shown as recorded in the supplied dataset/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Improve my search with AI/i })).not.toBeInTheDocument();
    expect(searchSpy).not.toHaveBeenCalled();
    expect(assistSpy).not.toHaveBeenCalled();
  });

  it('runs an example search immediately through the search API', async () => {
    const user = userEvent.setup();
    const { searchSpy } = setupApi({
      search: async (params) => makeSearchResponse([BANYAN_RESULT], { query: params.q }),
    });
    renderApp();

    const example = await screen.findByRole('button', { name: /Banyan Leaf Foods Pvt Ltd/ });
    await user.click(example);

    expect(getSearchInput()).toHaveValue('Banyan Leaf Foods Pvt Ltd');
    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(1));
    expect(searchSpy.mock.calls[0]![0]).toEqual({
      q: 'Banyan Leaf Foods Pvt Ltd',
      state: undefined,
      status: undefined,
      page: 1,
      limit: 10,
    });

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Banyan Leaf Foods Limited' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Try an example' })).not.toBeInTheDocument();
  });

  it('shows an example error state and recovers when Retry is pressed', async () => {
    const user = userEvent.setup();
    const { filtersSpy } = setupApi();
    filtersSpy.mockRejectedValueOnce(
      new ApiError('DATABASE_UNAVAILABLE', 'The company database is temporarily unavailable.'),
    );
    renderApp();

    expect(
      await screen.findByText(/Search examples are unavailable right now/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(
      await screen.findByRole('button', { name: /U00000DL2001PTC000001/ }),
    ).toBeInTheDocument();
    expect(filtersSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText('4 companies')).toBeInTheDocument();
  });
});

describe('searching, filters and pagination', () => {
  it('debounces typing so only the final query is searched, then renders ranked results', async () => {
    const { searchSpy } = setupApi({
      search: async (params) =>
        makeSearchResponse([ASTER_RESULT, BANYAN_RESULT], { query: params.q }),
    });
    renderApp({ debounceMs: 250 });

    setQuery('ast');
    setQuery('aster');
    expect(searchSpy).not.toHaveBeenCalled();

    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(searchSpy.mock.calls[0]![0]).toEqual({
      q: 'aster',
      state: undefined,
      status: undefined,
      page: 1,
      limit: 10,
    });

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Aster & Birch Advisory Private Limited' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 3, name: 'Banyan Leaf Foods Limited' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: '“aster”' })).toBeInTheDocument();
    expect(screen.getByText('Showing 1–2 of 2 companies')).toBeInTheDocument();
    expect(screen.getByText('Exact current name')).toBeInTheDocument();
    expect(screen.getByText(/Matched previous name/)).toBeInTheDocument();
    expect(screen.getByText('12 Apr 2001')).toBeInTheDocument();
    expect(screen.getByText('₹15,00,000')).toBeInTheDocument();
    expect(screen.getByText('₹2,50,00,000')).toBeInTheDocument();
    expect(screen.getAllByText('Previous name').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Amalgamated')).toBeInTheDocument();

    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get('q')).toBe('aster'),
    );
  });

  it('submits immediately when the Search button is activated during the debounce window', async () => {
    const { searchSpy } = setupApi();
    renderApp({ debounceMs: 1000 });

    setQuery('aster');
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));

    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(1));
    expect(searchSpy.mock.calls[0]![0]).toMatchObject({ q: 'aster', page: 1, limit: 10 });
  });

  it('paginates ranked results and resets to page one when filters change', async () => {
    const user = userEvent.setup();
    const { searchSpy } = setupApi({
      search: async (params) =>
        makeSearchResponse([ASTER_RESULT], {
          query: params.q,
          state: params.state ?? null,
          status: params.status ?? null,
          page: params.page,
          limit: params.limit,
          total: 25,
        }),
    });
    renderApp();

    submitQuery('aster');
    expect(await screen.findByText('Showing 1–10 of 25 companies')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'aster', page: 2 }),
        expect.anything(),
      ),
    );
    expect(await screen.findByText('Showing 11–20 of 25 companies')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page'),
    );
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get('page')).toBe('2'),
    );

    const stateSelect = screen.getByLabelText('Filter by state');
    await waitFor(() => expect(stateSelect).toBeEnabled());
    fireEvent.change(stateSelect, { target: { value: 'Delhi' } });
    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, state: 'Delhi', status: undefined }),
        expect.anything(),
      ),
    );
    expect(await screen.findByText('Showing 1–10 of 25 companies')).toBeInTheDocument();
    expect(screen.getByText('State: Delhi')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page'),
    );

    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'Active' } });
    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, state: 'Delhi', status: 'Active' }),
        expect.anything(),
      ),
    );
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get('status')).toBe('Active'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remove state filter Delhi' }));
    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, state: undefined, status: 'Active' }),
        expect.anything(),
      ),
    );
    expect(screen.queryByText('State: Delhi')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 1, state: undefined, status: undefined }),
        expect.anything(),
      ),
    );
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Filter by state')).toHaveValue('');
    expect(screen.getByLabelText('Filter by status')).toHaveValue('');
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('status')).toBeNull());
  });

  it('copies a company number and confirms it', async () => {
    setupApi();
    renderApp();
    submitQuery('aster');
    await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name });

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    fireEvent.click(
      screen.getByRole('button', { name: `Copy company number ${ASTER_RESULT.companyNumber}` }),
    );

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(ASTER_RESULT.companyNumber));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('restores a shareable search from the URL', async () => {
    const { searchSpy } = setupApi({
      search: async (params) =>
        makeSearchResponse([ASTER_RESULT], {
          query: params.q,
          state: params.state ?? null,
          status: params.status ?? null,
          page: params.page,
          limit: params.limit,
          total: 25,
        }),
    });
    renderApp({ url: '/?q=urlco&state=Delhi&status=Active&page=2' });

    expect(getSearchInput()).toHaveValue('urlco');
    await waitFor(() =>
      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          q: 'urlco',
          state: 'Delhi',
          status: 'Active',
          page: 2,
          limit: 10,
        }),
        expect.anything(),
      ),
    );
    expect(await screen.findByText('Showing 11–20 of 25 companies')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Filter by state')).toHaveValue('Delhi'));
    expect(screen.getByLabelText('Filter by status')).toHaveValue('Active');
  });

  it('recovers from a deep-linked page that is past the last page', async () => {
    const { searchSpy } = setupApi({
      search: async (params) =>
        makeSearchResponse([ASTER_RESULT], {
          query: params.q,
          page: params.page,
          limit: params.limit,
          total: 25,
        }),
    });
    renderApp({ url: '/?q=aster&page=99' });

    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'aster', page: 3 }),
        expect.anything(),
      ),
    );
    expect(await screen.findByText('Showing 21–25 of 25 companies')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 3' })).toHaveAttribute('aria-current', 'page');
  });
});

describe('loading, errors and stale responses', () => {
  it('shows a loading state, then an actionable error, and recovers on retry', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<SearchResponse>();
    const { searchSpy } = setupApi();
    searchSpy
      .mockReturnValueOnce(deferred.promise)
      .mockResolvedValueOnce(makeSearchResponse([ASTER_RESULT], { query: 'aster' }));
    renderApp();

    submitQuery('aster');
    expect(await screen.findByText('Searching companies…')).toBeInTheDocument();
    expect(screen.getByTestId('result-skeletons')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Searching…' })).toBeInTheDocument();

    await act(async () => {
      deferred.reject(
        new ApiError('DATABASE_UNAVAILABLE', 'The company database is temporarily unavailable.'),
      );
      await Promise.resolve();
    });

    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'The company database is temporarily unavailable',
      }),
    ).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Your search wasn’t lost — please try again in a moment.');

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name }),
    ).toBeInTheDocument();
    expect(searchSpy).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('result-skeletons')).not.toBeInTheDocument();
  });

  it.each([
    [
      'TIMEOUT',
      'The request took too long to complete. Please try again.',
      'That search took too long',
      /The company database didn’t respond in time/,
    ],
    [
      'NETWORK_ERROR',
      'We could not reach the company search service. Check your connection and try again.',
      'We couldn’t reach the company search',
      /Check your connection and try again/,
    ],
    [
      'RATE_LIMITED',
      'Too many requests. Please slow down and try again shortly.',
      'Too many searches in a row',
      /Please wait a moment before searching again/,
    ],
    [
      'INVALID_FILTER',
      'Unknown state filter.',
      'That filter isn’t available',
      /Clear the filters and try again/,
    ],
    [
      'INTERNAL_ERROR',
      'Something went wrong on our side. Please try again.',
      'We couldn’t complete that search',
      /Something went wrong on our side/,
    ],
  ])(
    'maps a %s failure to a specific, helpful error state',
    async (code, message, title, bodyPattern) => {
      const { searchSpy } = setupApi();
      searchSpy.mockRejectedValueOnce(new ApiError(code, message));
      renderApp();

      submitQuery('aster');
      expect(await screen.findByRole('heading', { level: 3, name: title })).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(bodyPattern);
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    },
  );

  it('helps the user edit the query from an error state', async () => {
    const { searchSpy } = setupApi();
    searchSpy.mockRejectedValueOnce(new ApiError('INTERNAL_ERROR', 'Something went wrong.'));
    renderApp();

    submitQuery('aster');
    const alert = await screen.findByRole('alert');
    fireEvent.click(within(alert).getByRole('button', { name: 'Edit search' }));
    expect(getSearchInput()).toHaveFocus();
  });

  it('aborts superseded requests and never lets a stale response overwrite newer results', async () => {
    const first = createDeferred<SearchResponse>();
    const second = createDeferred<SearchResponse>();
    const controls: Array<RequestControl | undefined> = [];
    const { searchSpy } = setupApi({
      search: (params, control) => {
        controls.push(control);
        return params.q === 'alpha' ? first.promise : second.promise;
      },
    });
    renderApp();

    setQuery('alpha');
    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(1));
    setQuery('beta');
    await waitFor(() => expect(searchSpy).toHaveBeenCalledTimes(2));

    expect(controls[0]?.signal?.aborted).toBe(true);
    expect(controls[1]?.signal?.aborted).toBe(false);

    await act(async () => {
      second.resolve(makeSearchResponse([BANYAN_RESULT], { query: 'beta' }));
      await Promise.resolve();
    });
    expect(
      await screen.findByRole('heading', { level: 3, name: BANYAN_RESULT.name }),
    ).toBeInTheDocument();

    await act(async () => {
      first.resolve(makeSearchResponse([ASTER_RESULT], { query: 'alpha' }));
      await Promise.resolve();
    });
    expect(
      screen.getByRole('heading', { level: 3, name: BANYAN_RESULT.name }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 3, name: ASTER_RESULT.name }),
    ).not.toBeInTheDocument();
  });
});

describe('query validation and no-results guidance', () => {
  it('keeps the search local for single-character queries', async () => {
    const { searchSpy } = setupApi();
    renderApp();

    setQuery('a');
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Keep typing to search' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Enter at least 2 letters or digits/)).toBeInTheDocument();
    expect(searchSpy).not.toHaveBeenCalled();
  });

  it('blocks queries longer than 200 characters with an alert and counter', async () => {
    const { searchSpy } = setupApi();
    renderApp();

    setQuery('a'.repeat(201));
    expect(
      await screen.findByRole('heading', { level: 3, name: 'That search is a little too long' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('201 characters entered · 200 character limit')).toBeInTheDocument();
    expect(screen.getByText(/201 \/ 200 characters/)).toBeInTheDocument();
    expect(getSearchInput()).toHaveAttribute('aria-invalid', 'true');
    expect(searchSpy).not.toHaveBeenCalled();
  });

  it('rejects symbol-only queries and explains what to enter', async () => {
    const { searchSpy } = setupApi();
    renderApp();

    setQuery('!!!');
    expect(
      await screen.findByRole('heading', { level: 3, name: 'Add a company name or number' }),
    ).toBeInTheDocument();
    expect(searchSpy).not.toHaveBeenCalled();
  });

  it('clearing the search returns to the idle workspace and resets the URL', async () => {
    setupApi({
      search: async (params) => makeSearchResponse([ASTER_RESULT], { query: params.q }),
    });
    renderApp();

    submitQuery('aster');
    await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name });
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get('q')).toBe('aster'),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: /Search companies by every name/i }),
    ).toBeInTheDocument();
    expect(getSearchInput()).toHaveValue('');
    expect(getSearchInput()).toHaveFocus();
    await waitFor(() => expect(window.location.search).toBe(''));
  });

  it('shows no-results guidance, keeps one AI action, and focuses the input on Edit search', async () => {
    const user = userEvent.setup();
    const { searchSpy, assistSpy } = setupApi({
      aiEnabled: true,
      search: async (params) =>
        makeEmptySearchResponse(params.q, {
          state: params.state ?? null,
          status: params.status ?? null,
        }),
    });
    renderApp();

    submitQuery('zzzz');
    expect(
      await screen.findByRole('heading', { level: 3, name: 'No companies matched “zzzz”' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/We couldn’t find a company in the database for that search/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Check the spelling/)).toBeInTheDocument();

    const aiButtons = await screen.findAllByRole('button', {
      name: /Improve my search with AI/i,
    });
    expect(aiButtons).toHaveLength(1);
    expect(assistSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Edit search' }));
    expect(getSearchInput()).toHaveFocus();
    expect(searchSpy).toHaveBeenCalledTimes(1);
  });

  it('keeps no-results guidance available with active filters and clears them', async () => {
    const { searchSpy } = setupApi({
      search: async (params) =>
        makeEmptySearchResponse(params.q, { state: params.state ?? null }),
    });
    renderApp();

    submitQuery('zzzz');
    await screen.findByRole('heading', { level: 3, name: 'No companies matched “zzzz”' });
    const stateSelect = screen.getByLabelText('Filter by state');
    await waitFor(() => expect(stateSelect).toBeEnabled());

    fireEvent.change(stateSelect, { target: { value: 'Delhi' } });
    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'zzzz', state: 'Delhi', page: 1 }),
        expect.anything(),
      ),
    );
    expect(
      await screen.findByText(/for that search with the selected filters/),
    ).toBeInTheDocument();
    const clearButtons = screen.getAllByRole('button', { name: 'Clear filters' });
    expect(clearButtons.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(clearButtons[0]!);
    await waitFor(() =>
      expect(searchSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ q: 'zzzz', state: undefined, page: 1 }),
        expect.anything(),
      ),
    );
    expect(screen.queryByText('State: Delhi')).not.toBeInTheDocument();
  });

  it('explains a legal-suffix-only query with tailored tips', async () => {
    const { searchSpy } = setupApi({
      search: async (params) =>
        makeEmptySearchResponse(params.q, { hint: 'LEGAL_SUFFIX_ONLY' }),
    });
    renderApp();

    submitQuery('private limited');
    expect(
      await screen.findByRole('heading', {
        level: 3,
        name: 'Add a distinctive word from the company name',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/shared legal endings/)).toBeInTheDocument();
    expect(screen.getByText(/Words like “Private Limited” and “Limited”/)).toBeInTheDocument();
    expect(screen.queryByText(/No companies matched/)).not.toBeInTheDocument();
    expect(searchSpy).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'private limited', page: 1, limit: 10 }),
      expect.anything(),
    );
  });
});

describe('company details dialog', () => {
  it('loads full details, traps focus, handles Escape and restores focus', async () => {
    const user = userEvent.setup();
    const detail = makeCompanyDetail({
      id: 2,
      companyNumber: BANYAN_RESULT.companyNumber,
      name: BANYAN_RESULT.name,
      state: 'Maharashtra',
      status: 'Amalgamated',
      incorporated: '2005-04-30',
      paidUpCapitalInr: 25_000_000,
      sourceRowNumber: 12,
      aliases: [{ name: 'Banyan Leaf Foods Pvt Ltd', type: 'former_name' }],
    });
    const deferred = createDeferred<CompanyDetail>();
    const { detailSpy } = setupApi({
      search: async (params) => makeSearchResponse([BANYAN_RESULT], { query: params.q }),
    });
    detailSpy.mockReturnValueOnce(deferred.promise);
    renderApp();

    submitQuery('banyan');
    const detailsButton = await screen.findByRole('button', { name: 'View details' });
    await user.click(detailsButton);

    const dialog = await screen.findByRole('dialog', { name: BANYAN_RESULT.name });
    expect(detailSpy).toHaveBeenCalledWith(2, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(within(dialog).getByText('Loading company details…')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Close company details' })).toHaveFocus();

    await act(async () => {
      deferred.resolve(detail);
      await Promise.resolve();
    });

    expect(await within(dialog).findByText(BANYAN_RESULT.companyNumber)).toBeInTheDocument();
    expect(within(dialog).getByText('State').nextElementSibling).toHaveTextContent('Maharashtra');
    expect(within(dialog).getByText('Status').nextElementSibling).toHaveTextContent('Amalgamated');
    expect(within(dialog).getByText('Incorporated').nextElementSibling).toHaveTextContent(
      '30 Apr 2005',
    );
    expect(within(dialog).getByText('Paid-up capital').nextElementSibling).toHaveTextContent(
      '₹2,50,00,000',
    );
    expect(
      within(dialog).getByRole('heading', { level: 3, name: 'Previous names' }),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('Banyan Leaf Foods Pvt Ltd')).toBeInTheDocument();
    expect(within(dialog).getByText(/Source row 12/)).toBeInTheDocument();

    for (let index = 0; index < 4; index += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(detailsButton).toHaveFocus();
  });

  it('shows an error inside the dialog and retries loading the record', async () => {
    const { detailSpy } = setupApi();
    detailSpy
      .mockRejectedValueOnce(new ApiError('NOT_FOUND', 'Company not found.'))
      .mockResolvedValueOnce(makeCompanyDetail());
    renderApp();

    submitQuery('aster');
    await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name });
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));

    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('We couldn’t load these details')).toBeInTheDocument();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Company not found.');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(await within(dialog).findByText(ASTER_RESULT.companyNumber)).toBeInTheDocument();
    expect(
      within(dialog).getByText('No previous names are recorded for this company.'),
    ).toBeInTheDocument();
    expect(detailSpy).toHaveBeenCalledTimes(2);
  });

  it('closes the dialog with its Close button and via overlay click', async () => {
    const user = userEvent.setup();
    setupApi();
    renderApp();

    submitQuery('aster');
    await screen.findByRole('heading', { level: 3, name: ASTER_RESULT.name });
    await user.click(screen.getByRole('button', { name: 'View details' }));

    let dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(ASTER_RESULT.companyNumber)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'View details' }));
    dialog = await screen.findByRole('dialog');
    fireEvent.mouseDown(dialog.parentElement!);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('sanity checks on synthetic fixtures', () => {
  it('keeps the filter fixture aligned with the result fixture states and statuses', () => {
    expect(SYNTHETIC_FILTERS.states.map((option) => option.value)).toContain(ASTER_RESULT.state);
    expect(SYNTHETIC_FILTERS.statuses.map((option) => option.value)).toContain(ASTER_RESULT.status);
  });
});
