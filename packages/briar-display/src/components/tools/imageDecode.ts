export interface DecodedImage {
	source: CanvasImageSource
	width: number
	height: number
	release: () => void
}

async function decodeWithImageElement(blob: Blob): Promise<DecodedImage> {
	const url = URL.createObjectURL(blob)
	const image = new Image()
	try {
		await new Promise<void>((resolve, reject) => {
			image.onload = () => resolve()
			image.onerror = () => reject(new Error('图片元素解码失败'))
			image.src = url
		})
		return {
			source: image,
			width: image.naturalWidth,
			height: image.naturalHeight,
			release: () => URL.revokeObjectURL(url),
		}
	} catch (error) {
		URL.revokeObjectURL(url)
		throw error
	}
}

export async function decodeImage(blob: Blob): Promise<DecodedImage> {
	if (typeof createImageBitmap === 'function') {
		try {
			const bitmap = await createImageBitmap(blob)
			return {
				source: bitmap,
				width: bitmap.width,
				height: bitmap.height,
				release: () => bitmap.close(),
			}
		} catch {
			return decodeWithImageElement(blob)
		}
	}
	return decodeWithImageElement(blob)
}
