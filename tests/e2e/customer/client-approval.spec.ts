import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test'
import { signInAs } from '../helpers/session'

// A client opens their private portal link, reads what waits for them and approves it or asks for changes.
test.describe.configure({ mode: 'serial' })

/** The API checks the request origin against the app's own address. */
function sameOrigin(): Record<string, string> {
  return { origin: String(test.info().project.use.baseURL) }
}

interface Setup {
  readonly organizationId: string
  readonly projectId: string
}

async function json(request: APIRequestContext, path: string): Promise<{ records?: Record<string, string>[] }> {
  const response = await request.get(path, { headers: sameOrigin() })
  expect(response.status(), path).toBe(200)
  return ((await response.json()) as { data: { records?: Record<string, string>[] } }).data
}

/** A project of a client that has a contact with an email. */
async function findSetup(request: APIRequestContext): Promise<Setup> {
  const contacts = (await json(request, '/api/v1/contacts?limit=100')).records ?? []
  const organizations = new Set(
    contacts.filter((contact) => contact['email']).map((contact) => contact['organizationId']),
  )
  const project = ((await json(request, '/api/v1/projects?limit=100')).records ?? []).find((entry) =>
    organizations.has(entry['organizationId']),
  )
  if (project === undefined) throw new Error('No project of a client with a contact')
  return { organizationId: project['organizationId'] ?? '', projectId: project['id'] ?? '' }
}

/** Makes a deliverable and sends it to the client the way staff do when the client replied outside the app. */
async function sentDeliverable(request: APIRequestContext, setup: Setup, title: string): Promise<string> {
  const created = await request.post(`/api/v1/projects/${setup.projectId}/deliverables`, {
    data: { title },
    headers: sameOrigin(),
  })
  const record = ((await created.json()) as { data: { id: string; updatedAt: number } }).data
  const sent = await request.post(`/api/v1/deliverables/${record.id}/response`, {
    data: { expectedUpdatedAt: record.updatedAt, status: 'sent_to_client' },
    headers: sameOrigin(),
  })
  expect(sent.status()).toBe(200)
  return record.id
}

/** Creates a portal link from the client's Billing tab and returns its address, which is shown once. */
async function createPortalLink(page: Page, organizationId: string): Promise<string> {
  await page.goto(`/organizations/${organizationId}`, { waitUntil: 'networkidle' })
  await page.getByRole('tab', { name: 'Billing' }).click()
  await page.getByRole('button', { name: 'Create link' }).click()
  const address = page.locator('code', { hasText: '/portal/' })
  await expect(address).toBeVisible({ timeout: 30_000 })
  return (await address.innerText()).trim()
}

/** A client's browser with no session, on the portal. */
async function openPortal(browser: Browser, link: string): Promise<Page> {
  const portal = await (await browser.newContext()).newPage()
  await portal.goto(link, { waitUntil: 'networkidle' })
  return portal
}

const cardOf = (portal: Page, title: string) => portal.getByRole('listitem').filter({ hasText: title })

async function approve(portal: Page, title: string): Promise<void> {
  await cardOf(portal, title).getByRole('button', { name: 'Approve' }).click()
  await expect(cardOf(portal, title).getByText('Approved', { exact: true })).toBeVisible({ timeout: 30_000 })
}

async function requestChanges(portal: Page, title: string, note: string): Promise<void> {
  const card = cardOf(portal, title)
  await card.getByRole('button', { name: 'Request changes' }).click()
  // A request for changes needs a note: the empty form does not send.
  await card.getByRole('button', { name: 'Send request' }).click()
  await expect(card.getByLabel('What should change?')).toBeVisible()
  await card.getByLabel('What should change?').fill(note)
  await card.getByRole('button', { name: 'Send request' }).click()
  await expect(card.getByText('Changes requested', { exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(card.getByText(`Your note: ${note}`)).toBeVisible()
}

async function deliverablesOf(page: Page, setup: Setup): Promise<Record<string, unknown>[]> {
  const listed = await page.request.get(`/api/v1/projects/${setup.projectId}/deliverables`, { headers: sameOrigin() })
  return ((await listed.json()) as { data: { deliverables: Record<string, unknown>[] } }).data.deliverables
}

async function expectRecorded(page: Page, setup: Setup, ids: { approveId: string; changesId: string }): Promise<void> {
  const rows = await deliverablesOf(page, setup)
  const approved = rows.find((row) => row['id'] === ids.approveId)
  const changed = rows.find((row) => row['id'] === ids.changesId)
  expect(approved?.['status']).toBe('approved')
  expect(approved?.['respondedByContactId']).toBeTruthy()
  expect(changed?.['status']).toBe('changes_requested')
  expect(changed?.['responseNote']).toBe('Make the logo bigger.')
}

test('a client approves a deliverable and asks for changes on another from their portal link', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000)
  await signInAs(page, 'owner')
  const setup = await findSetup(page.request)
  const approveTitle = `Acme approve ${String(Date.now())}`
  const changesTitle = `Acme changes ${String(Date.now())}`
  const approveId = await sentDeliverable(page.request, setup, approveTitle)
  const changesId = await sentDeliverable(page.request, setup, changesTitle)
  const portal = await openPortal(browser, await createPortalLink(page, setup.organizationId))
  await expect(portal.getByRole('heading', { name: 'Waiting for your approval' })).toBeVisible()
  await approve(portal, approveTitle)
  await requestChanges(portal, changesTitle, 'Make the logo bigger.')

  await expectRecorded(page, setup, { approveId, changesId })
})

test('a second answer to the same deliverable is refused', async ({ page, browser }) => {
  test.setTimeout(120_000)
  await signInAs(page, 'owner')
  const setup = await findSetup(page.request)
  const title = `Acme twice ${String(Date.now())}`
  await sentDeliverable(page.request, setup, title)
  const link = await createPortalLink(page, setup.organizationId)
  const first = await openPortal(browser, link)
  const second = await openPortal(browser, link)
  await approve(first, title)
  // The second tab still shows the old version with its buttons; the refusal reloads it onto the one recorded answer.
  await cardOf(second, title).getByRole('button', { name: 'Approve' }).click()
  await expect(cardOf(second, title).getByText('Approved', { exact: true })).toBeVisible({ timeout: 30_000 })
  await expect(cardOf(second, title).getByRole('button')).toHaveCount(0)
})
