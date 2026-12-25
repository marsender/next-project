import { refresh } from '@directus/sdk'

import { createPublicDirectusClient } from '@/lib/directus'

export type DirectusTokens = {
	accessToken: string
	refreshToken: string
	/** Timestamp in milliseconds */
	tokenExpires: number
}

type Refresh = { startedAt: number; tokens: Promise<DirectusTokens> }

// Reuse a result while its access token has more than this time left
const REUSE_MIN_LEFT_MS = 5 * 60 * 1000
// Default lifetime of a Directus refresh token
const KEEP_MS = 7 * 24 * 60 * 60 * 1000

// Next can load this module once per route, globalThis is common to all of them
const globalStore = globalThis as typeof globalThis & { directusRefreshes?: Map<string, Refresh> }
const refreshes = (globalStore.directusRefreshes ??= new Map())

/**
 * Exchange a refresh token for new tokens.
 *
 * Directus accepts a refresh token only once, but a session can present it again: parallel requests, or a
 * server component, which cannot save the new tokens in the cookie. The result is therefore reused, and once
 * its access token is about to expire, the refresh token that replaced the used one is exchanged instead.
 */
export async function refreshDirectusTokens(refreshToken: string): Promise<DirectusTokens> {
	const existing = refreshes.get(refreshToken)
	if (!existing) return startRefresh(refreshToken)

	const tokens = await existing.tokens
	if (tokens.tokenExpires - Date.now() > REUSE_MIN_LEFT_MS) return tokens
	return refreshDirectusTokens(tokens.refreshToken)
}

function startRefresh(refreshToken: string): Promise<DirectusTokens> {
	const now = Date.now()
	for (const [key, { startedAt }] of refreshes) {
		if (now - startedAt > KEEP_MS) refreshes.delete(key)
	}

	const tokens = requestTokens(refreshToken).catch((error) => {
		refreshes.delete(refreshToken)
		throw error
	})
	refreshes.set(refreshToken, { startedAt: now, tokens })
	return tokens
}

async function requestTokens(refreshToken: string): Promise<DirectusTokens> {
	const data = await createPublicDirectusClient().request(refresh({ mode: 'json', refresh_token: refreshToken }))
	if (!data.access_token || !data.refresh_token || !data.expires) {
		throw new Error('Directus refresh: incomplete response')
	}
	return {
		accessToken: data.access_token,
		refreshToken: data.refresh_token,
		// `expires` is a duration in milliseconds
		tokenExpires: Date.now() + data.expires,
	}
}
