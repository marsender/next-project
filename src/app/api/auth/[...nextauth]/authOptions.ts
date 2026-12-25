import type { NextAuthOptions, User, Session } from 'next-auth'
import type { JWT } from 'next-auth/jwt'
import CredentialsProvider from 'next-auth/providers/credentials'
import { routes } from '@/lib/constants'
import { createPublicDirectusClient } from '@/lib/directus'
import { refreshDirectusTokens } from '@/lib/directusTokens'
import { readMe } from '@directus/sdk'

// Refresh the access token when it has less than this time left (Directus gives it 15 minutes)
const REFRESH_BEFORE_MS = 14 * 60 * 1000

/**
 * All requests to /api/auth/* (signIn, callback, signOut, etc.) will automatically be handled by NextAuth.js
 *
 * @see https://next-auth.js.org/configuration/options
 */
export const authOptions: NextAuthOptions = {
	providers: [
		CredentialsProvider({
			name: 'Credentials',
			credentials: {
				email: {},
				password: {},
			},
			async authorize(credentials) {
				const email: string = credentials?.email ?? ''
				const password: string = credentials?.password ?? ''
				try {
					const directus = createPublicDirectusClient()
					// See https://directus.io/docs/guides/auth/email-login
					const authData = await directus.login({ email, password }, { mode: 'json' })
					const user = (await directus.request(
						readMe({
							fields: [
								'id',
								'first_name',
								'last_name',
								'email',
								'avatar',
								'language',
								{ role: ['name'] },
								'email_notifications',
								'last_access',
							],
						}),
					)) as User

					return {
						...user,
						access_token: authData.access_token ?? undefined,
						// Convert expires_at to milliseconds timestamp
						token_expires: authData.expires_at ? new Date(authData.expires_at).getTime() : undefined,
						refresh_token: authData.refresh_token ?? undefined,
					}
				} catch (error) {
					let directusError = 'An unknown authentication error occurred.'
					if (typeof error === 'object' && error !== null && 'errors' in error) {
						const directusErrorObject = error as { errors: { message: string }[] }
						if (directusErrorObject.errors && directusErrorObject.errors.length > 0) {
							directusError = directusErrorObject.errors[0].message
						}
					}
					throw new Error(directusError)
				}
			},
		}),
	],
	secret: process.env.NEXTAUTH_SECRET,
	pages: {
		signIn: routes.LOGIN,
		signOut: routes.LOGOUT,
	},
	callbacks: {
		async jwt({ token, user, trigger, session }: { token: JWT; user?: User; trigger?: string; session?: Session }) {
			// Initial sign in
			if (user) {
				token.accessToken = user.access_token
				token.tokenExpires = user.token_expires
				token.refreshToken = user.refresh_token
				token.user = user
				return token
			}

			// Handle session updates
			if (trigger === 'update' && session) {
				token.user = { ...token.user, ...session.user }
				return token
			}

			if (token.tokenExpires && token.tokenExpires - Date.now() > REFRESH_BEFORE_MS) {
				return token
			}
			return await refreshAccessToken(token)
		},
		async session({ session, token }: { session: Session; token: JWT }) {
			session.accessToken = token.accessToken as string | undefined
			session.error = token.error as string | undefined

			if (token.user) {
				// The session is sent to the browser: leave out the tokens received at login
				const user = { ...token.user }
				delete user.access_token
				delete user.refresh_token
				delete user.token_expires
				session.user = user
			}

			return session
		},
	},
}

async function refreshAccessToken(token: JWT): Promise<JWT> {
	try {
		if (!token.refreshToken) {
			throw new Error('No refresh token in the session')
		}
		return { ...token, ...(await refreshDirectusTokens(token.refreshToken)), error: undefined }
	} catch (error) {
		console.error('Failed to refresh access token:', error)

		// Return a token that will trigger the client to sign out
		return {
			...token,
			error: 'RefreshAccessTokenError',
		}
	}
}
