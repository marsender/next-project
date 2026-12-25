// @vitest-environment node
import { readItems } from '@directus/sdk'
import type { Session } from 'next-auth'
import type { JWT } from 'next-auth/jwt'

import { authOptions } from '@/app/api/auth/[...nextauth]/authOptions'
import { createPublicDirectusClient } from '@/lib/directus'
import { stateService } from '@/lib/directusState'
import { refreshDirectusTokens } from '@/lib/directusTokens'
import { getSession } from '@/lib/sessions'

// Directus is replaced by a fake fetch: these tests check which tokens are sent for whom.

// The SDK keeps the fetch it finds when it is imported, so the fake one must be there before the imports
const fetchMock = vi.hoisted(() => {
	const mock = vi.fn<(url: string | URL, init?: RequestInit) => Promise<Response>>()
	vi.stubGlobal('fetch', mock)
	return mock
})

vi.mock('@/lib/sessions', () => ({ getSession: vi.fn() }))

const MINUTE = 60 * 1000

const json = (data: unknown, status = 200) =>
	new Response(JSON.stringify(status === 200 ? { data } : { errors: [{ message: 'Refused' }] }), {
		status,
		headers: { 'Content-Type': 'application/json' },
	})

const session = (id: string): Session => ({ user: { id }, accessToken: `access-${id}`, expires: '1' })

const authorizations = () =>
	fetchMock.mock.calls.map(([, init]) => new Headers(init?.headers as HeadersInit).get('Authorization'))

const jwt = (token: JWT) =>
	authOptions.callbacks!.jwt!({ token, trigger: undefined } as unknown as Parameters<
		NonNullable<NonNullable<typeof authOptions.callbacks>['jwt']>
	>[0])

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] })
	fetchMock.mockReset()
	vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
})

describe('Directus clients', () => {
	test('should send the token of the current user only', async () => {
		fetchMock.mockImplementation(async () => json([]))

		vi.mocked(getSession).mockResolvedValue(session('a'))
		await stateService.getUserState('theme')
		vi.mocked(getSession).mockResolvedValue(session('b'))
		await stateService.getUserState('theme')
		await createPublicDirectusClient().request(readItems('pages'))

		expect(authorizations()).toEqual(['Bearer access-a', 'Bearer access-b', null])
	})

	test('should not keep the tokens of a login for the next client', async () => {
		fetchMock.mockImplementation(async () =>
			json({ access_token: 'access-a', refresh_token: 'refresh-a', expires: 15 * MINUTE }),
		)
		await createPublicDirectusClient().login({ email: 'a@example.com', password: 'a' }, { mode: 'json' })
		await createPublicDirectusClient().request(readItems('pages'))

		expect(authorizations()).toEqual([null, null])
	})

	test('should refuse a user request without access token', async () => {
		vi.mocked(getSession).mockResolvedValue({ user: { id: 'a' }, expires: '1' })
		await expect(stateService.getUserState('theme')).rejects.toThrow('no access token')
		expect(fetchMock).not.toHaveBeenCalled()
	})
})

describe('token refresh', () => {
	const refreshed = (name: string) =>
		json({ access_token: `access-${name}`, refresh_token: `refresh-${name}`, expires: 15 * MINUTE })

	test('should keep a recent token and refresh an old one', async () => {
		fetchMock.mockImplementation(async () => refreshed('new'))
		const recent: JWT = { accessToken: 'x', refreshToken: 'keep', tokenExpires: Date.now() + 14.5 * MINUTE }
		expect(await jwt(recent)).toBe(recent)
		expect(fetchMock).not.toHaveBeenCalled()

		expect(await jwt({ ...recent, refreshToken: 'old', tokenExpires: Date.now() + MINUTE })).toMatchObject({
			accessToken: 'access-new',
			refreshToken: 'refresh-new',
			tokenExpires: Date.now() + 15 * MINUTE,
			error: undefined,
		})
	})

	test('should use a refresh token once, and never mix two users', async () => {
		fetchMock.mockImplementation(async (_url, init) =>
			refreshed(JSON.parse(String(init?.body)).refresh_token === 'once-a' ? 'a' : 'b'),
		)
		const [a, b, again] = await Promise.all(['once-a', 'once-b', 'once-a'].map(refreshDirectusTokens))

		expect(fetchMock).toHaveBeenCalledTimes(2)
		expect([a.accessToken, b.accessToken, again.accessToken]).toEqual(['access-a', 'access-b', 'access-a'])
	})

	test('should follow the replaced refresh token when the session still presents the used one', async () => {
		const sent: string[] = []
		fetchMock.mockImplementation(async (_url, init) => {
			sent.push(JSON.parse(String(init?.body)).refresh_token)
			return refreshed(`chain-${sent.length}`)
		})
		await refreshDirectusTokens('chain-start')

		vi.setSystemTime(Date.now() + 11 * MINUTE)
		const [first, second] = await Promise.all([
			refreshDirectusTokens('chain-start'),
			refreshDirectusTokens('chain-start'),
		])
		expect(first.accessToken).toBe('access-chain-2')
		expect(second).toBe(first)

		// Idle for longer than the life of the access token
		vi.setSystemTime(Date.now() + 60 * MINUTE)
		expect((await refreshDirectusTokens('chain-start')).accessToken).toBe('access-chain-3')
		expect(sent).toEqual(['chain-start', 'refresh-chain-1', 'refresh-chain-2'])
	})

	test('should report a failed refresh, then try again', async () => {
		const token: JWT = { accessToken: 'x', refreshToken: 'retry', tokenExpires: Date.now() }
		fetchMock.mockResolvedValueOnce(json(null, 503))
		expect(await jwt(token)).toMatchObject({ accessToken: 'x', error: 'RefreshAccessTokenError' })

		fetchMock.mockResolvedValueOnce(refreshed('new'))
		expect(await jwt(token)).toMatchObject({ accessToken: 'access-new', error: undefined })
	})
})

test('should not expose the login tokens in the session user', async () => {
	const user = { id: 'a', first_name: 'A', access_token: 'x', refresh_token: 'y', token_expires: 1 }
	const result = await authOptions.callbacks!.session!({
		session: { user: { id: 'a' }, expires: '1' },
		token: { accessToken: 'current', user },
	} as unknown as Parameters<NonNullable<NonNullable<typeof authOptions.callbacks>['session']>>[0])

	expect(result).toMatchObject({ accessToken: 'current', user: { id: 'a', first_name: 'A' } })
	expect(JSON.stringify(result.user)).not.toMatch(/token/)
})
