import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
	isSupportedDocument,
	isWordDocument,
	prepareDocumentsForComparison,
} from './document-converter.ts'

const nativeConverter = path.join(import.meta.dir, '..', 'native', 'word-to-pdf')
const canTestNativeConverter =
	process.platform === 'darwin' &&
	fs.existsSync(nativeConverter) &&
	fs.existsSync('/usr/bin/textutil')

describe('文档格式识别', () => {
	it('支持 PDF、DOCX、DOC，扩展名不区分大小写', () => {
		for (const file of ['a.pdf', 'b.docx', 'c.doc', 'A.PDF', 'B.DOCX', 'C.DOC']) {
			expect(isSupportedDocument(file)).toBe(true)
		}
		for (const file of ['a.txt', 'b.docm', 'c.pdf.txt', 'README']) {
			expect(isSupportedDocument(file)).toBe(false)
		}
	})

	it('只把 DOCX、DOC 识别为待转换文档', () => {
		expect(isWordDocument('a.pdf')).toBe(false)
		expect(isWordDocument('a.docx')).toBe(true)
		expect(isWordDocument('a.doc')).toBe(true)
	})

	it('PDF 原样传递，拒绝不支持的格式', async () => {
		const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bid-compare-documents-'))
		try {
			expect(await prepareDocumentsForComparison(['a.pdf', 'b.PDF'], outputDir)).toEqual([
				'a.pdf',
				'b.PDF',
			])
			await expect(prepareDocumentsForComparison(['a.txt'], outputDir)).rejects.toThrow(
				'仅支持 PDF、DOCX、DOC',
			)
		} finally {
			fs.rmSync(outputDir, { recursive: true, force: true })
		}
	})
})

describe.skipIf(!canTestNativeConverter)('macOS Word 转换器', () => {
	let tempDir: string

	beforeAll(() => {
		tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bid-compare-word-'))
		const htmlPath = path.join(tempDir, 'source.html')
		fs.writeFileSync(
			htmlPath,
			'<!doctype html><meta charset="utf-8"><h1>施工组织设计</h1><p>钢筋绑扎与模板安装应符合施工质量验收规范。</p><table><tr><td>工序</td><td>质量标准</td></tr></table>',
		)
		execFileSync('/usr/bin/textutil', [
			'-convert',
			'docx',
			htmlPath,
			'-output',
			path.join(tempDir, 'sample.docx'),
		])
		execFileSync('/usr/bin/textutil', [
			'-convert',
			'doc',
			htmlPath,
			'-output',
			path.join(tempDir, 'sample.doc'),
		])
	})

	afterAll(() => {
		fs.rmSync(tempDir, { recursive: true, force: true })
	})

	it('将 DOCX 和 DOC 转为有效 PDF', async () => {
		const documents = await prepareDocumentsForComparison(
			[path.join(tempDir, 'sample.docx'), path.join(tempDir, 'sample.doc')],
			path.join(tempDir, 'output'),
		)

		expect(documents).toHaveLength(2)
		for (const document of documents) {
			expect(path.extname(document)).toBe('.pdf')
			const data = fs.readFileSync(document)
			expect(data.subarray(0, 5).toString()).toBe('%PDF-')
			expect(data.length).toBeGreaterThan(1000)
		}
	})
})
