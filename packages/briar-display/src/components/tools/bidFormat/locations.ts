import type { EvidenceContext, EvidenceLocation } from './types'
import { ancestor, attr, child, children, descendants, paragraphText, truncateText } from './xml'

const HEADING_PATTERN =
	/^(?:[一二三四五六七八九十百]+、|\d+、|\d+\.\d+(?:、|\s|\.)|附[图表]|第[一二三四五六七八九十百\d]+[章节])/

function normalizedText(paragraph: Element): string {
	return paragraphText(paragraph).replace(/\s+/g, ' ').trim()
}

function isHeading(paragraph: Element, text: string): boolean {
	if (!text) return false
	const style = attr(child(child(paragraph, 'pPr'), 'pStyle'), 'val')
	return /^(?:heading|标题)/i.test(style ?? '') || HEADING_PATTERN.test(text)
}

function tableLocation(paragraph: Element, tables: Element[]): string | null {
	const cell = ancestor(paragraph, 'tc')
	if (!cell) return null
	const row = ancestor(cell, 'tr')
	const table = ancestor(cell, 'tbl')
	if (!row || !table) return '表格内'
	const tableIndex = tables.indexOf(table) + 1
	const rowIndex = children(table, 'tr').indexOf(row) + 1
	const cellIndex = children(row, 'tc').indexOf(cell) + 1
	if (tableIndex < 1 || rowIndex < 1 || cellIndex < 1) return '表格内'
	return `表 ${tableIndex} · 第 ${rowIndex} 行第 ${cellIndex} 列`
}

export function locateParagraphs(document: Document): EvidenceLocation[] {
	const paragraphs = descendants(document.documentElement, 'p')
	const tables = descendants(document.documentElement, 'tbl')
	const texts = paragraphs.map(normalizedText)
	const drawings = paragraphs.map(
		(paragraph) => descendants(paragraph, 'drawing').length + descendants(paragraph, 'pict').length,
	)
	const previousText: number[] = []
	const nextText: number[] = []
	const headings: string[] = []
	const pages: number[] = []
	let previous = -1
	let next = paragraphs.length
	let heading = ''
	let page = 1
	for (const [index, paragraph] of paragraphs.entries()) {
		previousText[index] = previous
		if (texts[index]) previous = index
		if (isHeading(paragraph, texts[index])) heading = texts[index]
		headings[index] = heading
		pages[index] = page
		page += descendants(paragraph, 'lastRenderedPageBreak').length
	}
	for (let index = paragraphs.length - 1; index >= 0; index--) {
		nextText[index] = next
		if (texts[index]) next = index
	}
	const hasRenderedPagination = page > 1
	return paragraphs.map((paragraph, index) => {
		const text = texts[index]
		const empty = !text && drawings[index] === 0
		const container =
			tableLocation(paragraph, tables) ?? (ancestor(paragraph, 'txbxContent') ? '文本框' : '正文')
		const content = text ? `“${truncateText(text, 56)}”` : drawings[index] ? '图片/图形' : '空白处'
		const contextText = (target: number) =>
			`${ancestor(paragraphs[target], 'tc') ? '表格内 · ' : ''}“${truncateText(texts[target], 60)}”`
		const searchSource = text || texts[nextText[index]] || texts[previousText[index]] || ''
		const context: EvidenceContext = {
			heading: headings[index] ? truncateText(headings[index], 60) : undefined,
			page: hasRenderedPagination
				? `约第 ${pages[index]} 页（按 DOCX 保存的分页标记）；行号需以 Word/WPS 为准`
				: 'DOCX 未保存完整分页标记，页码和行号需以 Word/WPS 为准',
			previous: empty && previousText[index] >= 0 ? contextText(previousText[index]) : undefined,
			next: empty && nextText[index] < paragraphs.length ? contextText(nextText[index]) : undefined,
			search: searchSource ? searchSource.slice(0, 32) : undefined,
		}
		return { label: `${container} · ${content}`, context }
	})
}
