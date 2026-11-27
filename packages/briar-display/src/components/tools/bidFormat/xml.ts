export const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
export const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
export const DRAWING_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main'

export function children(element: Element, localName?: string): Element[] {
	const result: Element[] = []
	for (let i = 0; i < element.childNodes.length; i++) {
		const node = element.childNodes.item(i)
		if (node.nodeType === 1 && (!localName || (node as Element).localName === localName)) {
			result.push(node as Element)
		}
	}
	return result
}

export function child(element: Element | null, localName: string): Element | null {
	return element ? (children(element, localName)[0] ?? null) : null
}

export function descendants(element: Element, localName?: string): Element[] {
	const result: Element[] = []
	const visit = (node: Element) => {
		for (const item of children(node)) {
			if (!localName || item.localName === localName) result.push(item)
			visit(item)
		}
	}
	visit(element)
	return result
}

export function attr(element: Element | null, name: string, namespace = WORD_NS): string | null {
	if (!element) return null
	const namespaced = element.getAttributeNS(namespace, name)
	if (namespaced) return namespaced
	return element.getAttribute(name) || null
}

export function isFalse(value: string | null): boolean {
	return value === '0' || value === 'false' || value === 'off' || value === 'none'
}

export function wordText(element: Element): string {
	return descendants(element, 't')
		.map((node) => node.textContent ?? '')
		.join('')
}

export function paragraphText(paragraph: Element): string {
	const parts: string[] = []
	const visit = (node: Element) => {
		for (const item of children(node)) {
			if (item.localName === 't') parts.push(item.textContent ?? '')
			else if (item.localName === 'tab') parts.push('\t')
			else if (item.localName === 'br') parts.push('\n')
			else visit(item)
		}
	}
	visit(paragraph)
	return parts.join('')
}

export function hasAncestor(element: Element, localName: string): boolean {
	let current = element.parentNode
	while (current) {
		if (current.nodeType === 1 && (current as Element).localName === localName) return true
		current = current.parentNode
	}
	return false
}

export function ancestor(element: Element, localName: string): Element | null {
	let current = element.parentNode
	while (current) {
		if (current.nodeType === 1 && (current as Element).localName === localName)
			return current as Element
		current = current.parentNode
	}
	return null
}

export function firstDescendant(element: Element, localName: string): Element | null {
	return descendants(element, localName)[0] ?? null
}

export function parseNumber(value: string | null): number | null {
	if (value === null || value.trim() === '') return null
	const parsed = Number(value)
	return Number.isFinite(parsed) ? parsed : null
}

export function truncateText(value: string, length = 80): string {
	const normalized = value.replace(/\s+/g, ' ').trim()
	return normalized.length > length ? `${normalized.slice(0, length)}…` : normalized
}
