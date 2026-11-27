import { describe, expect, test } from 'bun:test'
import JSZip from 'jszip'
import { reportToText } from './BidFormatReport'
import { inspectBidDocument } from './inspect'
import type { BidFormatReport } from './types'

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
	<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体"/><w:sz w:val="28"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:line="360" w:lineRule="auto"/><w:ind w:firstLineChars="200"/><w:jc w:val="left"/></w:pPr></w:pPrDefault></w:docDefaults>
	<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
	<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:firstLineChars="0"/></w:pPr></w:style>
	<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:firstLineChars="0"/></w:pPr></w:style>
</w:styles>`

function paragraph(text: string, properties = '', runProperties = ''): string {
	return `<w:p><w:pPr>${properties}</w:pPr><w:r><w:rPr>${runProperties}</w:rPr><w:t>${text}</w:t></w:r></w:p>`
}

function section(margins = 'w:top="1417" w:right="1417" w:bottom="1417" w:left="1701"'): string {
	return `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar ${margins}/></w:sectPr>`
}

interface DocumentInput {
	body?: string
	styles?: string
	header?: string
	footer?: string
	core?: string
	media?: boolean
}

async function document(input: DocumentInput = {}): Promise<Uint8Array> {
	const zip = new JSZip()
	const references = `${input.header ? '<w:headerReference w:type="default" r:id="rHeader"/>' : ''}${input.footer ? '<w:footerReference w:type="default" r:id="rFooter"/>' : ''}`
	const body =
		input.body ??
		`${paragraph('一、施工方案', '<w:pStyle w:val="Heading1"/>')}${paragraph('本工程按规范组织施工。')}<w:p/>`
	zip.file(
		'word/document.xml',
		`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><w:body>${body}${section().replace('<w:sectPr>', `<w:sectPr>${references}`)}</w:body></w:document>`,
	)
	zip.file('word/styles.xml', input.styles ?? STYLES)
	const relationships = [
		input.header ? '<Relationship Id="rHeader" Target="header1.xml"/>' : '',
		input.footer ? '<Relationship Id="rFooter" Target="footer1.xml"/>' : '',
		input.media ? '<Relationship Id="rImage" Target="media/image1.png"/>' : '',
	]
	zip.file(
		'word/_rels/document.xml.rels',
		`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships.join('')}</Relationships>`,
	)
	if (input.header)
		zip.file(
			'word/header1.xml',
			`<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${input.header === 'empty' ? '<w:p/>' : paragraph(input.header)}</w:hdr>`,
		)
	if (input.footer)
		zip.file(
			'word/footer1.xml',
			`<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${input.footer}</w:ftr>`,
		)
	if (input.core) zip.file('docProps/core.xml', input.core)
	if (input.media) {
		zip.file('word/media/image1.png', new Uint8Array([137, 80, 78, 71]))
		zip.file(
			'word/document.xml',
			`<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><w:body><w:p><w:r><w:drawing><a:blip r:embed="rImage"/></w:drawing></w:r></w:p>${paragraph('图1 施工平面图')}${section()}</w:body></w:document>`,
		)
	}
	return zip.generateAsync({ type: 'uint8array' })
}

async function inspect(data: Uint8Array, sensitiveWords: string[] = []): Promise<BidFormatReport> {
	return inspectBidDocument(data, { fileName: 'test.docx', fileSize: data.length, sensitiveWords })
}

function check(report: BidFormatReport, id: string) {
	const result = report.checks.find((item) => item.id === id)
	if (!result) throw new Error(`Missing check ${id}`)
	return result
}

describe('标书 DOCX 格式检查', () => {
	test('接受继承样式、规范标题、表格结构空段和末尾空段', async () => {
		const body = `${paragraph('一、施工方案', '<w:pStyle w:val="Heading1"/>')}${paragraph('1、施工准备', '<w:pStyle w:val="Heading2"/>')}${paragraph('正文内容。')}<w:tbl><w:tr><w:tc><w:p/></w:tc></w:tr></w:tbl><w:p/>`
		const report = await inspect(await document({ body }))
		for (const id of [
			'page-size',
			'page-margins',
			'font',
			'line-spacing',
			'alignment',
			'first-line',
			'decorations',
			'headings',
			'blank-lines',
		]) {
			expect([id, check(report, id).status]).toEqual([id, 'pass'])
		}
		expect(report.stats.tables).toBe(1)
	})

	test('定位错误页面、字体、粗体和段落格式', async () => {
		const data = await document({
			body: paragraph(
				'错误格式正文',
				'<w:jc w:val="center"/><w:ind w:firstLineChars="0"/><w:spacing w:line="240" w:lineRule="auto"/>',
				'<w:rFonts w:eastAsia="黑体"/><w:sz w:val="32"/><w:b/><w:color w:val="FF0000"/>',
			),
		})
		const zip = await JSZip.loadAsync(data)
		const xml = await zip.file('word/document.xml')?.async('string')
		if (!xml) throw new Error('Missing test document.xml')
		zip.file('word/document.xml', xml.replace('w:left="1701"', 'w:left="1134"'))
		const report = await inspect(await zip.generateAsync({ type: 'uint8array' }))
		expect(check(report, 'page-margins').status).toBe('fail')
		expect(check(report, 'font').status).toBe('fail')
		expect(check(report, 'line-spacing').status).toBe('fail')
		expect(check(report, 'alignment').status).toBe('fail')
		expect(check(report, 'first-line').status).toBe('fail')
		expect(
			check(report, 'decorations')
				.evidence.map((item) => item.message)
				.join(''),
		).toContain('粗体')
	})

	test('空白页眉不误报，真实页眉和页码域会被检出', async () => {
		const empty = await inspect(await document({ header: 'empty' }))
		expect(check(empty, 'header-footer').status).toBe('pass')
		expect(check(empty, 'page-number').status).toBe('pass')
		const report = await inspect(
			await document({
				header: '某建筑公司',
				footer: '<w:p><w:fldSimple w:instr=" PAGE "/></w:p>',
			}),
		)
		expect(check(report, 'header-footer').status).toBe('fail')
		expect(check(report, 'page-number').status).toBe('fail')
	})

	test('校验标题编号并扫描联系方式、敏感词和作者属性', async () => {
		const report = await inspect(
			await document({
				body: `${paragraph('第一章 施工方案', '<w:pStyle w:val="Heading1"/>')}${paragraph('某建筑公司联系人 13812345678')}`,
				core: '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>张三</dc:creator></cp:coreProperties>',
			}),
			['某建筑公司', '张三'],
		)
		expect(check(report, 'headings').status).toBe('fail')
		expect(check(report, 'contact-info').status).toBe('warning')
		const contact = check(report, 'contact-info').evidence[0]
		expect(contact.location).toContain('正文 · “某建筑公司联系人')
		expect(contact.location).not.toMatch(/第\s*\d+\s*段/)
		expect(contact.context?.search).toContain('13812345678')
		expect(check(report, 'sensitive-words').status).toBe('fail')
		expect(check(report, 'metadata').status).toBe('fail')
	})

	test('手动分页不算空行，真实空段用前后文和搜索内容定位', async () => {
		const manualBreak = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
		const breakBefore = '<w:p><w:pPr><w:pageBreakBefore/></w:pPr></w:p>'
		const body = `${paragraph('空段前内容')}${manualBreak}${breakBefore}<w:p/>${paragraph('空段后内容')}`
		const report = await inspect(await document({ body }))
		const blank = check(report, 'blank-lines')
		expect(blank.status).toBe('fail')
		expect(blank.evidence).toHaveLength(1)
		const item = blank.evidence[0]
		expect(item.location).toBe('正文 · 空白处')
		expect(item.context?.previous).toContain('空段前内容')
		expect(item.context?.next).toContain('空段后内容')
		expect(item.context?.page).toContain('页码和行号需以 Word/WPS 为准')
		expect(item.context?.search).toBe('空段后内容')
		const text = reportToText(report)
		expect(text).toContain('前一内容：“空段前内容”')
		expect(text).toContain('后一内容：“空段后内容”')
		expect(text).toContain('在 Word/WPS 中按 Ctrl+F 搜索“空段后内容”')
		expect(text).not.toMatch(/第\s*\d+\s*段/)
		for (const result of report.checks) {
			for (const evidence of result.evidence) {
				expect(`${evidence.location ?? ''}${evidence.message}`).not.toMatch(/第\s*\d+\s*段/)
			}
		}
	})

	test('表格内问题显示表序号和单元格坐标', async () => {
		const body = `<w:tbl><w:tr><w:tc>${paragraph('表格错误内容', '', '<w:b/>')}</w:tc></w:tr></w:tbl>${paragraph('后续正文')}`
		const report = await inspect(await document({ body }))
		const item = check(report, 'decorations').evidence[0]
		expect(item.location).toContain('表 1 · 第 1 行第 1 列')
		expect(item.location).toContain('表格错误内容')
		expect(item.context?.search).toBe('表格错误内容')
	})

	test('报告彩色图片的文件名、正文位置和图题，并降级处理不可解析图片', async () => {
		const data = await document({ media: true })
		const colored = await inspectBidDocument(data, {
			fileName: 'image.docx',
			fileSize: data.length,
			imageAnalyzer: async () => ({ colored: true, coloredRatio: 0.42 }),
		})
		expect(check(colored, 'image-color').status).toBe('fail')
		const item = check(colored, 'image-color').evidence[0]
		expect(item.location).toBe('word/media/image1.png')
		expect(item.message).toContain('正文 · 图片/图形')
		expect(item.message).toContain('图1 施工平面图')
		expect(item.message).not.toMatch(/第\s*\d+\s*段/)
		expect(item.context?.search).toBe('图1 施工平面图')
		expect(reportToText(colored)).toContain(
			'搜索定位：在 Word/WPS 中按 Ctrl+F 搜索“图1 施工平面图”',
		)
		const unsupported = await inspectBidDocument(data, {
			fileName: 'image.docx',
			fileSize: data.length,
			imageAnalyzer: async () => {
				throw new Error('unsupported')
			},
		})
		expect(check(unsupported, 'image-color').status).toBe('warning')
		expect(check(unsupported, 'image-color').evidence[0].message).not.toMatch(/第\s*\d+\s*段/)
	})
})
