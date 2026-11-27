import type { ImageAnalysis } from './types'

interface DecodedImage {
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

async function decodeImage(blob: Blob): Promise<DecodedImage> {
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

export async function analyzeImage(data: Uint8Array, mimeType: string): Promise<ImageAnalysis> {
	const buffer = data.slice().buffer as ArrayBuffer
	const blob = new Blob([buffer], { type: mimeType })
	const image = await decodeImage(blob)
	const canvas = document.createElement('canvas')
	try {
		const scale = Math.min(1, 512 / Math.max(image.width, image.height))
		const width = Math.max(1, Math.round(image.width * scale))
		const height = Math.max(1, Math.round(image.height * scale))
		canvas.width = width
		canvas.height = height
		const context = canvas.getContext('2d', { willReadFrequently: true })
		if (!context) throw new Error('当前浏览器无法读取图片像素')
		context.fillStyle = '#fff'
		context.fillRect(0, 0, width, height)
		context.drawImage(image.source, 0, 0, width, height)
		const pixels = context.getImageData(0, 0, width, height).data
		let visible = 0
		let colored = 0
		for (let index = 0; index < pixels.length; index += 4) {
			if (pixels[index + 3] < 16) continue
			visible++
			const red = pixels[index]
			const green = pixels[index + 1]
			const blue = pixels[index + 2]
			if (Math.max(red, green, blue) - Math.min(red, green, blue) > 20) colored++
		}
		const coloredRatio = visible > 0 ? colored / visible : 0
		return { colored: coloredRatio > 0.01, coloredRatio }
	} finally {
		image.release()
		canvas.width = 1
		canvas.height = 1
	}
}
