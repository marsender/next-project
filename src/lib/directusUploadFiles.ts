'use server'

import { updateUser, uploadFiles } from '@directus/sdk'
import { createUserDirectusClient } from '@/lib/directus'
import { getSession } from '@/lib/sessions'

export async function directusUploadFiles(formData: FormData) {
	try {
		const session = await getSession()
		if (!session?.user?.id) {
			throw new Error('Upload files: user not authenticated')
		}
		const { user, accessToken } = session

		if (!formData.has('avatar')) {
			throw new Error('Upload files: no file provided')
		}

		const directus = createUserDirectusClient(accessToken)
		// https://directus.io/docs/api/files#upload-a-file
		const uploadResponse = await directus.request(uploadFiles(formData))

		if (!uploadResponse?.id) {
			throw new Error('Upload files: file upload failed')
		}

		await directus.request(updateUser(user.id, { avatar: uploadResponse.id }))

		return { success: true }
	} catch (error) {
		console.error('Error updating avatar:', error)
		return { success: false, error: 'Upload files: error updating avatar' }
	}
}
