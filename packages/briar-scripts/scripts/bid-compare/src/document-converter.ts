import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const SUPPORTED_DOCUMENT_EXTENSIONS = ['.pdf', '.docx', '.doc'] as const

export class DocumentConversionError extends Error {
	constructor(message: string) {
		super(message)
		this.name = 'DocumentConversionError'
	}
}

export function isSupportedDocument(filePath: string): boolean {
	return SUPPORTED_DOCUMENT_EXTENSIONS.includes(
		path.extname(filePath).toLowerCase() as (typeof SUPPORTED_DOCUMENT_EXTENSIONS)[number],
	)
}

export function isWordDocument(filePath: string): boolean {
	return ['.doc', '.docx'].includes(path.extname(filePath).toLowerCase())
}

interface CommandResult {
	stdout: string
	stderr: string
}

function runCommand(command: string, args: string[]): Promise<CommandResult> {
	return new Promise((resolve, reject) => {
		const proc = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
		let stdout = ''
		let stderr = ''
		const timeout = setTimeout(() => {
			proc.kill('SIGKILL')
			reject(new Error('转换超时（5 分钟）'))
		}, 300_000)

		proc.stdout.on('data', (data: Buffer) => {
			stdout += data.toString()
		})
		proc.stderr.on('data', (data: Buffer) => {
			stderr += data.toString()
		})
		proc.on('error', (error) => {
			clearTimeout(timeout)
			reject(error)
		})
		proc.on('close', (code) => {
			clearTimeout(timeout)
			if (code === 0) {
				resolve({ stdout, stderr })
			} else {
				reject(new Error((stderr || stdout || `退出码 ${code}`).trim().slice(-2000)))
			}
		})
	})
}

function nativeConverterPath(): string {
	return path.join(import.meta.dir, '..', 'native', 'word-to-pdf')
}

function libreOfficeCommands(): string[] {
	if (process.env.LIBREOFFICE_PATH) return [process.env.LIBREOFFICE_PATH]
	if (process.platform === 'win32') {
		return [
			...(process.env.PROGRAMFILES
				? [path.join(process.env.PROGRAMFILES, 'LibreOffice', 'program', 'soffice.exe')]
				: []),
			...(process.env['PROGRAMFILES(X86)']
				? [path.join(process.env['PROGRAMFILES(X86)'], 'LibreOffice', 'program', 'soffice.exe')]
				: []),
			'soffice.exe',
		]
	}
	if (process.platform === 'darwin') {
		return ['/Applications/LibreOffice.app/Contents/MacOS/soffice', 'soffice']
	}
	return ['soffice', 'libreoffice']
}

function assertPdf(outputPath: string): void {
	let fd: number | undefined
	try {
		fd = fs.openSync(outputPath, 'r')
		const signature = Buffer.alloc(5)
		fs.readSync(fd, signature, 0, signature.length, 0)
		if (signature.toString() !== '%PDF-') throw new Error('输出文件不是有效 PDF')
	} catch (error) {
		throw new Error(`未生成有效 PDF：${error instanceof Error ? error.message : String(error)}`)
	} finally {
		if (fd !== undefined) fs.closeSync(fd)
	}
}

async function convertViaLibreOffice(inputPath: string, outputPath: string): Promise<void> {
	const outputDir = path.dirname(outputPath)
	const profileDir = path.join(outputDir, '.libreoffice-profile')
	fs.mkdirSync(profileDir, { recursive: true })
	const expectedPath = path.join(outputDir, `${path.parse(inputPath).name}.pdf`)
	const errors: string[] = []
	try {
		for (const command of libreOfficeCommands()) {
			if (path.isAbsolute(command) && !fs.existsSync(command)) continue
			try {
				await runCommand(command, [
					`-env:UserInstallation=${pathToFileURL(profileDir).href}`,
					'--headless',
					'--convert-to',
					'pdf',
					'--outdir',
					outputDir,
					inputPath,
				])
				if (expectedPath !== outputPath) {
					if (!fs.existsSync(expectedPath)) throw new Error('LibreOffice 未生成预期 PDF')
					fs.renameSync(expectedPath, outputPath)
				}
				assertPdf(outputPath)
				return
			} catch (error) {
				errors.push(`${command}: ${error instanceof Error ? error.message : String(error)}`)
			}
		}
	} finally {
		fs.rmSync(profileDir, { recursive: true, force: true })
	}
	throw new Error(
		errors.length > 0
			? errors.join('\n')
			: '未找到 LibreOffice，请安装 LibreOffice 或设置 LIBREOFFICE_PATH',
	)
}

async function convertViaMicrosoftWord(inputPath: string, outputPath: string): Promise<void> {
	const script = path.join(import.meta.dir, '..', 'native', 'word-to-pdf.ps1')
	await runCommand('powershell.exe', [
		'-NoProfile',
		'-NonInteractive',
		'-ExecutionPolicy',
		'Bypass',
		'-File',
		script,
		'-InputPath',
		inputPath,
		'-OutputPath',
		outputPath,
	])
	assertPdf(outputPath)
}

async function convertNatively(inputPath: string, outputPath: string): Promise<void> {
	const converter = process.env.BRIAR_WORD_TO_PDF_PATH || nativeConverterPath()
	if (!fs.existsSync(converter)) {
		throw new Error(`未找到 macOS Word 转换器：${converter}，请运行 ./setup.sh 或重新构建桌面应用`)
	}
	await runCommand(converter, [inputPath, outputPath])
	assertPdf(outputPath)
}

export async function convertWordToPdf(inputPath: string, outputPath: string): Promise<void> {
	fs.mkdirSync(path.dirname(outputPath), { recursive: true })
	fs.rmSync(outputPath, { force: true })

	if (process.platform === 'darwin') {
		try {
			await convertNatively(inputPath, outputPath)
			return
		} catch (nativeError) {
			try {
				await convertViaLibreOffice(inputPath, outputPath)
				return
			} catch (libreOfficeError) {
				throw new DocumentConversionError(
					[
						`无法转换 ${path.basename(inputPath)}`,
						`系统转换器：${nativeError instanceof Error ? nativeError.message : String(nativeError)}`,
						`LibreOffice：${libreOfficeError instanceof Error ? libreOfficeError.message : String(libreOfficeError)}`,
					].join('\n'),
				)
			}
		}
	}

	if (process.platform === 'win32') {
		try {
			await convertViaMicrosoftWord(inputPath, outputPath)
			return
		} catch (wordError) {
			try {
				await convertViaLibreOffice(inputPath, outputPath)
				return
			} catch (libreOfficeError) {
				throw new DocumentConversionError(
					[
						`无法转换 ${path.basename(inputPath)}`,
						`Microsoft Word：${wordError instanceof Error ? wordError.message : String(wordError)}`,
						`LibreOffice：${libreOfficeError instanceof Error ? libreOfficeError.message : String(libreOfficeError)}`,
					].join('\n'),
				)
			}
		}
	}

	try {
		await convertViaLibreOffice(inputPath, outputPath)
	} catch (error) {
		throw new DocumentConversionError(
			`无法转换 ${path.basename(inputPath)}：${error instanceof Error ? error.message : String(error)}`,
		)
	}
}

export async function prepareDocumentsForComparison(
	documents: string[],
	outputDir: string,
	log: (message: string) => void = () => {},
): Promise<string[]> {
	const unsupported = documents.filter((doc) => !isSupportedDocument(doc))
	if (unsupported.length > 0) {
		throw new DocumentConversionError(
			`不支持的文件格式：${unsupported.map((doc) => path.basename(doc)).join('、')}；仅支持 PDF、DOCX、DOC`,
		)
	}

	const convertedDir = path.join(outputDir, 'converted-documents')
	const pdfDocuments: string[] = []
	for (const [index, document] of documents.entries()) {
		if (!isWordDocument(document)) {
			pdfDocuments.push(document)
			continue
		}
		const outputPath = path.join(
			convertedDir,
			`doc-${index + 1}`,
			`${path.parse(document).name}.pdf`,
		)
		log(`  Word 转 PDF: ${path.basename(document)}`)
		await convertWordToPdf(path.resolve(document), outputPath)
		pdfDocuments.push(outputPath)
	}
	return pdfDocuments
}
