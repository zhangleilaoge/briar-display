import { DOMParser } from '@xmldom/xmldom'
import { createCheck, evidence, limited } from './checks'
import { type DocxPackage, loadDocx, mediaMimeType, readMedia } from './docx'
import { analyzeImage } from './images'
import { checkStructure } from './structure'
import type { BidFormatReport, CheckEvidence, FormatCheck, InspectOptions } from './types'
import { attr, child, descendants, paragraphText, truncateText, wordText } from './xml'

function maskContact(value: string): string {
	if (value.includes('@')) return value.replace(/^(.{2}).*(@.*)$/, '$1***$2')
	return value.replace(/(\d{3})\d+(\d{2})/g, '$1****$2')
}

function isChineseId(value: string): boolean {
	if (!/^\d{17}[\dXx]$/.test(value)) return false
	const date = value.slice(6, 14)
	const year = Number(date.slice(0, 4))
	const month = Number(date.slice(4, 6))
	const day = Number(date.slice(6, 8))
	const parsed = new Date(Date.UTC(year, month - 1, day))
	if (
		parsed.getUTCFullYear() !== year ||
		parsed.getUTCMonth() !== month - 1 ||
		parsed.getUTCDate() !== day
	)
		return false
	const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2]
	const checksum = weights.reduce((sum, weight, index) => sum + Number(value[index]) * weight, 0)
	return '10X98765432'[checksum % 11] === value[17].toUpperCase()
}

async function checkPrivacy(
	package_: DocxPackage,
	sensitiveWords: string[],
): Promise<FormatCheck[]> {
	const contacts: CheckEvidence[] = []
	const customWords: CheckEvidence[] = []
	const patterns = [
		{ label: '手机号', regex: /(?<!\d)1[3-9]\d{9}(?!\d)/g },
		{ label: '邮箱', regex: /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g },
		{ label: '固定电话', regex: /(?<!\d)(?:0\d{2,3}[-— ]?)?\d{7,8}(?!\d)/g },
		{ label: '身份证号', regex: /(?<!\d)\d{17}[\dXx](?!\d)/g },
	]
	const words = sensitiveWords.map((word) => word.trim().toLowerCase()).filter(Boolean)
	const paragraphs = descendants(package_.document.documentElement, 'p')
	for (const [index, paragraph] of paragraphs.entries()) {
		const text = paragraphText(paragraph).trim()
		if (!text) continue
		const where = package_.locations[index] ?? { label: '正文' }
		for (const pattern of patterns) {
			for (const match of text.matchAll(pattern.regex)) {
				if (pattern.label === '身份证号' && !isChineseId(match[0])) continue
				contacts.push(evidence(where, `检测到${pattern.label} ${maskContact(match[0])}`))
			}
		}
		for (const word of words) {
			if (text.toLowerCase().includes(word))
				customWords.push(evidence(where, `包含自定义敏感词“${word}”`))
		}
	}
	const metadata: CheckEvidence[] = []
	const metadataFail: CheckEvidence[] = []
	const coreEntry = package_.zip.file('docProps/core.xml')
	if (coreEntry) {
		const core = new DOMParser().parseFromString(await coreEntry.async('string'), 'application/xml')
		for (const name of [
			'creator',
			'lastModifiedBy',
			'title',
			'subject',
			'description',
			'keywords',
		]) {
			const node = descendants(core.documentElement, name)[0]
			const value = node?.textContent?.trim()
			if (value)
				metadata.push(
					evidence(`docProps/core.xml / ${name}`, `文档属性未清空：“${truncateText(value, 60)}”`),
				)
			if (value && words.some((word) => value.toLowerCase().includes(word))) {
				metadataFail.push(evidence(`docProps/core.xml / ${name}`, '文档属性命中自定义敏感词'))
			}
		}
	}
	const customEntry = package_.zip.file('docProps/custom.xml')
	if (customEntry) {
		const custom = new DOMParser().parseFromString(
			await customEntry.async('string'),
			'application/xml',
		)
		const properties = descendants(custom.documentElement, 'property')
		for (const property of properties.slice(0, 20)) {
			const name = property.getAttribute('name') ?? '未命名属性'
			const value = wordText(property) || property.textContent?.trim() || ''
			metadata.push(
				evidence(
					`docProps/custom.xml / ${name}`,
					`自定义属性“${truncateText(value, 60) || '（空）'}”建议清除`,
				),
			)
			if (words.some((word) => `${name} ${value}`.toLowerCase().includes(word))) {
				metadataFail.push(evidence(`docProps/custom.xml / ${name}`, '自定义属性命中敏感词'))
			}
		}
	}
	const customXml = Object.keys(package_.zip.files).filter((path) =>
		/^customXml\/item\d+\.xml$/.test(path),
	)
	if (customXml.length > 0)
		metadata.push(
			evidence(
				'customXml',
				`存在 ${customXml.length} 个自定义 XML 数据项，可能包含 WPS/插件标识，建议清除`,
			),
		)
	const revisions = ['ins', 'del', 'moveFrom', 'moveTo'].flatMap((name) =>
		descendants(package_.document.documentElement, name),
	)
	if (revisions.length > 0)
		metadata.push(
			evidence('修订记录', `存在 ${revisions.length} 处修订标记，提交前应接受/拒绝全部修订`),
		)
	const comments = package_.parts.get('word/comments.xml')
	if (comments && descendants(comments.documentElement, 'comment').length > 0) {
		metadata.push(
			evidence(
				'批注',
				`存在 ${descendants(comments.documentElement, 'comment').length} 条批注，可能泄露审阅人信息`,
			),
		)
	}
	return [
		createCheck({
			id: 'contact-info',
			title: '联系方式自动扫描',
			pass: '未检测到常见手机号、邮箱、固定电话或身份证号',
			warnings: limited(contacts),
		}),
		createCheck({
			id: 'sensitive-words',
			title: '自定义身份敏感词',
			pass: words.length
				? '未命中自定义企业名、人名或品牌词'
				: '未设置自定义词；可输入投标人名称、人名、品牌等再次检查',
			fail: limited(customWords),
		}),
		createCheck({
			id: 'metadata',
			title: '文档属性与隐藏信息',
			pass: '未发现作者、自定义属性、批注或修订记录',
			fail: limited(metadataFail),
			warnings: limited(metadata),
		}),
	]
}

async function checkImages(package_: DocxPackage, options: InspectOptions): Promise<FormatCheck> {
	const colored: CheckEvidence[] = []
	const unsupported: CheckEvidence[] = []
	const analyzer = options.imageAnalyzer ?? analyzeImage
	for (const [index, path] of package_.media.entries()) {
		options.onProgress?.({
			stage: '检查图片是否黑白',
			current: index + 1,
			total: package_.media.length,
		})
		const references = package_.imageReferences.get(path) ?? []
		const positions = references
			.slice(0, 4)
			.map((reference) => `${reference.location.label}（${reference.context}）`)
			.join('；')
		const location = { label: path, context: references[0]?.location.context }
		try {
			const analysis = await analyzer(await readMedia(package_, path), mediaMimeType(path))
			if (analysis.colored) {
				colored.push(
					evidence(
						location,
						`明显彩色像素占 ${(analysis.coloredRatio * 100).toFixed(1)}%${positions ? `；位置：${positions}` : '；未定位到正文引用'}`,
					),
				)
			}
		} catch (error) {
			const reason = error instanceof Error ? error.message : '未知解码错误'
			unsupported.push(
				evidence(
					location,
					`当前浏览器无法解析该${mediaMimeType(path)}图片（${reason}），请在 Word 中人工确认黑白、无阴影渐变${positions ? `；位置：${positions}` : ''}`,
				),
			)
		}
	}
	return createCheck({
		id: 'image-color',
		title: '图片黑白检查',
		pass: package_.media.length
			? `${package_.media.length} 张嵌入图片未检出明显彩色`
			: '文档没有嵌入图片',
		fail: limited(colored, 150),
		warnings: limited(unsupported),
	})
}

function checkBackground(package_: DocxPackage): FormatCheck {
	const background = child(package_.document.documentElement, 'background')
	const color = attr(background, 'color')?.toUpperCase()
	const problems =
		color && !['FFFFFF', 'AUTO'].includes(color)
			? [evidence('文档背景', `背景色为 ${color}，应为白色`)]
			: []
	return createCheck({
		id: 'background',
		title: '白色页面背景',
		pass: '页面背景为白色/默认白色',
		fail: problems,
	})
}

function manualReview(): FormatCheck {
	return createCheck({
		id: 'manual-review',
		title: '必须人工复核的项目',
		pass: '',
		warnings: [
			evidence(
				'封面 / 封底',
				'自动规则未可靠识别分页视觉结构；请确认封面仅含项目名称、标段和“技术标暗标”，封底空白',
			),
			evidence(
				'图片内部',
				'像素检查不能识别图片中的企业名称、人名、联系方式、徽标或水印，请逐张查看',
			),
			evidence(
				'最终渲染',
				'请在最终使用的 Word/WPS 版本中检查分页、空白页、图表居中、字体替换及打印效果',
			),
		],
	})
}

export async function inspectBidDocument(
	data: ArrayBuffer | Uint8Array,
	options: InspectOptions,
): Promise<BidFormatReport> {
	options.onProgress?.({ stage: '正在读取 DOCX 结构' })
	let package_: DocxPackage
	try {
		package_ = await loadDocx(data)
	} catch (error) {
		throw new Error(
			`无法读取该 DOCX：${error instanceof Error ? error.message : '文件损坏或格式不受支持'}`,
		)
	}
	options.onProgress?.({ stage: '正在检查页面与文字格式' })
	const checks = [
		...checkStructure(package_),
		checkBackground(package_),
		...(await checkPrivacy(package_, options.sensitiveWords ?? [])),
	]
	checks.push(await checkImages(package_, options))
	checks.push(manualReview())
	const paragraphs = descendants(package_.document.documentElement, 'p')
	return {
		fileName: options.fileName,
		fileSize: options.fileSize,
		checks,
		stats: {
			paragraphs: paragraphs.length,
			tables: descendants(package_.document.documentElement, 'tbl').length,
			sections: Math.max(1, descendants(package_.document.documentElement, 'sectPr').length),
			images: package_.media.length,
			characters: paragraphs.reduce(
				(total, paragraph) => total + paragraphText(paragraph).replace(/\s/g, '').length,
				0,
			),
		},
	}
}
