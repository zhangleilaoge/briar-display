'use client'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import {
	CircleCheck,
	Download,
	FileText,
	Images,
	Loader2,
	LockKeyhole,
	TriangleAlert,
	Upload,
	X,
} from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import ToolsLayout from '../ToolsLayout'
import {
	type GrayscaleProgress,
	type GrayscaleResult,
	convertDocxImagesToGrayscale,
	grayscaleFileName,
} from './grayscale'

const MAX_FILE_SIZE = 200 * 1024 * 1024
const DOCX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

function formatSize(size: number): string {
	return size >= 1024 * 1024
		? `${(size / 1024 / 1024).toFixed(2)} MB`
		: `${(size / 1024).toFixed(1)} KB`
}

export default function ToolDocxGrayscalePage() {
	const [file, setFile] = useState<File | null>(null)
	const [result, setResult] = useState<GrayscaleResult | null>(null)
	const [converting, setConverting] = useState(false)
	const [dragging, setDragging] = useState(false)
	const [progress, setProgress] = useState<GrayscaleProgress | null>(null)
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
			toast.error('文件超过 200MB，请先压缩文档中的图片')
			return
		}
		runRef.current++
		setFile(selected)
		setResult(null)
		setProgress(null)
	}, [])

	const start = useCallback(async () => {
		if (!file || converting) return
		const run = ++runRef.current
		setConverting(true)
		setResult(null)
		setProgress({ stage: '准备读取文件' })
		try {
			const data = await file.arrayBuffer()
			const output = await convertDocxImagesToGrayscale(data, {
				onProgress: (value) => {
					if (runRef.current === run) setProgress(value)
				},
			})
			if (runRef.current !== run) return
			setResult(output)
			if (output.failed.length > 0) {
				toast.warning(`已转换 ${output.converted} 张，${output.failed.length} 张保留原图`)
			} else {
				toast.success(`${output.converted} 张图片已全部转为黑白`)
			}
		} catch (error) {
			if (runRef.current === run) {
				toast.error(error instanceof Error ? error.message : '转换失败，请确认文件未损坏')
			}
		} finally {
			if (runRef.current === run) {
				setConverting(false)
				setProgress(null)
			}
		}
	}, [converting, file])

	const download = useCallback(() => {
		if (!file || !result) return
		const buffer = result.data.slice().buffer as ArrayBuffer
		const url = URL.createObjectURL(new Blob([buffer], { type: DOCX_MIME_TYPE }))
		const anchor = document.createElement('a')
		anchor.href = url
		anchor.download = grayscaleFileName(file.name)
		document.body.appendChild(anchor)
		anchor.click()
		anchor.remove()
		window.setTimeout(() => URL.revokeObjectURL(url), 1000)
	}, [file, result])

	return (
		<ToolsLayout currentPath="/briar/tools/docx-grayscale">
			<div className="space-y-5">
				<Card className="glass">
					<CardHeader className="pb-4">
						<CardTitle className="flex items-center gap-2 text-lg">
							<Images className="h-5 w-5" />
							文档图片黑白化
						</CardTitle>
						<CardDescription>
							将 DOCX 中的嵌入图片逐张转为灰度，保留原格式、尺寸、透明通道和文档排版
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-5">
						<div
							onDrop={(event) => {
								event.preventDefault()
								setDragging(false)
								if (!converting) selectFile(event.dataTransfer.files)
							}}
							onDragOver={(event) => {
								event.preventDefault()
								if (!converting) setDragging(true)
							}}
							onDragLeave={() => setDragging(false)}
							className={cn(
								'glass-soft flex flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors',
								dragging ? 'border-primary bg-primary/5' : 'border-border/80',
							)}
						>
							<Input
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
									文件不会上传，所有图片转换与文档打包均在当前浏览器完成
								</p>
							</div>
							<Button
								type="button"
								variant="secondary"
								size="sm"
								disabled={converting}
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
									disabled={converting}
									aria-label="移除文件"
									onClick={() => {
										runRef.current++
										setFile(null)
										setResult(null)
									}}
								>
									<X className="h-4 w-4" />
								</Button>
							</div>
						)}

						<div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
							<p className="text-xs leading-5 text-muted-foreground">
								支持 PNG、JPEG、WebP；其他格式会明确列出并保留原图。黑白化指灰度转换，不是二值化。
							</p>
							<Button
								type="button"
								onClick={start}
								disabled={!file || converting}
								className="shrink-0 gap-2 sm:min-w-32"
							>
								{converting ? (
									<Loader2 className="h-4 w-4 animate-spin" />
								) : (
									<Images className="h-4 w-4" />
								)}
								{converting ? '正在转换' : result ? '重新转换' : '开始转换'}
							</Button>
						</div>
						{converting && progress && (
							<output className="block space-y-2" aria-live="polite">
								<div className="flex justify-between gap-4 text-xs text-muted-foreground">
									<span className="truncate" title={progress.stage}>
										{progress.stage}
									</span>
									{progress.total ? (
										<span className="shrink-0">
											{progress.current} / {progress.total}
										</span>
									) : (
										<span className="shrink-0">请稍候</span>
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

				{result && file && (
					<Card className="glass">
						<CardHeader>
							<CardTitle className="flex items-center gap-2 text-lg">
								{result.failed.length === 0 ? (
									<CircleCheck className="h-5 w-5 text-success" />
								) : (
									<TriangleAlert className="h-5 w-5 text-warning" />
								)}
								转换完成
							</CardTitle>
							<CardDescription>
								{result.failed.length === 0
									? `文档内 ${result.total} 张图片已全部转为黑白，可以下载新文档`
									: `${result.failed.length} 张图片未转换，下载文档中仍会保留这些原图`}
							</CardDescription>
						</CardHeader>
						<CardContent className="space-y-4">
							<div className="grid grid-cols-3 gap-3">
								<div className="rounded-lg border bg-muted/20 p-3">
									<p className="text-2xl font-semibold">{result.converted}</p>
									<p className="text-xs text-muted-foreground">已转换 / 共 {result.total} 张</p>
								</div>
								<div className="rounded-lg border bg-muted/20 p-3">
									<p className="text-2xl font-semibold">{result.failed.length}</p>
									<p className="text-xs text-muted-foreground">保留原图</p>
								</div>
								<div className="rounded-lg border bg-muted/20 p-3">
									<p
										className="truncate text-lg font-semibold"
										title={formatSize(result.outputSize)}
									>
										{formatSize(result.outputSize)}
									</p>
									<p className="text-xs text-muted-foreground">
										原文件 {formatSize(result.originalSize)}
									</p>
								</div>
							</div>
							{result.failed.length > 0 && (
								<div className="max-h-48 space-y-2 overflow-y-auto rounded-lg border border-warning/30 bg-warning/5 p-3">
									{result.failed.map((failure) => (
										<div key={failure.path} className="text-xs">
											<p className="font-medium">{failure.path}</p>
											<p className="text-muted-foreground">{failure.reason}</p>
										</div>
									))}
								</div>
							)}
							<Button type="button" className="w-full gap-2" onClick={download}>
								<Download className="h-4 w-4" />
								下载 {grayscaleFileName(file.name)}
							</Button>
						</CardContent>
					</Card>
				)}
			</div>
		</ToolsLayout>
	)
}
