/** True for `localhost` and any `*.localhost` name, which always resolve to the loopback interface. */
export function isLocalhost(hostname: string): boolean {
	return hostname === 'localhost' || hostname.endsWith('.localhost')
}
