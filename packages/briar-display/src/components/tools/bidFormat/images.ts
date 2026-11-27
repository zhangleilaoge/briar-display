import { decodeImage } from '../imageDecode'
import type { ImageAnalysis } from './types'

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
