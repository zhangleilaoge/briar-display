import type { CheckEvidence, FormatCheck } from './types'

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

export function evidence(location: string, message: string): CheckEvidence {
	return { location, message }
}

export function limited<T>(items: T[], limit = 80): T[] {
	return items.slice(0, limit)
}
