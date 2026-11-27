export type CheckStatus = 'pass' | 'warning' | 'fail'

export interface EvidenceContext {
	heading?: string
	page?: string
	previous?: string
	next?: string
	search?: string
}

export interface EvidenceLocation {
	label: string
	context?: EvidenceContext
}

export interface CheckEvidence {
	location?: string
	message: string
	context?: EvidenceContext
}

export interface FormatCheck {
	id: string
	title: string
	status: CheckStatus
	summary: string
	evidence: CheckEvidence[]
}

export interface DocumentStats {
	paragraphs: number
	tables: number
	sections: number
	images: number
	characters: number
}

export interface BidFormatReport {
	fileName: string
	fileSize: number
	checks: FormatCheck[]
	stats: DocumentStats
}

export interface CheckProgress {
	stage: string
	current?: number
	total?: number
}

export interface ImageAnalysis {
	colored: boolean
	coloredRatio: number
}

export type ImageAnalyzer = (data: Uint8Array, mimeType: string) => Promise<ImageAnalysis>

export interface InspectOptions {
	fileName: string
	fileSize: number
	sensitiveWords?: string[]
	imageAnalyzer?: ImageAnalyzer
	onProgress?: (progress: CheckProgress) => void
}
