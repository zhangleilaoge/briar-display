import { createCheck, evidence, limited } from './checks'
import type { DocxPackage } from './docx'
import { formatNode, formatValue, paragraphFormat, runFormat } from './styles'
import type { FormatCheck } from './types'
import {
	attr,
	child,
	descendants,
	hasAncestor,
	isFalse,
	paragraphText,
	parseNumber,
	truncateText,
	wordText,
} from './xml'

const HEADING_PATTERNS = [/^[一二三四五六七八九十百]+、/, /^\d+、/, /^\d+\.\d+(?:、|\s|\.)/]
const CAPTION_PATTERN = /^(?:附表|附图|图|表)\s*[一二三四五六七八九十百\d]+/

function enabled(properties: Element[], name: string): boolean {
	const node = formatNode(properties, name)
	return node !== null && !isFalse(attr(node, 'val'))
}

function headingLevel(styleName: string | null, outline: string | null): number | null {
	const match = styleName?.match(/^(?:heading|标题)\s*([1-9])/i)
	if (match) return Number(match[1])
	const level = parseNumber(outline)
	return level !== null && level < 9 ? level + 1 : null
}

function instructionText(document: Document): string {
	const complex = descendants(document.documentElement, 'instrText')
		.map((node) => node.textContent ?? '')
		.join(' ')
	const simple = descendants(document.documentElement, 'fldSimple')
		.map((node) => attr(node, 'instr') ?? '')
		.join(' ')
	return `${complex} ${simple}`
}

function checkSections(package_: DocxPackage): FormatCheck[] {
	const sizeProblems = []
	const marginProblems = []
	const sections = descendants(package_.document.documentElement, 'sectPr')
	const expectedMargins = { top: 1417, right: 1417, bottom: 1417, left: 1701 }
	for (const [index, section] of sections.entries()) {
		const size = child(section, 'pgSz')
		const width = parseNumber(attr(size, 'w'))
		const height = parseNumber(attr(size, 'h'))
		const orientation = attr(size, 'orient')
		if (
			width === null ||
			height === null ||
			Math.abs(width - 11906) > 3 ||
			Math.abs(height - 16838) > 3 ||
			orientation === 'landscape'
		) {
			sizeProblems.push(
				evidence(
					`第 ${index + 1} 节`,
					`页面为 ${width ?? '未知'} × ${height ?? '未知'} twips，方向 ${orientation ?? 'portrait'}；应为 A4 纵向（11906 × 16838）`,
				),
			)
		}
		const margins = child(section, 'pgMar')
		for (const [name, expected] of Object.entries(expectedMargins)) {
			const actual = parseNumber(attr(margins, name))
			if (actual === null || Math.abs(actual - expected) > 3) {
				const labels: Record<string, string> = { top: '上', right: '右', bottom: '下', left: '左' }
				marginProblems.push(
					evidence(
						`第 ${index + 1} 节`,
						`${labels[name]}页边距为 ${actual ?? '未设置'} twips，应为约 ${expected} twips（${expected === 1701 ? '3' : '2.5'}cm）`,
					),
				)
			}
		}
	}
	if (sections.length === 0)
		sizeProblems.push(evidence('文档', '未找到节属性，无法确认 A4 页面设置'))
	return [
		createCheck({
			id: 'page-size',
			title: 'A4 纵向页面',
			pass: `${sections.length} 个节均为 A4 纵向`,
			fail: limited(sizeProblems),
		}),
		createCheck({
			id: 'page-margins',
			title: '页边距',
			pass: '上/下/右 2.5cm，左 3cm',
			fail: limited(marginProblems),
		}),
	]
}

function checkParagraphs(package_: DocxPackage): FormatCheck[] {
	const fontProblems = []
	const spacingProblems = []
	const alignmentProblems = []
	const indentProblems = []
	const characterProblems = []
	const decorationProblems = []
	const headingProblems = []
	const blankProblems = []
	const bulletProblems = []
	const paragraphs = descendants(package_.document.documentElement, 'p')
	const lastContentIndex = paragraphs.findLastIndex(
		(paragraph) =>
			paragraphText(paragraph).trim() ||
			descendants(paragraph, 'drawing').length ||
			descendants(paragraph, 'pict').length,
	)
	for (const [index, paragraph] of paragraphs.entries()) {
		const text = paragraphText(paragraph).trim()
		const format = paragraphFormat(paragraph, package_.styles)
		const inTable = hasAncestor(paragraph, 'tc')
		const hasDrawing =
			descendants(paragraph, 'drawing').length > 0 || descendants(paragraph, 'pict').length > 0
		const level = headingLevel(format.styleName, formatValue(format.pPr, 'outlineLvl'))
		const numberedHeading = HEADING_PATTERNS.some((pattern) => pattern.test(text))
		const caption = CAPTION_PATTERN.test(text) || /^(caption|题注)/i.test(format.styleName ?? '')
		const where = package_.locations[index] ?? { label: '正文' }
		const properties = child(paragraph, 'pPr')
		const sectionBreak = child(properties, 'sectPr') !== null
		const pageBreakBefore = child(properties, 'pageBreakBefore')
		const hasPageBreak =
			descendants(paragraph, 'br').some((br) => attr(br, 'type') === 'page') ||
			(pageBreakBefore !== null && !isFalse(attr(pageBreakBefore, 'val')))
		if (
			!text &&
			!hasDrawing &&
			!inTable &&
			!sectionBreak &&
			!hasPageBreak &&
			index < lastContentIndex
		) {
			blankProblems.push(
				evidence(where, '正文存在额外空段；手动分页、分节、表格结构空段与文档末尾空段不计入'),
			)
		}
		if (!text) continue
		if (formatNode(format.pPr, 'numPr')) {
			bulletProblems.push(
				evidence(where, '使用了自动编号或项目符号，请确认未使用规范禁止的项目符号'),
			)
		}
		if (level !== null && !caption) {
			const expected = HEADING_PATTERNS[level - 1]
			if (level > 3 || !expected?.test(text)) {
				headingProblems.push(
					evidence(
						where,
						`${level > 3 ? `${level} 级标题` : `${level} 级标题编号`}不符合规范；一级“一、”，二级“1、”，三级“1.1”`,
					),
				)
			}
		} else if (/^第[一二三四五六七八九十百\d]+[章节]/.test(text)) {
			headingProblems.push(evidence(where, '章节式编号不在三级标题编号规范内'))
		}
		const line = parseNumber(formatValue(format.pPr, 'spacing', 'line'))
		const lineRule = formatValue(format.pPr, 'spacing', 'lineRule')
		if (line !== 360 || (lineRule !== null && lineRule !== 'auto')) {
			spacingProblems.push(
				evidence(
					where,
					`行距为 ${line ?? '默认'} / ${lineRule ?? 'auto'}；应为 360 / auto（1.5 倍）`,
				),
			)
		}
		if (
			!inTable &&
			!hasDrawing &&
			level === null &&
			!numberedHeading &&
			!caption &&
			!hasAncestor(paragraph, 'txbxContent')
		) {
			const alignment = formatValue(format.pPr, 'jc') ?? 'left'
			if (!['left', 'start'].includes(alignment)) {
				alignmentProblems.push(evidence(where, `正文对齐方式为 ${alignment}，应为左对齐`))
			}
			const indentation = formatNode(format.pPr, 'ind')
			const firstLineChars = parseNumber(formatValue(format.pPr, 'ind', 'firstLineChars'))
			const firstLine = parseNumber(formatValue(format.pPr, 'ind', 'firstLine'))
			const hanging =
				formatValue(format.pPr, 'ind', 'hanging') ?? formatValue(format.pPr, 'ind', 'hangingChars')
			const validCharacters = firstLineChars !== null && Math.abs(firstLineChars - 200) <= 1
			const validTwips = firstLine !== null && Math.abs(firstLine - 560) <= 2
			if (indentation === null || (!validCharacters && !validTwips) || hanging !== null) {
				indentProblems.push(
					evidence(
						where,
						`首行缩进为 ${firstLineChars ?? firstLine ?? '未设置'}；应为 2 字符（firstLineChars=200）或约 560 twips`,
					),
				)
			}
		}
		for (const run of descendants(paragraph, 'r')) {
			const runText = wordText(run)
			if (!runText.trim()) continue
			const properties = runFormat(run, format, package_.styles)
			const runWhere = {
				...where,
				label: `${where.label} / “${truncateText(runText, 24)}”`,
			}
			const font =
				formatValue(properties, 'rFonts', 'eastAsia') ?? formatValue(properties, 'rFonts', 'ascii')
			if (!font || !['宋体', 'SimSun'].includes(font)) {
				fontProblems.push(evidence(runWhere, `中文字体为 ${font ?? '未明确设置'}，应为宋体`))
			}
			const size = parseNumber(formatValue(properties, 'sz'))
			if (size !== 28)
				fontProblems.push(
					evidence(
						runWhere,
						`字号为 ${size === null ? '未明确设置' : `${size / 2}pt`}，应为四号（14pt）`,
					),
				)
			const characterSpacing = parseNumber(formatValue(properties, 'spacing'))
			const scale = parseNumber(formatValue(properties, 'w'))
			if (characterSpacing !== null && characterSpacing !== 0)
				characterProblems.push(evidence(runWhere, `字距为 ${characterSpacing}，应为标准（0）`))
			if (scale !== null && scale !== 100)
				characterProblems.push(evidence(runWhere, `字符缩放为 ${scale}%，应为 100%`))
			const color = formatValue(properties, 'color')?.toUpperCase()
			if (color && !['000000', 'AUTO'].includes(color))
				decorationProblems.push(evidence(runWhere, `文字颜色为 ${color}，应为黑色`))
			const highlight = formatValue(properties, 'highlight')
			if (highlight && highlight !== 'none')
				decorationProblems.push(evidence(runWhere, `存在文字突出显示（${highlight}）`))
			const shading = formatValue(properties, 'shd', 'fill')?.toUpperCase()
			if (shading && !['AUTO', 'FFFFFF', 'NIL'].includes(shading))
				decorationProblems.push(evidence(runWhere, `文字底纹为 ${shading}，应为白色/无底纹`))
			if (enabled(properties, 'b') || enabled(properties, 'bCs'))
				decorationProblems.push(evidence(runWhere, '存在粗体'))
			if (enabled(properties, 'i') || enabled(properties, 'iCs'))
				decorationProblems.push(evidence(runWhere, '存在斜体'))
			const underline = formatValue(properties, 'u')
			if (underline && !isFalse(underline))
				decorationProblems.push(evidence(runWhere, `存在下划线（${underline}）`))
			if (enabled(properties, 'strike') || enabled(properties, 'dstrike'))
				decorationProblems.push(evidence(runWhere, '存在删除线'))
			if (['outline', 'shadow', 'emboss', 'imprint'].some((name) => enabled(properties, name)))
				decorationProblems.push(evidence(runWhere, '存在轮廓、阴影或其他文字效果'))
		}
	}
	return [
		createCheck({
			id: 'font',
			title: '宋体四号',
			pass: '可见文字均为宋体四号（含继承样式）',
			fail: limited(fontProblems),
		}),
		createCheck({
			id: 'line-spacing',
			title: '1.5 倍行距',
			pass: '所有文字段落均为 1.5 倍行距',
			fail: limited(spacingProblems),
		}),
		createCheck({
			id: 'alignment',
			title: '正文左对齐',
			pass: '普通正文均为左对齐；标题、图题和表格单元格单独判断',
			fail: limited(alignmentProblems),
		}),
		createCheck({
			id: 'first-line',
			title: '首行缩进 2 字符',
			pass: '普通正文首行缩进均为 2 字符',
			fail: limited(indentProblems),
		}),
		createCheck({
			id: 'character-spacing',
			title: '标准字距与缩放',
			pass: '字距为标准，字符缩放为 100%',
			fail: limited(characterProblems),
		}),
		createCheck({
			id: 'decorations',
			title: '黑字与禁用装饰',
			pass: '未发现彩色文字、粗斜体、下划线或文字底纹',
			fail: limited(decorationProblems),
		}),
		createCheck({
			id: 'headings',
			title: '三级标题编号',
			pass: '标题样式编号符合“一、 / 1、 / 1.1”规则',
			fail: limited(headingProblems),
		}),
		createCheck({
			id: 'blank-lines',
			title: '无额外空行',
			pass: '未发现正文额外空段',
			fail: limited(blankProblems),
		}),
		createCheck({
			id: 'bullets',
			title: '项目符号',
			pass: '未发现自动编号或项目符号',
			fail: limited(bulletProblems),
		}),
	]
}

function checkSpecialContent(package_: DocxPackage): FormatCheck[] {
	const headerProblems = []
	const pageProblems = []
	const tocProblems = []
	const effectProblems = []
	for (const [path, part] of package_.parts) {
		if (!/^word\/(?:header|footer)\d*\.xml$/.test(path)) continue
		const text = descendants(part.documentElement, 't')
			.map((node) => node.textContent ?? '')
			.join('')
			.trim()
		const drawings =
			descendants(part.documentElement, 'drawing').length +
			descendants(part.documentElement, 'pict').length
		if (text || drawings)
			headerProblems.push(
				evidence(
					path,
					`页眉/页脚含${text ? `文字“${truncateText(text)}”` : ''}${drawings ? ` ${drawings} 个图形` : ''}`,
				),
			)
		const instructions = instructionText(part)
		if (/\b(?:PAGE|NUMPAGES|SECTIONPAGES)\b/i.test(instructions))
			pageProblems.push(evidence(path, '检测到 PAGE / NUMPAGES 等页码域'))
	}
	const bodyInstructions = instructionText(package_.document)
	if (/\b(?:PAGE|NUMPAGES|SECTIONPAGES)\b/i.test(bodyInstructions))
		pageProblems.push(evidence('正文', '检测到 PAGE / NUMPAGES 等页码域'))
	if (/\bTOC\b/i.test(bodyInstructions)) tocProblems.push(evidence('正文', '检测到 TOC 自动目录域'))
	for (const paragraph of descendants(package_.document.documentElement, 'p')) {
		const text = paragraphText(paragraph).trim()
		if (text === '目录')
			tocProblems.push(evidence('正文', '检测到“目录”标题，请确认是否需要删除目录页'))
	}
	for (const name of ['gradFill', 'outerShdw', 'glow', 'reflection']) {
		for (const element of descendants(package_.document.documentElement, name)) {
			const paragraph = element.parentNode
			effectProblems.push(
				evidence('图形效果', `检测到 ${name}（渐变、阴影或发光效果）${paragraph ? '' : ''}`),
			)
		}
	}
	for (const element of descendants(package_.document.documentElement, 'txbxContent')) {
		effectProblems.push(
			evidence('文本框', `检测到文本框/艺术字内容“${truncateText(wordText(element))}”`),
		)
	}
	return [
		createCheck({
			id: 'header-footer',
			title: '无页眉页脚内容',
			pass: '页眉/页脚为空；仅有空白引用不计为违规',
			fail: limited(headerProblems),
		}),
		createCheck({
			id: 'page-number',
			title: '无页码域',
			pass: '未检测到页码域；仅页码格式设置不会误报',
			fail: limited(pageProblems),
		}),
		createCheck({
			id: 'toc',
			title: '无目录',
			pass: '未检测到目录域或目录标题',
			fail: limited(tocProblems),
		}),
		createCheck({
			id: 'drawing-effects',
			title: '图形与文字效果',
			pass: '未检测到渐变、阴影、发光或文本框',
			fail: limited(effectProblems),
		}),
	]
}

export function checkStructure(package_: DocxPackage): FormatCheck[] {
	return [
		...checkSections(package_),
		...checkParagraphs(package_),
		...checkSpecialContent(package_),
	]
}
