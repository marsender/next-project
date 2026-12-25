import type { NextConfig } from 'next'
import createNextIntlPlugin from 'next-intl/plugin'

import { isLocalhost } from './src/lib/isLocalhost'

const parsed = new URL(`${process.env.DIRECTUS_URL}`)
const withNextIntl = createNextIntlPlugin()

const nextConfig: NextConfig = {
	reactStrictMode: true,
	// publicRuntimeConfig: {
	// 	url: process.env.DIRECTUS_URL,
	// },
	// serverRuntimeConfig: {
	// 	email: process.env.DIRECTUS_EMAIL,
	// 	password: process.env.DIRECTUS_PASSWORD,
	// 	// token: process.env.DIRECTUS_STATIC_TOKEN,
	// },
	// Allow next image to load directus assets
	images: {
		remotePatterns: [
			{
				protocol: 'https',
				hostname: parsed.hostname,
				port: '',
				pathname: '/assets/*',
			},
		],
		// Next refuses images from private IPs (SSRF protection): lift it only for a local Directus
		dangerouslyAllowLocalIP: isLocalhost(parsed.hostname),
	},
	// Add this section to configure allowedDevOrigins
	allowedDevOrigins: ['http://localhost:3002', 'http://172.17.0.2'],
}

export default withNextIntl(nextConfig)
