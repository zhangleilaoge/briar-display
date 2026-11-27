import { DOMParser } from '@xmldom/xmldom'
import JSZip from 'jszip'
import { locateParagraphs } from './locations'
import type { EvidenceLocation } from './types'
import { REL_NS, WORD_NS, ancestor, attr, descendants, paragraphText, truncateText } from './xml'

export interface ImageReference {
	path: string
	location: EvidenceLocation
	context: string
}

export interface DocxPackage {
	zip: JSZip
	document: Document
	styles: Document | null
	parts: Map<string, Document>
	media: string[]
	locations: EvidenceLocation[]
	imageReferences: Map<string, ImageReference[]>
}

function parseXml(xml: string, part: string): Document {
	const document = new DOMParser().parseFromString(xml, 'application/xml')
	if (!document.documentElement || document.getElementsByTagName('parsererror').length > 0) {
		throw new Error(`无法解析 ${part}`)
	}
	return document
}

async function readPart(zip: JSZip, path: string): Promise<Document | null> {
	const entry = zip.file(path)
	return entry ? parseXml(await entry.async('string'), path) : null
}

function normalizeTarget(target: string): string {
	if (target.startsWith('/')) return target.slice(1)
	if (target.startsWith('word/')) return target
	return `word/${target.replace(/^\.\//, '')}`
}

async function readImageReferences(
	zip: JSZip,
	document: Document,
	locations: EvidenceLocation[],
): Promise<Map<string, ImageReference[]>> {
	const result = new Map<string, ImageReference[]>()
	const relationships = await readPart(zip, 'word/_rels/document.xml.rels')
	if (!relationships) return result
	const targets = new Map<string, string>()
	for (const relationship of descendants(relationships.documentElement, 'Relationship')) {
		const id = relationship.getAttribute('Id')
		const target = relationship.getAttribute('Target')
		if (id && target && relationship.getAttribute('TargetMode') !== 'External') {
			targets.set(id, normalizeTarget(target))
		}
	}
	const paragraphs = descendants(document.documentElement, 'p')
	const paragraphIndexes = new Map<Element, number>()
	paragraphs.forEach((paragraph, index) => paragraphIndexes.set(paragraph, index))
	const references = [
		...descendants(document.documentElement, 'blip').map((element) => ({
			element,
			id: attr(element, 'embed', REL_NS),
		})),
		...descendants(document.documentElement, 'imagedata').map((element) => ({
			element,
			id: attr(element, 'id', REL_NS),
		})),
	]
	for (const { element, id } of references) {
		const path = id ? targets.get(id) : undefined
		if (!path) continue
		const paragraph = ancestor(element, 'p') ?? ancestor(element, 'txbxContent')
		const index = paragraph ? paragraphIndexes.get(paragraph) : undefined
		const currentText = paragraph ? paragraphText(paragraph).trim() : ''
		let context = currentText
		if (!context && index !== undefined) {
			for (const candidate of [paragraphs[index + 1], paragraphs[index - 1]]) {
				const text = candidate ? paragraphText(candidate).trim() : ''
				if (text) {
					context = text
					break
				}
			}
		}
		const list = result.get(path) ?? []
		list.push({
			path,
			location: (index !== undefined ? locations[index] : undefined) ?? {
				label: '正文 · 图片/图形',
			},
			context: truncateText(context, 60) || '未标注图题',
		})
		result.set(path, list)
	}
	return result
}

export async function loadDocx(data: ArrayBuffer | Uint8Array): Promise<DocxPackage> {
	const zip = await JSZip.loadAsync(data)
	const document = await readPart(zip, 'word/document.xml')
	if (!document || document.documentElement.namespaceURI !== WORD_NS) {
		throw new Error('不是有效的 DOCX 文档')
	}
	const styles = await readPart(zip, 'word/styles.xml')
	const parts = new Map<string, Document>()
	for (const path of Object.keys(zip.files)) {
		if (
			/^word\/(?:header|footer)\d*\.xml$/.test(path) ||
			['word/footnotes.xml', 'word/endnotes.xml', 'word/comments.xml'].includes(path)
		) {
			const part = await readPart(zip, path)
			if (part) parts.set(path, part)
		}
	}
	const media = Object.keys(zip.files).filter(
		(path) => path.startsWith('word/media/') && !zip.files[path].dir,
	)
	const locations = locateParagraphs(document)
	const imageReferences = await readImageReferences(zip, document, locations)
	return { zip, document, styles, parts, media, locations, imageReferences }
}

export async function readMedia(package_: DocxPackage, path: string): Promise<Uint8Array> {
	const entry = package_.zip.file(path)
	if (!entry) throw new Error(`找不到图片 ${path}`)
	return entry.async('uint8array')
}

export function mediaMimeType(path: string): string {
	const extension = path.split('.').pop()?.toLowerCase()
	const types: Record<string, string> = {
		png: 'image/png',
		jpg: 'image/jpeg',
		jpeg: 'image/jpeg',
		gif: 'image/gif',
		webp: 'image/webp',
		bmp: 'image/bmp',
		svg: 'image/svg+xml',
	}
	return extension ? (types[extension] ?? 'application/octet-stream') : 'application/octet-stream'
}
