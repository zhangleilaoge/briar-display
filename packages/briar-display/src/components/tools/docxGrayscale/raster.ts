import { decodeImage } from '../imageDecode'

export function grayscalePixels(pixels: Uint8ClampedArray): void {
	for (let index = 0; index < pixels.length; index += 4) {
		const gray = Math.round(
			pixels[index] * 0.299 + pixels[index + 1] * 0.587 + pixels[index + 2] * 0.114,
		)
		pixels[index] = gray
		pixels[index + 1] = gray
		pixels[index + 2] = gray
	}
}

async function encodeCanvas(canvas: HTMLCanvasElement, mimeType: string): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (!blob) {
					reject(new Error('图片编码失败'))
					return
				}
				if (blob.type.toLowerCase() !== mimeType) {
					reject(new Error(`当前浏览器无法按 ${mimeType} 原格式导出`))
					return
				}
				resolve(blob)
			},
			mimeType,
			mimeType === 'image/png' ? undefined : mimeType === 'image/webp' ? 1 : 0.95,
		)
	})
}

export async function convertRasterImage(data: Uint8Array, mimeType: string): Promise<Uint8Array> {
	const buffer = data.slice().buffer as ArrayBuffer
	const image = await decodeImage(new Blob([buffer], { type: mimeType }))
	const canvas = document.createElement('canvas')
	try {
		if (image.width < 1 || image.height < 1) throw new Error('图片尺寸无效')
		canvas.width = image.width
		canvas.height = image.height
		const context = canvas.getContext('2d', { willReadFrequently: true })
		if (!context) throw new Error('当前浏览器无法处理图片像素')
		context.drawImage(image.source, 0, 0)
		const pixels = context.getImageData(0, 0, image.width, image.height)
		grayscalePixels(pixels.data)
		context.putImageData(pixels, 0, 0)
		const output = await encodeCanvas(canvas, mimeType)
		return new Uint8Array(await output.arrayBuffer())
	} finally {
		image.release()
		canvas.width = 1
		canvas.height = 1
	}
}
