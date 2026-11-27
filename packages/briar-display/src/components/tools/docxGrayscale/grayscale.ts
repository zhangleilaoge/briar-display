import { loadDocx, mediaMimeType, readMedia } from '../bidFormat/docx'
import { convertRasterImage } from './raster'

const SUPPORTED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

export interface GrayscaleProgress {
	stage: string
	current?: number
	total?: number
}

export interface GrayscaleFailure {
	path: string
	reason: string
}

export interface GrayscaleResult {
	data: Uint8Array
	total: number
	converted: number
	failed: GrayscaleFailure[]
	originalSize: number
	outputSize: number
}

interface ConvertOptions {
	onProgress?: (progress: GrayscaleProgress) => void
	imageConverter?: (data: Uint8Array, mimeType: string) => Promise<Uint8Array>
}

export function grayscaleFileName(fileName: string): string {
	return `${fileName.replace(/\.docx$/i, '')}-图片黑白.docx`
}

export async function convertDocxImagesToGrayscale(
	data: ArrayBuffer | Uint8Array,
	options: ConvertOptions = {},
): Promise<GrayscaleResult> {
	const onProgress = options.onProgress ?? (() => {})
	const imageConverter = options.imageConverter ?? convertRasterImage
	onProgress({ stage: '正在读取 DOCX' })
	const package_ = await loadDocx(data)
	if (package_.media.length === 0) throw new Error('文档中没有找到嵌入图片')
	const failed: GrayscaleFailure[] = []
	let converted = 0
	for (const [index, path] of package_.media.entries()) {
		onProgress({ stage: `正在转换 ${path}`, current: index, total: package_.media.length })
		try {
			const mimeType = mediaMimeType(path)
			if (!SUPPORTED_MIME_TYPES.has(mimeType)) {
				throw new Error('暂不支持此格式；支持 PNG、JPEG、WebP')
			}
			const entry = package_.zip.file(path)
			if (!entry) throw new Error('找不到图片文件')
			const output = await imageConverter(await readMedia(package_, path), mimeType)
			package_.zip.file(path, output, {
				binary: true,
				date: entry.date,
				comment: entry.comment,
			})
			converted++
		} catch (error) {
			failed.push({
				path,
				reason: error instanceof Error ? error.message : '图片转换失败',
			})
		}
		onProgress({ stage: `正在转换 ${path}`, current: index + 1, total: package_.media.length })
	}
	onProgress({ stage: '正在打包 DOCX' })
	const output = await package_.zip.generateAsync({
		type: 'uint8array',
		compression: 'DEFLATE',
		compressionOptions: { level: 6 },
		streamFiles: true,
	})
	return {
		data: output,
		total: package_.media.length,
		converted,
		failed,
		originalSize: data.byteLength,
		outputSize: output.byteLength,
	}
}
