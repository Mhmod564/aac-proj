import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { randomBytes, randomUUID } from 'node:crypto'

const account = () => ({
  username: 'ui_' + randomUUID().replaceAll('-', ''),
  password: randomBytes(20).toString('hex'),
  recoveryCode: randomBytes(32).toString('base64url'),
})
const origin = 'http://localhost:5187'
const headers = { Origin: origin, 'X-AAC-Request': '1' }
async function createSession(page: Page, role = 'AAC_USER') {
  const { username, password, recoveryCode } = account()
  expect(
    (
      await page.request.post('/api/v1/auth/register', {
        headers,
        data: { username, password, recoveryCode, role },
      })
    ).status(),
  ).toBe(204)
  expect(
    (await page.request.post('/api/v1/auth/login', { headers, data: { username, password } })).status(),
  ).toBe(204)
  return (await (await page.request.get('/api/v1/users/me')).json()).id as string
}
async function open(page: Page, path: string) {
  await page.goto('/#/' + path)
}
async function axe(page: Page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }))).toEqual([])
}

test('dashboard, keyboard navigation and phone layout', async ({ page }, info) => {
  await open(page, 'home')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What would you like to say?')
  await expect(page.locator('.collection img')).toHaveCount(6)
  expect(
    await page
      .locator('.page img')
      .evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
  ).toBe(true)
  await page.keyboard.press('Tab')
  await expect(page.getByText('Skip to content')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('main')).toBeFocused()
  await axe(page)
  await page.locator('main').evaluate((el) => el.blur())
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: info.outputPath('home-desktop.png') })
  await page.setViewportSize({ width: 768, height: 1024 })
  await axe(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByRole('button', { name: 'Menu' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('home-mobile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('navigation').getByRole('link', { name: 'Vocabulary' }).click()
  await expect(page.locator('.word-card')).toHaveCount(10)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('guest composition, undo, language fallback, RTL and physical positions', async ({ page }) => {
  await open(page, 'board')
  const grid = page.getByTestId('physical-grid')
  await expect(grid.getByRole('button')).toHaveCount(3)
  for (const word of ['Yes', 'No']) await grid.getByRole('button', { name: word, exact: true }).click()
  await expect(page.locator('.sentence')).toHaveText('Yes No')
  await page.getByRole('button', { name: 'Remove last' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.sentence')).toHaveText('Yes No')
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await page.getByRole('button', { name: 'Board language and size' }).click()
  for (const [locale, first, appLabel, wordsLabel] of [
    ['ar', 'نعم', 'App language', 'لغة المفردات'],
    ['he', 'כן', 'لغة التطبيق', 'שפת המילים'],
  ]) {
    await page.getByLabel(appLabel, { exact: true }).selectOption(locale)
    await page.getByRole('combobox', { name: wordsLabel, exact: true }).selectOption(locale)
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(grid.getByRole('button').first()).toHaveText(first)
    const x = await grid
      .getByRole('button')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().x))
    expect(x[0]).toBeLessThan(x[1])
    expect(x[1]).toBeLessThan(x[2])
  }
  await expect(grid.locator('img')).toHaveCount(0)
  await axe(page)
})
test('API error and retry, descriptor failure and disclosed translation fallback', async ({ page }) => {
  const path = '**/api/v1/public/starter-boards/basics?*'
  await page.route(path, (r) => r.fulfill({ status: 503, body: '{}' }))
  await open(page, 'board')
  await expect(page.getByRole('alert')).toContainText('Could not connect')
  await page.unroute(path)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByTestId('physical-grid').getByRole('button')).toHaveCount(3)
  const id = randomUUID()
  await page.route('**/api/v1/public/vocabulary?*', (r) =>
    r.fulfill({
      json: {
        nextOffset: null,
        items: [
          {
            id,
            kind: 'CORE',
            requestedLocale: 'ar',
            resolvedLocale: 'en',
            label: 'Test word',
            spokenText: 'test',
            pictogram: { id },
          },
        ],
      },
    }),
  )
  await page.route('**/pictograms/*/asset?*', (r) =>
    r.fulfill({
      json: {
        imageUrl: '/api/v1/public/pictograms/' + id + '/image',
        sourceUrl: null,
        licenseUrl: null,
        attribution: 'Synthetic test artwork',
      },
    }),
  )
  await page.route('**/pictograms/*/image', (r) => r.fulfill({ status: 404 }))
  await open(page, 'vocabulary')
  await expect(page.locator('.word-card')).toContainText('Translation · English')
  await expect(page.locator('.word-card img')).toHaveCount(0)
  await page.getByRole('button', { name: /^Test word.*Translation/ }).click()
  await page.getByRole('link', { name: 'Your sentence (1)' }).click()
  await expect(page.locator('.sentence')).toHaveText('Test word')
})

test('register, recovery code, cookie login, explicit saves, refresh and cross-tab logout', async ({
  page,
  context,
}) => {
  const user = account()
  await open(page, 'account')
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await expect(page.locator('.secret')).toHaveText(/^[\w-]{43}$/)
  await page.getByLabel(/^Username/).fill(user.username)
  await page.getByLabel(/^Password/).fill(user.password)
  await page.getByLabel('I saved my code').check()
  await page.locator('form').getByRole('button', { name: 'Register' }).click()
  await expect(page.locator('h1')).toHaveText('Sign in')
  await page.getByLabel('Username', { exact: true }).fill(user.username)
  await page.getByLabel('Password', { exact: true }).fill(user.password)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('h1')).toHaveText('What would you like to say?')
  await open(page, 'keyboard')
  await page.getByLabel('Message', { exact: true }).fill('An explicitly saved test phrase')
  await page.getByRole('button', { name: 'Save phrase' }).click()
  await expect(page.getByRole('button', { name: 'An explicitly saved test phrase' })).toBeVisible()
  await open(page, 'vocabulary')
  const card = page
    .locator('.word-card')
    .filter({ has: page.getByRole('button', { name: 'Help', exact: true }) })
  await card.getByRole('button', { name: 'Add favorite' }).click()
  await expect(page.locator('.toast')).toHaveText('Saved')
  await context.clearCookies({ name: '__Host-aac-access' })
  await open(page, 'favorites')
  await expect(page.locator('.row-item').filter({ hasText: 'Help' })).toBeVisible()
  const row = page.locator('.row-item').filter({ hasText: 'Help' })
  await row.getByRole('spinbutton').fill('8')
  await row.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(row.getByRole('spinbutton')).toHaveValue('8')
  await row.getByRole('button', { name: 'Delete' }).click()
  await expect(row).toHaveCount(0)
  await expect(
    page.locator('.row-item').filter({ hasText: 'An explicitly saved test phrase' }),
  ).toBeVisible()
  const other = await context.newPage()
  await open(other, 'favorites')
  await expect(other.locator('.row-item')).toHaveCount(1)
  await open(page, 'account')
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(other.locator('.row-item')).toHaveCount(0)
  expect((await page.request.get('/api/v1/users/me')).status()).toBe(401)
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual([])
})

test('board editor handles stale revisions and uncertain duplicate operations', async ({ page }) => {
  const owner = await createSession(page)
  await open(page, 'boards')
  await page.getByLabel('Board title').fill('Editor test')
  await page.getByRole('button', { name: 'Copy starter' }).click()
  await expect(page.getByRole('heading', { name: 'Editor test' })).toBeVisible()
  const id = page.url().split('/').at(-1),
    path = '/api/v1/subjects/' + owner + '/boards/' + id
  const before = await (await page.request.get(path)).json()
  expect(
    (
      await page.request.patch(path, {
        headers,
        data: { revision: before.revision, changes: { title: 'Concurrent title' } },
      })
    ).status(),
  ).toBe(200)
  await page.getByLabel('Board title').fill('My review')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('board changed')
  await page.getByRole('button', { name: 'Reapply' }).click()
  await expect(page.getByRole('heading', { name: 'My review' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Edit', exact: true }).selectOption('swapTiles')
  const ops: unknown[] = []
  await page.route('**/operations', async (route) => {
    ops.push(route.request().postDataJSON())
    if (ops.length === 1) {
      await route.fetch()
      await route.abort('failed')
    } else await route.continue()
  })
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Retry same change' })).toBeEnabled()
  await page.getByRole('navigation').getByRole('link', { name: 'Home', exact: true }).click()
  await page.goBack()
  await page.getByRole('button', { name: 'Retry same change' }).click()
  await expect(page.locator('.toast')).toHaveText('Saved')
  await expect.poll(() => ops.length).toBe(2)
  expect(ops[0]).toEqual(ops[1])
  const after = await (await page.request.get(path)).json()
  expect(after.revision).toBe(before.revision + 3)
  expect(after.tiles[0].id).toBe(before.tiles[1].id)
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My review · Duplicate' })).toBeVisible()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.locator('h1')).toHaveText('My boards')
})

test('accepted VIEW, EDIT and revoked grants control the shared workspace', async ({
  page,
  browser,
}) => {
  const owner = await createSession(page),
    root = '/api/v1/users/' + owner + '/grants'
  await page.request.post('/api/v1/subjects/' + owner + '/starter-boards/basics/copy', {
    headers,
    data: { title: 'Shared sample' },
  })
  for (const [role, level] of [
    ['CAREGIVER', 'VIEW'],
    ['THERAPIST', 'EDIT'],
  ]) {
    const context = await browser.newContext({ baseURL: origin })
    try {
      const delegate = await context.newPage(),
        account = await createSession(delegate, role)
      const invitation = await page.request.post(root, {
        headers,
        data: { delegateId: account, delegateRole: role, level },
      })
      expect(invitation.status()).toBe(201)
      const { id } = await invitation.json()
      await open(delegate, 'shared')
      await delegate.getByLabel('Owner ID').fill(owner)
      await delegate.getByLabel('Invitation ID').fill(id)
      await delegate.getByRole('button', { name: 'Accept invitation' }).click()
      await expect(delegate.locator('.toast')).toHaveText('Saved')
      await delegate.getByRole('button', { name: 'Open workspace' }).click()
      await expect(delegate.getByText('Shared sample')).toBeVisible()
      await expect(delegate.getByRole('link', { name: 'Edit', exact: true })).toHaveCount(
        level === 'VIEW' ? 0 : 1,
      )
      await delegate.getByRole('navigation').getByRole('link', { name: 'Favorites' }).click()
      await expect(delegate.locator('.row-item')).toHaveCount(0)
      await delegate.getByRole('navigation').getByRole('link', { name: 'My boards' }).click()
      await expect(delegate.getByRole('link', { name: 'Open board' })).toBeVisible()
      expect((await page.request.delete(root + '/' + id, { headers })).status()).toBe(204)
      await delegate.getByRole('link', { name: 'Open board' }).click()
      await expect(delegate.locator('h1')).toHaveText('Shared workspace')
      await expect(delegate.getByText('Shared sample')).toHaveCount(0)
    } finally {
      await context.close()
    }
  }
})

test('board creation, resizing, word replacement, moves and removals', async ({ page }) => {
  const actor = await createSession(page)
  await open(page, 'boards')
  await page.getByLabel('Board title').fill('Layout test')
  await page.getByRole('button', { name: 'Create board' }).click()
  await expect(page.getByRole('heading', { name: 'Layout test' })).toBeVisible()
  const path = '/api/v1/subjects/' + actor + '/boards/' + page.url().split('/').at(-1)
  const read = async () => await (await page.request.get(path)).json()
  await page.getByRole('combobox', { name: 'Word', exact: true }).selectOption({ label: 'Water' })
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect.poll(async () => (await read()).tiles[0]?.entry.label).toBe('Water')
  const id = (await read()).tiles[0].id
  await page.getByRole('combobox', { name: 'Edit', exact: true }).selectOption('replaceEntry')
  await page.getByRole('combobox', { name: 'Word', exact: true }).selectOption({ label: 'Family' })
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect.poll(async () => (await read()).tiles[0]?.entry.label).toBe('Family')
  await page.getByRole('combobox', { name: 'Edit', exact: true }).selectOption('moveTile')
  await page.getByRole('spinbutton', { name: 'Row', exact: true }).fill('2')
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect.poll(async () => (await read()).tiles[0]?.row).toBe(1)
  await page.getByRole('spinbutton', { name: 'Rows', exact: true }).fill('1')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('conflicts')
  expect((await read()).tiles[0].id).toBe(id)
  await page.getByRole('combobox', { name: 'Edit', exact: true }).selectOption('removeTile')
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect.poll(async () => (await read()).tiles.length).toBe(0)
  await page.getByRole('spinbutton', { name: 'Rows', exact: true }).fill('1')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect.poll(async () => (await read()).rows).toBe(1)
})

test('an uncertain refresh requires sign-in across tabs without reusing the credential', async ({ page, context }) => {
  await createSession(page)
  await open(page, 'boards')
  await expect(page.getByRole('heading', { name: 'Create board' })).toBeVisible()
  const other = await context.newPage()
  await open(other, 'favorites')
  await expect(other.getByRole('heading', { name: 'Favorite words' })).toBeVisible()
  let refreshes = 0
  await context.route('**/api/v1/auth/refresh', async (route) => {
    refreshes++
    await route.fetch()
    await route.abort('failed')
  })
  await context.clearCookies({ name: '__Host-aac-access' })
  await page.getByRole('navigation').getByRole('link', { name: 'Favorites' }).click()
  await expect(page.locator('h1')).toHaveText('Sign in')
  await expect(other.locator('h1')).toHaveText('Sign in')
  await other.reload()
  await expect(other.locator('h1')).toHaveText('Sign in')
  expect(refreshes).toBe(1)
})

test('private reset code replacement, invalid credentials and session expiry', async ({ page }) => {
  const old = account(),
    fresh = account()
  expect((await page.request.post('/api/v1/auth/register', { headers, data: old })).status()).toBe(204)
  await open(page, 'account')
  await page.getByLabel('Username', { exact: true }).fill(old.username)
  await page.getByLabel('Password', { exact: true }).fill(fresh.password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.locator('.toast')).toHaveText('Check your details and try again.')
  await page.getByRole('button', { name: 'Reset password' }).click()
  await page.getByLabel(/^Username/).fill(old.username)
  await page.getByLabel(/^New password/).fill(fresh.password)
  await page.getByLabel('Recovery code', { exact: true }).fill(old.recoveryCode)
  await page.getByLabel('I saved my code').check()
  await page.locator('form').getByRole('button', { name: 'Reset password' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await page.getByLabel('Username', { exact: true }).fill(old.username)
  await page.getByLabel('Password', { exact: true }).fill(fresh.password)
  await page.locator('form').getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('h1')).toHaveText('What would you like to say?')
  await page.request.post('/api/v1/auth/logout', { headers })
  await page.getByRole('navigation').getByRole('link', { name: 'My boards' }).click()
  await expect(page.locator('.toast')).toHaveText('Sign in again to continue.')
  await expect(page.getByRole('heading', { name: 'Create board' })).toHaveCount(0)
  await page.getByRole('banner').getByRole('link', { name: 'Sign in' }).click()
  await expect(page.locator('h1')).toHaveText('Sign in')
})

test('local-only speech, unavailable categories and keyboard fallback', async ({ page }) => {
  await page.addInitScript(() => {
    const engine = new EventTarget()
    Object.assign(engine, {
      getVoices: () => [
        { lang: 'en-US', localService: true, default: true, name: 'Test local', voiceURI: 'local' },
        { lang: 'he', localService: false, name: 'Remote', voiceURI: 'remote' },
      ],
      cancel: () => {},
      speak: (s: { text: string }) => (document.documentElement.dataset.spoken = s.text),
    })
    Object.defineProperty(window, 'speechSynthesis', { value: engine })
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class {
        text: string
        constructor(text: string) {
          this.text = text
        }
      },
    })
  })
  await open(page, 'settings')
  await expect(page.locator('.voice-card:disabled')).toHaveCount(4)
  await page.getByRole('button', { name: 'Preview voice' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-spoken', 'Hello')
  await page.getByLabel('Speech language').selectOption('he')
  await expect(page.getByRole('button', { name: 'Preview voice' })).toBeDisabled()
  await page.getByLabel('High contrast').check()
  await axe(page)
  await page.getByRole('navigation').getByRole('link', { name: 'Speech keyboard' }).click()
  await page.getByRole('button', { name: 'Show keyboard' }).click()
  await page.getByRole('button', { name: 'א', exact: true }).click()
  await page.getByRole('button', { name: 'Speak', exact: true }).click()
  await expect(page.locator('.toast')).toHaveText('No local voice for this language.')
  await expect(page.getByLabel('Message')).toHaveValue('א')
})
