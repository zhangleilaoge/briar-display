import { attr, child, children } from './xml'

export interface ParagraphFormat {
	pPr: Element[]
	rPr: Element[]
	styleId: string | null
	styleName: string | null
}

function styleId(style: Element): string | null {
	return attr(style, 'styleId')
}

function styleChain(styles: Document | null, id: string | null, type: string): Element[] {
	if (!styles || !id) return []
	const byId = new Map<string, Element>()
	for (const style of children(styles.documentElement, 'style')) {
		const styleIdValue = styleId(style)
		if (styleIdValue) byId.set(styleIdValue, style)
	}
	const chain: Element[] = []
	const visited = new Set<string>()
	let currentId: string | null = id
	while (currentId && !visited.has(currentId)) {
		visited.add(currentId)
		const style = byId.get(currentId)
		if (!style) break
		chain.unshift(style)
		currentId = attr(child(style, 'basedOn'), 'val')
	}
	return chain.filter((style) => attr(style, 'type') === type)
}

function defaultStyleId(styles: Document | null, type: string): string | null {
	if (!styles) return null
	for (const style of children(styles.documentElement, 'style')) {
		if (attr(style, 'type') === type && attr(style, 'default') === '1') return styleId(style)
	}
	return null
}

function defaultProperties(styles: Document | null, name: 'pPrDefault' | 'rPrDefault'): Element[] {
	if (!styles) return []
	const defaults = child(styles.documentElement, 'docDefaults')
	const container = child(defaults, name)
	const properties = container ? child(container, name === 'pPrDefault' ? 'pPr' : 'rPr') : null
	return properties ? [properties] : []
}

function directProperties(paragraph: Element, name: 'pPr' | 'rPr'): Element[] {
	const paragraphProperties = child(paragraph, 'pPr')
	const value = name === 'pPr' ? paragraphProperties : child(paragraphProperties, 'rPr')
	return value ? [value] : []
}

export function paragraphFormat(paragraph: Element, styles: Document | null): ParagraphFormat {
	const directStyleId = attr(child(child(paragraph, 'pPr'), 'pStyle'), 'val')
	const id = directStyleId ?? defaultStyleId(styles, 'paragraph')
	const chain = styleChain(styles, id, 'paragraph')
	const pPr = [...defaultProperties(styles, 'pPrDefault')]
	const rPr = [...defaultProperties(styles, 'rPrDefault')]
	for (const style of chain) {
		const paragraphProperties = child(style, 'pPr')
		const runProperties = child(style, 'rPr')
		if (paragraphProperties) pPr.push(paragraphProperties)
		if (runProperties) rPr.push(runProperties)
	}
	pPr.push(...directProperties(paragraph, 'pPr'))
	rPr.push(...directProperties(paragraph, 'rPr'))
	let styleName: string | null = null
	if (chain.length > 0) styleName = attr(child(chain[chain.length - 1], 'name'), 'val')
	return { pPr, rPr, styleId: id, styleName }
}

export function runFormat(
	run: Element,
	paragraph: ParagraphFormat,
	styles: Document | null,
): Element[] {
	const characterStyleId = attr(child(child(run, 'rPr'), 'rStyle'), 'val')
	const chain = styleChain(styles, characterStyleId, 'character')
	const result = [...paragraph.rPr]
	for (const style of chain) {
		const properties = child(style, 'rPr')
		if (properties) result.push(properties)
	}
	const direct = child(run, 'rPr')
	if (direct) result.push(direct)
	return result
}

export function formatNode(properties: Element[], name: string): Element | null {
	for (let index = properties.length - 1; index >= 0; index--) {
		const node = child(properties[index], name)
		if (node) return node
	}
	return null
}

export function formatValue(properties: Element[], name: string, attribute = 'val'): string | null {
	for (let index = properties.length - 1; index >= 0; index--) {
		const value = attr(child(properties[index], name), attribute)
		if (value !== null) return value
	}
	return null
}
