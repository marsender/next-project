import { render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import messages from '../../../messages/en.json'

import { Avatar } from '@/components/ui/avatar'

const mocks = vi.hoisted(() => ({ useSession: vi.fn() }))
vi.mock('next-auth/react', () => ({ useSession: mocks.useSession }))
vi.mock('@/lib/directusUploadFiles', () => ({ directusUploadFiles: vi.fn() }))

function renderAvatar(avatar: string | null) {
	mocks.useSession.mockReturnValue({ data: { user: { avatar } }, update: vi.fn() })
	render(
		<NextIntlClientProvider locale="en" messages={messages}>
			<Avatar assetsBaseUrl="https://directus.example.com/assets" />
		</NextIntlClientProvider>,
	)
}

describe('Avatar', () => {
	test('should load the avatar from the given assets url', () => {
		renderAvatar('avatar-id')
		const src = screen.getByAltText('User Avatar').getAttribute('src') ?? ''
		expect(decodeURIComponent(src)).toContain('https://directus.example.com/assets/avatar-id')
	})

	test('should not request an image when the user has no avatar', () => {
		renderAvatar(null)
		expect(screen.queryByAltText('User Avatar')).not.toBeInTheDocument()
	})
})
