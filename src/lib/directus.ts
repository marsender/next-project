import { authentication, createDirectus, rest, staticToken } from '@directus/sdk'
import { getLocale } from 'next-intl/server'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Schema = any

function getDirectusURL(): string {
	const directusUrl = process.env.DIRECTUS_URL
	if (!directusUrl) {
		throw new Error('`DIRECTUS_URL` is not set in your environment variables. Please add it to your `.env.local` file.')
	}
	return directusUrl
}

// See https://directus.io/docs/guides/connect/sdk
// A client holds the tokens of one user: never keep one in a module variable, the server shares it between visitors.

/** Client without credentials, for public content and for login, register and password requests. */
export function createPublicDirectusClient() {
	return (
		createDirectus<Schema>(getDirectusURL())
			// NextAuth refreshes the tokens: a refresh by the SDK would invalidate the refresh token of the session
			.with(authentication('json', { autoRefresh: false }))
			.with(rest())
	)
}

/** Client acting as the user who owns the access token, see `accessToken` in the session. */
export function createUserDirectusClient(accessToken: string | undefined) {
	if (!accessToken) {
		throw new Error('Directus user client: no access token in the session')
	}
	return createDirectus<Schema>(getDirectusURL()).with(staticToken(accessToken)).with(rest())
}

// Directus url must be allowed in NextConfig images remotePatterns
export function getAssetsBaseURL() {
	return `${getDirectusURL()}/assets`
}

export function getAssetURL(id: string) {
	return `${getAssetsBaseURL()}/${id}`
}

// https://docs.directus.io/reference/files.html
// Unused for now
//import type { AssetsQuery } from '@directus/sdk'
// import { readAssetRaw } from '@directus/sdk'
// export async function readAsset(key: string, query?: AssetsQuery) {
// 	return await directus.request(readAssetRaw(key, query))
// }

const localeToLanguageCode: Record<string, string> = {
	fr: 'fr-FR',
	en: 'en-US',
}

export async function getLanguageCode() {
	const locale = await getLocale()
	// Default to 'en-US' if the locale is not in our map
	return localeToLanguageCode[locale] ?? 'en-US'
}
