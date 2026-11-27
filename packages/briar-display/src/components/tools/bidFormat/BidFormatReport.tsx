'use client'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import {
	AlertTriangle,
	CheckCircle2,
	ChevronDown,
	ChevronUp,
	Download,
	FileSearch,
	Info,
	XCircle,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { CheckStatus, EvidenceContext, FormatCheck, BidFormatReport as Report } from './types'

const STATUS_META = {
	fail: { label: '不通过', icon: XCircle, badge: 'danger', color: 'text-danger' },
	warning: { label: '需复核', icon: AlertTriangle, badge: 'warning', color: 'text-warning' },
	pass: { label: '通过', icon: CheckCircle2, badge: 'success', color: 'text-success' },
} as const

type Filter = 'all' | CheckStatus

function contextDetails(context: EvidenceContext): Array<{ label: string; value: string }> {
	const details: Array<{ label: string; value: string }> = []
	if (context.heading) details.push({ label: '最近标题', value: context.heading })
	if (context.page) details.push({ label: '分页定位', value: context.page })
	if (context.previous) details.push({ label: '前一内容', value: context.previous })
	if (context.next) details.push({ label: '后一内容', value: context.next })
	if (context.search)
		details.push({
			label: '搜索定位',
			value: `在 Word/WPS 中按 Ctrl+F 搜索“${context.search}”`,
		})
	return details
}

export function reportToText(report: Report): string {
	const lines = [
		'标书格式检查报告',
		`文件：${report.fileName}`,
		`大小：${(report.fileSize / 1024 / 1024).toFixed(2)} MB`,
		`文档：${report.stats.paragraphs} 段 / ${report.stats.tables} 表 / ${report.stats.sections} 节 / ${report.stats.images} 图`,
		'',
	]
	for (const check of report.checks) {
		lines.push(`[${STATUS_META[check.status].label}] ${check.title}：${check.summary}`)
		for (const item of check.evidence) {
			lines.push(`  - ${item.location ? `${item.location}：` : ''}${item.message}`)
			if (item.context) {
				for (const detail of contextDetails(item.context))
					lines.push(`    ${detail.label}：${detail.value}`)
			}
		}
	}
	lines.push(
		'',
		'说明：本报告不能替代最终人工清标。图片内文字/徽标、封面封底及最终分页效果必须人工复核。',
	)
	return lines.join('\n')
}

function CheckCard({ check }: { check: FormatCheck }) {
	const [expanded, setExpanded] = useState(false)
	const meta = STATUS_META[check.status]
	const Icon = meta.icon
	return (
		<Card className="overflow-hidden shadow-none">
			<Button
				type="button"
				variant="ghost"
				onClick={() => check.evidence.length > 0 && setExpanded((value) => !value)}
				className="h-auto w-full justify-start gap-3 rounded-none px-4 py-4 text-left hover:bg-muted/40"
				aria-expanded={check.evidence.length > 0 ? expanded : undefined}
			>
				<Icon className={cn('h-5 w-5 shrink-0', meta.color)} />
				<span className="min-w-0 flex-1">
					<span className="flex flex-wrap items-center gap-2">
						<span className="font-medium">{check.title}</span>
						<Badge variant={meta.badge}>{meta.label}</Badge>
					</span>
					<span className="mt-1 block text-xs font-normal leading-5 text-muted-foreground">
						{check.summary}
					</span>
				</span>
				{check.evidence.length > 0 && (
					<span className="flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground">
						{check.evidence.length} 条
						{expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
					</span>
				)}
			</Button>
			{expanded && check.evidence.length > 0 && (
				<CardContent className="border-t bg-muted/20 px-4 py-3">
					<ul className="space-y-2.5">
						{check.evidence.map((item, index) => (
							<li key={`${item.location}-${index}`} className="text-xs leading-5">
								<div>
									{item.location && (
										<span className="mr-1.5 font-medium text-foreground">{item.location}</span>
									)}
									<span className="text-muted-foreground">{item.message}</span>
								</div>
								{item.context && (
									<dl className="mt-2 space-y-1.5 rounded-md border bg-background/80 p-3">
										{contextDetails(item.context).map((detail) => (
											<div
												key={detail.label}
												className="grid gap-0.5 sm:grid-cols-[5rem_minmax(0,1fr)] sm:gap-2"
											>
												<dt className="text-muted-foreground">{detail.label}</dt>
												<dd className="min-w-0 break-words text-foreground/80">{detail.value}</dd>
											</div>
										))}
									</dl>
								)}
							</li>
						))}
					</ul>
				</CardContent>
			)}
		</Card>
	)
}

export default function BidFormatReport({ report }: { report: Report }) {
	const [filter, setFilter] = useState<Filter>('all')
	const counts = useMemo(
		() => ({
			all: report.checks.length,
			fail: report.checks.filter((check) => check.status === 'fail').length,
			warning: report.checks.filter((check) => check.status === 'warning').length,
			pass: report.checks.filter((check) => check.status === 'pass').length,
		}),
		[report],
	)
	const visible =
		filter === 'all' ? report.checks : report.checks.filter((check) => check.status === filter)
	const download = () => {
		const blob = new Blob([`\uFEFF${reportToText(report)}`], { type: 'text/plain;charset=utf-8' })
		const url = URL.createObjectURL(blob)
		const anchor = document.createElement('a')
		anchor.href = url
		anchor.download = `${report.fileName.replace(/\.docx$/i, '')}-格式检查报告.txt`
		anchor.click()
		setTimeout(() => URL.revokeObjectURL(url), 0)
	}
	return (
		<section className="space-y-4" aria-label="检查结果">
			<Card className={cn('border-l-4', counts.fail ? 'border-l-danger' : 'border-l-warning')}>
				<CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
					<div className="flex items-start gap-3">
						<FileSearch className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
						<div>
							<h2 className="font-medium">
								{counts.fail
									? `发现 ${counts.fail} 类明确格式问题`
									: '自动规则未发现明确问题，仍需人工复核'}
							</h2>
							<p className="mt-1 break-all text-xs text-muted-foreground">{report.fileName}</p>
						</div>
					</div>
					<Button
						type="button"
						variant="secondary"
						size="sm"
						onClick={download}
						className="shrink-0 gap-1.5"
					>
						<Download className="h-4 w-4" />
						导出 TXT 报告
					</Button>
				</CardContent>
			</Card>
			<div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
				{[
					['段落', report.stats.paragraphs],
					['表格', report.stats.tables],
					['节', report.stats.sections],
					['图片', report.stats.images],
					['字符', report.stats.characters],
				].map(([label, value]) => (
					<Card key={label} className="shadow-none">
						<CardContent className="p-3 text-center">
							<div className="text-lg font-semibold tabular-nums">
								{Number(value).toLocaleString()}
							</div>
							<div className="text-xs text-muted-foreground">{label}</div>
						</CardContent>
					</Card>
				))}
			</div>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap gap-2" aria-label="筛选检查结果">
					{(['all', 'fail', 'warning', 'pass'] as Filter[]).map((status) => (
						<Button
							key={status}
							type="button"
							size="sm"
							variant={filter === status ? 'default' : 'secondary'}
							onClick={() => setFilter(status)}
						>
							{status === 'all' ? '全部' : STATUS_META[status].label} {counts[status]}
						</Button>
					))}
				</div>
				<p className="flex items-center gap-1 text-xs text-muted-foreground">
					<Info className="h-3.5 w-3.5" />
					点击检查项展开问题内容与定位信息
				</p>
			</div>
			<div className="space-y-2">
				{visible.map((check) => (
					<CheckCard key={check.id} check={check} />
				))}
			</div>
		</section>
	)
}
