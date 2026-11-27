import { describe, expect, test } from 'bun:test'
import JSZip from 'jszip'
import { convertDocxImagesToGrayscale, grayscaleFileName } from './grayscale'
import { grayscalePixels } from './raster'

async function document(withMedia = true): Promise<Uint8Array> {
	const zip = new JSZip()
	zip.file(
		'word/document.xml',
		'<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>正文保持不变</w:t></w:r></w:p></w:body></w:document>',
	)
	zip.file('docProps/core.xml', '<core>作者保持不变</core>')
	if (withMedia) {
		zip.file('word/media/image1.png', new Uint8Array([1, 2, 3]))
		zip.file('word/media/image2.jpeg', new Uint8Array([4, 5, 6]))
		zip.file('word/media/image3.emf', new Uint8Array([7, 8, 9]))
	}
	return zip.generateAsync({ type: 'uint8array' })
}

describe('DOCX 图片黑白化', () => {
	test('灰度转换保留透明通道', () => {
		const pixels = new Uint8ClampedArray([255, 0, 0, 128, 0, 255, 0, 64, 0, 0, 255, 0])
		grayscalePixels(pixels)
		expect(Array.from(pixels)).toEqual([76, 76, 76, 128, 150, 150, 150, 64, 29, 29, 29, 0])
	})

	test('替换支持的图片且不改动其他文档内容', async () => {
		const original = await document()
		const source = await JSZip.loadAsync(original)
		const documentXml = await source.file('word/document.xml')?.async('string')
		const mimeTypes: string[] = []
		const result = await convertDocxImagesToGrayscale(original, {
			imageConverter: async (_data, mimeType) => {
				mimeTypes.push(mimeType)
				return new Uint8Array([42, 43])
			},
		})
		expect(mimeTypes).toEqual(['image/png', 'image/jpeg'])
		expect(result.total).toBe(3)
		expect(result.converted).toBe(2)
		expect(result.failed).toEqual([
			{
				path: 'word/media/image3.emf',
				reason: '暂不支持此格式；支持 PNG、JPEG、WebP',
			},
		])
		const output = await JSZip.loadAsync(result.data)
		expect(await output.file('word/document.xml')?.async('string')).toBe(documentXml)
		expect(await output.file('docProps/core.xml')?.async('string')).toBe(
			'<core>作者保持不变</core>',
		)
		expect(
			Array.from((await output.file('word/media/image1.png')?.async('uint8array')) ?? []),
		).toEqual([42, 43])
		expect(
			Array.from((await output.file('word/media/image3.emf')?.async('uint8array')) ?? []),
		).toEqual([7, 8, 9])
	})

	test('单张图片失败时保留原图并继续处理', async () => {
		const result = await convertDocxImagesToGrayscale(await document(), {
			imageConverter: async (_data, mimeType) => {
				if (mimeType === 'image/jpeg') throw new Error('测试解码失败')
				return new Uint8Array([42])
			},
		})
		expect(result.converted).toBe(1)
		expect(result.failed).toHaveLength(2)
		expect(result.failed[0]).toEqual({
			path: 'word/media/image2.jpeg',
			reason: '测试解码失败',
		})
		const output = await JSZip.loadAsync(result.data)
		expect(
			Array.from((await output.file('word/media/image2.jpeg')?.async('uint8array')) ?? []),
		).toEqual([4, 5, 6])
	})

	test('无嵌入图片时给出明确错误并生成正确下载文件名', async () => {
		expect(convertDocxImagesToGrayscale(await document(false))).rejects.toThrow(
			'文档中没有找到嵌入图片',
		)
		expect(grayscaleFileName('施工方案.DOCX')).toBe('施工方案-图片黑白.docx')
	})
})
