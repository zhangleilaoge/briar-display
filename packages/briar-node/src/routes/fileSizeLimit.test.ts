import { describe, expect, test } from 'bun:test'
import {
	MAX_FILE_SIZE,
	MAX_FILE_SIZE_MB,
	fileTooLargeMessage,
	getUploadErrorMessage,
	oversizedFilesMessage,
} from '@briar/shared'

describe('upload size limit helpers', () => {
	test('MAX_FILE_SIZE is 300MB', () => {
		expect(MAX_FILE_SIZE_MB).toBe(300)
		expect(MAX_FILE_SIZE).toBe(300 * 1024 * 1024)
	})

	test('fileTooLargeMessage names the 300MB cap and actual size', () => {
		expect(fileTooLargeMessage(350 * 1024 * 1024)).toBe('文件超过 300MB 上限（当前 350.0MB）')
	})

	test('oversizedFilesMessage covers one and many files', () => {
		expect(oversizedFilesMessage([{ name: 'movie.mp4', size: 312 * 1024 * 1024 }])).toBe(
			'movie.mp4 超过 300MB 上限（当前 312.0MB）',
		)
		expect(
			oversizedFilesMessage([
				{ name: 'a.mp4', size: 301 * 1024 * 1024 },
				{ name: 'b.zip', size: 400 * 1024 * 1024 },
			]),
		).toBe('以下文件超过 300MB 上限，已跳过：a.mp4（301.0MB）、b.zip（400.0MB）')
	})

	test('getUploadErrorMessage prefers backend message and maps bare 413', () => {
		expect(
			getUploadErrorMessage({
				response: { status: 413, data: { message: '存储空间不足。已用 10.0MB，限额 200MB' } },
			}),
		).toBe('存储空间不足。已用 10.0MB，限额 200MB')
		expect(
			getUploadErrorMessage({ response: { status: 413, data: '413 Request Entity Too Large' } }),
		).toBe('文件超过 300MB 上限')
		expect(getUploadErrorMessage({ message: 'network down' }, '上传失败')).toBe('network down')
		expect(getUploadErrorMessage({}, '上传失败')).toBe('上传失败')
	})
})
