import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  JUNIPER_RESULT,
  KESTREL_RESULT,
  defaultSearch,
  makeSearchPayload,
  setupApi,
  type SearchParams,
  type SearchResultItem,
} from './helpers';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

function getSearchInput(page: Page): Locator {
  return page.getByRole('searchbox', { name: /Search companies by current name/i });
}

async function submitQuery(page: Page, query: string): Promise<void> {
  const input = getSearchInput(page);
  await input.fill(query);
  await input.press('Enter');
}

function makeLarkspurItems(startIndex: number, count: number): SearchResultItem[] {
  return Array.from({ length: count }, (_, index) => {
    const position = startIndex + index + 1;
    return {
      id: 500 + position,
      companyNumber: `U00000DL2021PTC0${10000 + position}`,
      name: `Larkspur Works ${String(position).padStart(2, '0')} Private Limited`,
      previousNames: [],
      state: 'Delhi',
      status: 'Active',
      incorporated: '2021-06-15',
      paidUpCapitalInr: 1_500_000,
      match: {
        type: 'current_name_partial',
        label: 'Partial current name',
        field: 'name',
        score: 74,
        matchedValue: 'Larkspur Works',
      },
    };
  });
}

const FILTERS_FALLBACK = {
  states: [{ value: 'Delhi', count: 1 }],
  statuses: [{ value: 'Active', count: 1 }],
  totalCompanies: 1,
  examples: [{ label: 'Current name', query: 'Juniper Vale', kind: 'current_name' }],
};

test.describe('idle workspace and live examples', () => {
  test('shows the hero, examples, features and disclaimer without search or AI calls', async ({
    page,
  }) => {
    const api = await setupApi(page, { aiEnabled: true });
    await page.goto('/');

    await expect(
      page.getByRole('heading', { level: 1, name: /Search companies by every name/i }),
    ).toBeVisible();
    await expect(page.getByRole('search', { name: 'Company search' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Every name it has used' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Spelling doesn’t have to be perfect' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Numbers settle duplicates' }),
    ).toBeVisible();

    await expect(page.getByRole('button', { name: /U00000DL2016PTC000101/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Current name Juniper Vale' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Previous name Kestrel Pine Weaves Pvt Ltd' }),
    ).toBeVisible();
    await expect(page.getByText('3 companies')).toBeVisible();

    const footer = page.getByRole('contentinfo');
    await expect(
      footer.getByText(/Company details are shown as recorded in the supplied dataset/),
    ).toBeVisible();
    await expect(
      footer.getByText(/AI suggestions are unverified search ideas only — never company records/),
    ).toBeVisible();

    await expect(page.getByRole('button', { name: /Improve my search with AI/i })).toHaveCount(0);
    expect(api.getSearchCalls()).toBe(0);
    expect(api.getAssistCalls()).toBe(0);
  });

  test('runs an example search, copies the company number and opens full details', async ({
    page,
  }) => {
    const api = await setupApi(page);
    await page.goto('/');

    await page.getByRole('button', { name: 'Current name Juniper Vale' }).click();

    await expect(getSearchInput(page)).toHaveValue('Juniper Vale');
    await expect(page.getByRole('heading', { level: 2, name: '“Juniper Vale”' })).toBeVisible();
    await expect(page.getByText('Showing 1–1 of 1 company')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    await expect(page.getByText('Exact current name')).toBeVisible();
    await expect(page.getByText('18 Apr 2016')).toBeVisible();
    await expect(page.getByText('₹25,00,000')).toBeVisible();
    expect(api.getSearchCalls()).toBe(1);

    const copyButton = page.getByRole('button', {
      name: `Copy company number ${JUNIPER_RESULT.companyNumber}`,
    });
    await copyButton.click();
    await expect(copyButton).toContainText('Copied');
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText).toBe(JUNIPER_RESULT.companyNumber);

    const detailsButton = page.getByRole('button', { name: 'View details' });
    await detailsButton.click();

    const dialog = page.getByRole('dialog', { name: JUNIPER_RESULT.name });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Close company details' })).toBeFocused();
    await expect(dialog.getByText(JUNIPER_RESULT.companyNumber)).toBeVisible();

    const valueFor = (label: string): Locator =>
      dialog.locator('dt', { hasText: label }).locator('xpath=following-sibling::dd[1]');
    await expect(valueFor('State')).toHaveText('Delhi');
    await expect(valueFor('Status')).toHaveText('Active');
    await expect(valueFor('Incorporated')).toHaveText('18 Apr 2016');
    await expect(valueFor('Paid-up capital')).toHaveText('₹25,00,000');
    await expect(
      dialog.getByText('No previous names are recorded for this company.'),
    ).toBeVisible();
    await expect(dialog.getByText(/Source row 9/)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(detailsButton).toBeFocused();
  });

  test('keeps example guidance usable and retries when the examples request fails first', async ({
    page,
  }) => {
    let attempts = 0;
    await setupApi(page, {
      onFilters: () => {
        attempts += 1;
        if (attempts === 1) {
          return {
            status: 503,
            body: {
              success: false,
              error: {
                code: 'DATABASE_UNAVAILABLE',
                message: 'The company database is temporarily unavailable.',
              },
            },
          };
        }
        return { body: { data: FILTERS_FALLBACK } };
      },
    });
    await page.goto('/');

    await expect(page.getByText(/Search examples are unavailable right now/)).toBeVisible();
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('button', { name: 'Current name Juniper Vale' })).toBeVisible();
    expect(attempts).toBe(2);
  });
});

test.describe('searching and ranking', () => {
  test('coalesces rapid typing into a single debounced search', async ({ page }) => {
    const api = await setupApi(page);
    await page.goto('/');

    const input = getSearchInput(page);
    await input.fill('Jun');
    await input.fill('Juniper');
    await input.fill('Juniper Vale');

    await expect(page.getByRole('heading', { level: 2, name: '“Juniper Vale”' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    expect(api.getSearchCalls()).toBe(1);
    expect(api.getSearchQueries()).toEqual(['Juniper Vale']);

    await page.waitForTimeout(500);
    expect(api.getSearchCalls()).toBe(1);
  });

  test('finds a company by a previous name and by a partial company number', async ({ page }) => {
    const api = await setupApi(page, {
      onSearch: (params) => {
        if (/^\d+$/.test(params.q)) {
          return {
            body: makeSearchPayload(
              [
                {
                  ...KESTREL_RESULT,
                  match: {
                    type: 'company_number_exact',
                    label: 'Exact company number',
                    field: 'company_number',
                    score: 100,
                    matchedValue: KESTREL_RESULT.companyNumber,
                  },
                },
              ],
              params,
            ),
          };
        }
        return { body: defaultSearch(params) };
      },
    });
    await page.goto('/');

    await submitQuery(page, 'Kestrel Pine Weaves Pvt Ltd');
    await expect(page.getByRole('heading', { level: 2, name: '“Kestrel Pine Weaves Pvt Ltd”' })).toBeVisible();
    const previousNameCard = page.locator('article').first();
    await expect(
      previousNameCard.getByRole('heading', { level: 3, name: KESTREL_RESULT.name }),
    ).toBeVisible();
    await expect(
      previousNameCard.getByText('Matched previous name: Kestrel Pine Weaves Pvt Ltd'),
    ).toBeVisible();
    await expect(
      previousNameCard.getByText('Kestrel Pine Weaves Pvt Ltd', { exact: true }),
    ).toBeVisible();
    await expect(previousNameCard.getByText('Amalgamated')).toBeVisible();

    await submitQuery(page, '000102');
    await expect(page.getByRole('heading', { level: 2, name: '“000102”' })).toBeVisible();
    const numberCard = page.locator('article').first();
    await expect(
      numberCard.getByRole('heading', { level: 3, name: KESTREL_RESULT.name }),
    ).toBeVisible();
    await expect(numberCard.getByText('Exact company number')).toBeVisible();
    await expect(numberCard.getByText(KESTREL_RESULT.companyNumber)).toBeVisible();
    await expect(page.locator('article')).toHaveCount(1);
    expect(api.getSearchCalls()).toBe(2);
  });

  test('shows a fuzzy match badge from the API for a misspelled query', async ({ page }) => {
    const api = await setupApi(page, {
      onSearch: (params) => ({
        body: makeSearchPayload(
          [
            {
              ...JUNIPER_RESULT,
              match: {
                type: 'current_name_fuzzy',
                label: 'Close spelling match',
                field: 'name',
                score: 58,
                matchedValue: JUNIPER_RESULT.name,
              },
            },
          ],
          params,
        ),
      }),
    });
    await page.goto('/');

    await submitQuery(page, 'Juniper Vle');
    await expect(page.getByRole('heading', { level: 2, name: '“Juniper Vle”' })).toBeVisible();
    await expect(page.getByText('Close spelling match')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    expect(api.getSearchQueries()).toEqual(['Juniper Vle']);
  });
});

test.describe('filters, pagination and shareable URLs', () => {
  test('paginates ranked results, resets to page one on filter changes and restores from the URL', async ({
    page,
  }) => {
    const api = await setupApi(page, {
      onSearch: (params) => {
        const total = params.state === '' ? 25 : 12;
        const start = (params.page - 1) * params.limit;
        const count = Math.max(0, Math.min(params.limit, total - start));
        return { body: makeSearchPayload(makeLarkspurItems(start, count), params, total) };
      },
    });
    await page.goto('/');

    await submitQuery(page, 'Larkspur');
    await expect(page.getByText('Showing 1–10 of 25 companies')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Larkspur Works 01 Private Limited' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page).toHaveURL(/\/\?q=Larkspur$/);

    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByText('Showing 11–20 of 25 companies')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Larkspur Works 11 Private Limited' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Page 2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page).toHaveURL(/\/\?q=Larkspur&page=2$/);

    const stateSelect = page.getByLabel('Filter by state');
    await expect(stateSelect).toBeEnabled();
    await stateSelect.selectOption('Maharashtra');
    await expect(page.getByText('Showing 1–10 of 12 companies')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByText('State: Maharashtra')).toBeVisible();
    await expect(page).toHaveURL(/\/\?q=Larkspur&state=Maharashtra$/);

    await page.getByLabel('Filter by status').selectOption('Active');
    await expect(page.getByText('Status: Active')).toBeVisible();
    await expect(page).toHaveURL(/\/\?q=Larkspur&state=Maharashtra&status=Active$/);
    await expect(page.getByText('Showing 1–10 of 12 companies')).toBeVisible();

    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByText('Showing 11–12 of 12 companies')).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Larkspur Works 12 Private Limited' }),
    ).toBeVisible();
    await expect(page).toHaveURL(
      /\/\?q=Larkspur&state=Maharashtra&status=Active&page=2$/,
    );

    await page.getByRole('button', { name: 'Remove status filter Active' }).click();
    await expect(page.getByText('Showing 1–10 of 12 companies')).toBeVisible();
    await expect(page.getByLabel('Filter by status')).toHaveValue('');
    await expect(page.getByRole('button', { name: 'Page 1' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page).toHaveURL(/\/\?q=Larkspur&state=Maharashtra$/);

    await page.reload();
    await expect(getSearchInput(page)).toHaveValue('Larkspur');
    await expect(page.getByText('Showing 1–10 of 12 companies')).toBeVisible();
    await expect(page.getByLabel('Filter by state')).toHaveValue('Maharashtra');
    await expect(page.getByLabel('Filter by status')).toHaveValue('');

    await page.goto('/?q=Larkspur&state=Maharashtra&page=2');
    await expect(getSearchInput(page)).toHaveValue('Larkspur');
    await expect(page.getByText('Showing 11–12 of 12 companies')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Page 2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByLabel('Filter by state')).toHaveValue('Maharashtra');
    expect(api.getSearchCalls()).toBeGreaterThanOrEqual(8);
  });
});

test.describe('states, validation and errors', () => {
  test('validates short, overlong and symbol-only queries locally without searching', async ({
    page,
  }) => {
    const api = await setupApi(page);
    await page.goto('/');

    const input = getSearchInput(page);
    await input.fill('a');
    await expect(
      page.getByRole('heading', { level: 3, name: 'Keep typing to search' }),
    ).toBeVisible();
    expect(api.getSearchCalls()).toBe(0);

    await input.fill('a'.repeat(201));
    await expect(
      page.getByRole('heading', { level: 3, name: 'That search is a little too long' }),
    ).toBeVisible();
    await expect(page.getByRole('alert')).toContainText(
      '201 characters entered · 200 character limit',
    );
    await expect(page.getByText('201 / 200 characters — shorten the search to continue')).toBeVisible();
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(api.getSearchCalls()).toBe(0);

    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: /Search companies by every name/i }),
    ).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
    await expect(page).toHaveURL(/\/$/);

    await input.fill('!!!');
    await expect(
      page.getByRole('heading', { level: 3, name: 'Add a company name or number' }),
    ).toBeVisible();
    expect(api.getSearchCalls()).toBe(0);
  });

  test('shows no-results guidance, suffix-only tips and returns focus to the search input', async ({
    page,
  }) => {
    await setupApi(page, {
      onSearch: (params: SearchParams) =>
        params.q === 'private limited'
          ? { body: makeSearchPayload([], params, 0, 'LEGAL_SUFFIX_ONLY') }
          : { body: defaultSearch(params) },
    });
    await page.goto('/');

    await submitQuery(page, 'zephyr');
    await expect(
      page.getByRole('heading', { level: 3, name: 'No companies matched “zephyr”' }),
    ).toBeVisible();
    await expect(
      page.getByText('Check the spelling — or try just the distinctive part of the name.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Edit search' }).click();
    await expect(getSearchInput(page)).toBeFocused();

    await submitQuery(page, 'private limited');
    await expect(
      page.getByRole('heading', { level: 3, name: 'Add a distinctive word from the company name' }),
    ).toBeVisible();
    await expect(page.getByText(/shared legal endings/)).toBeVisible();
    await expect(page.getByText(/No companies matched/)).toHaveCount(0);
  });

  test('shows loading skeletons, surfaces a search error and recovers on retry', async ({
    page,
  }) => {
    let searches = 0;
    const api = await setupApi(page, {
      searchDelayMs: 700,
      onSearch: (params) => {
        searches += 1;
        if (searches === 1) {
          return {
            status: 503,
            body: {
              success: false,
              error: {
                code: 'DATABASE_UNAVAILABLE',
                message: 'The company database is temporarily unavailable.',
              },
            },
          };
        }
        return { body: defaultSearch(params) };
      },
    });
    await page.goto('/');

    await submitQuery(page, 'Juniper');
    await expect(page.getByText('Searching companies…')).toBeVisible();
    await expect(page.getByTestId('result-skeletons')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Searching…' })).toBeVisible();

    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    await expect(
      alert.getByRole('heading', {
        level: 3,
        name: 'The company database is temporarily unavailable',
      }),
    ).toBeVisible();
    await expect(alert).toContainText(
      'Your search wasn’t lost — please try again in a moment.',
    );
    await expect(page.getByTestId('result-skeletons')).toHaveCount(0);

    await alert.getByRole('button', { name: 'Edit search' }).click();
    await expect(getSearchInput(page)).toBeFocused();

    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(api.getSearchCalls()).toBe(2);
  });
});

test.describe('mobile layout', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('has no horizontal overflow and keeps search and details usable on a phone viewport', async ({
    page,
  }) => {
    await setupApi(page);
    await page.goto('/');

    await expect(
      page.getByRole('heading', { level: 1, name: /Search companies by every name/i }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Current name Juniper Vale' })).toBeVisible();

    const horizontalOverflow = async (): Promise<number> =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

    expect(await horizontalOverflow()).toBeLessThanOrEqual(0);

    await submitQuery(page, 'Juniper');
    await expect(
      page.getByRole('heading', { level: 3, name: JUNIPER_RESULT.name }),
    ).toBeVisible();
    expect(await horizontalOverflow()).toBeLessThanOrEqual(0);

    await page.getByRole('button', { name: 'View details' }).click();
    const dialog = page.getByRole('dialog', { name: JUNIPER_RESULT.name });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(JUNIPER_RESULT.companyNumber)).toBeVisible();

    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.width).toBeLessThanOrEqual(390);

    await dialog.getByRole('button', { name: 'Close company details' }).click();
    await expect(dialog).toHaveCount(0);
  });
});
