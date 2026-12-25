import { createPublicDirectusClient, createUserDirectusClient } from '@/lib/directus'

/** Log in the test user of `.env.test.local`. */
export async function loginDirectusTestUser() {
	const email = process.env.DIRECTUS_EMAIL
	const password = process.env.DIRECTUS_PASSWORD
	if (!email || !password) {
		throw new Error('`DIRECTUS_EMAIL` and `DIRECTUS_PASSWORD` must be set in your `.env.test.local` file.')
	}

	const { access_token } = await createPublicDirectusClient().login({ email, password }, { mode: 'json' })
	const accessToken = access_token ?? undefined
	return { accessToken, directus: createUserDirectusClient(accessToken) }
}
