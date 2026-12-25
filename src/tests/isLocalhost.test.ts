import { isLocalhost } from '@/lib/isLocalhost'

describe('isLocalhost', () => {
	test.each(['localhost', 'directus.localhost'])('should accept %s', (hostname) => {
		expect(isLocalhost(hostname)).toBe(true)
	})

	test.each(['directus.opale-concept.com', 'localhost.example.com', 'notlocalhost'])('should reject %s', (hostname) => {
		expect(isLocalhost(hostname)).toBe(false)
	})
})
