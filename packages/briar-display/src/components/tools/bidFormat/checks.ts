import type { CheckEvidence, EvidenceLocation, FormatCheck } from './types'

interface CheckInput {
	id: string
	title: string
	pass: string
	fail?: CheckEvidence[]
	warnings?: CheckEvidence[]
}

export function createCheck({
	id,
	title,
	pass,
	fail = [],
	warnings = [],
}: CheckInput): FormatCheck {
	if (fail.length > 0) {
		return {
			id,
			title,
			status: 'fail',
			summary: `已列出 ${fail.length} 项明确问题${warnings.length > 0 ? `，另有 ${warnings.length} 项需复核` : ''}`,
			evidence: [...fail, ...warnings],
		}
	}
	if (warnings.length > 0) {
		return {
			id,
			title,
			status: 'warning',
			summary: `已列出 ${warnings.length} 项需人工复核`,
			evidence: warnings,
		}
	}
	return { id, title, status: 'pass', summary: pass, evidence: [] }
}

export function evidence(location: string | EvidenceLocation, message: string): CheckEvidence {
	return typeof location === 'string'
		? { location, message }
		: { location: location.label, message, context: location.context }
}

export function limited<T>(items: T[], limit = 80): T[] {
	return items.slice(0, limit)
}
