'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
	FileCheck2,
	FileText,
	Loader2,
	LockKeyhole,
	ScanSearch,
	ShieldCheck,
	Upload,
	X,
} from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import ToolsLayout from '../ToolsLayout'
import BidFormatReport from './BidFormatReport'
import { inspectBidDocument } from './inspect'
import type { CheckProgress, BidFormatReport as Report } from './types'

const MAX_FILE_SIZE = 100 * 1024 * 1024

function formatSize(size: number): string {
	return size >= 1024 * 1024
		? `${(size / 1024 / 1024).toFixed(2)} MB`
		: `${(size / 1024).toFixed(1)} KB`
}

export default function ToolBidFormatPage() {
	const [file, setFile] = useState<File | null>(null)
	const [report, setReport] = useState<Report | null>(null)
	const [sensitiveWords, setSensitiveWords] = useState('')
	const [checking, setChecking] = useState(false)
	const [dragging, setDragging] = useState(false)
	const [progress, setProgress] = useState<CheckProgress | null>(null)
	const inputRef = useRef<HTMLInputElement>(null)
	const runRef = useRef(0)

	const selectFile = useCallback((files: FileList | File[]) => {
		const selected = Array.from(files)[0]
		if (!selected) return
		if (!selected.name.toLowerCase().endsWith('.docx')) {
			toast.error('仅支持 .docx 文件；老式 .doc 请先用 Word/WPS 另存为 .docx')
			return
		}
		if (selected.size > MAX_FILE_SIZE) {
			toast.error('文件超过 100MB，请先压缩文档中的图片')
			return
		}
		runRef.current++
		setFile(selected)
		setReport(null)
		setProgress(null)
	}, [])

	const start = useCallback(async () => {
		if (!file || checking) return
		const run = ++runRef.current
		setChecking(true)
		setReport(null)
		setProgress({ stage: '准备读取文件' })
		try {
			const data = await file.arrayBuffer()
			const result = await inspectBidDocument(data, {
				fileName: file.name,
				fileSize: file.size,
				sensitiveWords: sensitiveWords.split(/[,，;；\n]/),
				onProgress: (value) => {
					if (runRef.current === run) setProgress(value)
				},
			})
			if (runRef.current !== run) return
			setReport(result)
			const failures = result.checks.filter((check) => check.status === 'fail').length
			if (failures > 0) toast.warning(`检查完成：发现 ${failures} 类明确问题`)
			else toast.success('自动检查完成，请继续完成人工复核项')
		} catch (error) {
			if (runRef.current === run)
				toast.error(error instanceof Error ? error.message : '检查失败，请确认文件未损坏')
		} finally {
			if (runRef.current === run) {
				setChecking(false)
				setProgress(null)
			}
		}
	}, [checking, file, sensitiveWords])

	return (
		<ToolsLayout currentPath="/briar/tools/bid-format">
			<div className="space-y-5">
				<Card className="glass">
					<CardHeader className="pb-4">
						<CardTitle className="flex items-center gap-2 text-lg">
							<FileCheck2 className="h-5 w-5" />
							标书格式检查
						</CardTitle>
						<CardDescription>
							按技术标暗标统一格式检查 DOCX 的页面、段落、禁用样式、图片颜色和身份残留信息
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-5">
						<div
							onDrop={(event) => {
								event.preventDefault()
								setDragging(false)
								if (!checking) selectFile(event.dataTransfer.files)
							}}
							onDragOver={(event) => {
								event.preventDefault()
								if (!checking) setDragging(true)
							}}
							onDragLeave={() => setDragging(false)}
							className={cn(
								'glass-soft flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors',
								dragging ? 'border-primary bg-primary/5' : 'border-border/80',
							)}
						>
							<input
								ref={inputRef}
								type="file"
								accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
								className="hidden"
								onChange={(event) => {
									if (event.target.files) selectFile(event.target.files)
									event.target.value = ''
								}}
							/>
							<Upload className="h-9 w-9 text-muted-foreground" />
							<div>
								<p className="text-sm font-medium">拖拽 DOCX 到此处，或选择本地文件</p>
								<p className="mt-1.5 flex items-center justify-center gap-1 text-xs text-muted-foreground">
									<LockKeyhole className="h-3.5 w-3.5" />
									文件不会上传，所有解析与图片检查均在当前浏览器完成
								</p>
							</div>
							<Button
								type="button"
								variant="secondary"
								size="sm"
								disabled={checking}
								onClick={() => inputRef.current?.click()}
							>
								选择 DOCX
							</Button>
						</div>

						{file && (
							<div className="flex items-center gap-3 rounded-lg border bg-muted/20 px-4 py-3">
								<FileText className="h-8 w-8 shrink-0 text-primary" />
								<div className="min-w-0 flex-1">
									<p className="truncate text-sm font-medium" title={file.name}>
										{file.name}
									</p>
									<p className="text-xs text-muted-foreground">{formatSize(file.size)}</p>
								</div>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									disabled={checking}
									aria-label="移除文件"
									onClick={() => {
										runRef.current++
										setFile(null)
										setReport(null)
									}}
								>
									<X className="h-4 w-4" />
								</Button>
							</div>
						)}

						<div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
							<div className="space-y-2">
								<Label htmlFor="bid-sensitive-words">身份敏感词（可选）</Label>
								<Input
									id="bid-sensitive-words"
									value={sensitiveWords}
									disabled={checking}
									onChange={(event) => setSensitiveWords(event.target.value)}
									placeholder="投标人全称、简称、人名、品牌等，用逗号分隔"
								/>
								<p className="text-xs text-muted-foreground">
									项目名称本身不属于投标人身份词，请只填写需要禁止出现的词语
								</p>
							</div>
							<Button
								type="button"
								onClick={start}
								disabled={!file || checking}
								className="gap-2 lg:min-w-32"
							>
								{checking ? (
									<Loader2 className="h-4 w-4 animate-spin" />
								) : (
									<ScanSearch className="h-4 w-4" />
								)}
								{checking ? '正在检查' : report ? '重新检查' : '开始检查'}
							</Button>
						</div>
						{checking && progress && (
							<output className="block space-y-2" aria-live="polite">
								<div className="flex justify-between text-xs text-muted-foreground">
									<span>{progress.stage}</span>
									{progress.total ? (
										<span>
											{progress.current} / {progress.total}
										</span>
									) : (
										<span>请稍候</span>
									)}
								</div>
								<div className="h-2 overflow-hidden rounded-full bg-muted">
									<div
										className="h-full rounded-full bg-primary transition-[width] duration-200"
										style={{
											width: progress.total
												? `${((progress.current ?? 0) / progress.total) * 100}%`
												: '35%',
										}}
									/>
								</div>
							</output>
						)}
					</CardContent>
				</Card>

				{!report && !checking && (
					<div className="flex items-start gap-2 rounded-lg border border-info/20 bg-info-soft/50 px-4 py-3 text-xs leading-5 text-muted-foreground">
						<ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-info" />
						<p>
							自动结果用于定位问题，不代表清标通过保证。封面封底、图片内文字/徽标/水印和最终
							Word/WPS 分页效果仍需人工复核。
						</p>
					</div>
				)}
				{report && (
					<BidFormatReport key={`${report.fileName}-${report.fileSize}`} report={report} />
				)}
			</div>
		</ToolsLayout>
	)
}
