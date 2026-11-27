/**
 * 应用常量
 */

export const APP_NAME = 'Briar'
export const APP_VERSION = '0.0.1'

/**
 * 端口配置
 */
export const DISPLAY_PORT = 4321
export const NODE_PORT = 3888

/**
 * Demo API 路径
 */
export const API_BASE_PATH = '/api'

/**
 * API 相关常量
 */
export const API_TIMEOUT = 30000
export const API_RETRY_TIMES = 3

/**
 * 状态码
 */
export const HTTP_STATUS = {
	OK: 200,
	CREATED: 201,
	BAD_REQUEST: 400,
	UNAUTHORIZED: 401,
	FORBIDDEN: 403,
	NOT_FOUND: 404,
	CONFLICT: 409,
	PAYLOAD_TOO_LARGE: 413,
	TOO_MANY_REQUESTS: 429,
	INTERNAL_SERVER_ERROR: 500,
	BAD_GATEWAY: 502,
	SERVICE_UNAVAILABLE: 503,
} as const

/**
 * 隐私空间未解锁的业务错误码（HTTP 403 响应体 code 字段，前端据此清 token 并弹解锁框）
 */
export const PRIVACY_LOCKED_CODE = 40301

/**
 * 单文件上传上限（前后端与 nginx client_max_body_size 对齐）
 */
export const MAX_FILE_SIZE_MB = 300
export const MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 * 1024

export function formatFileSizeMb(bytes: number): string {
	return (bytes / 1024 / 1024).toFixed(1)
}

/** 单文件超过上限时的提示文案 */
export function fileTooLargeMessage(bytes: number): string {
	return `文件超过 ${MAX_FILE_SIZE_MB}MB 上限（当前 ${formatFileSizeMb(bytes)}MB）`
}

/** 选文件/暂存时拦截超限文件的提示 */
export function oversizedFilesMessage(files: readonly { name: string; size: number }[]): string {
	if (files.length === 0) return ''
	const [file] = files
	if (files.length === 1 && file) {
		return `${file.name} 超过 ${MAX_FILE_SIZE_MB}MB 上限（当前 ${formatFileSizeMb(file.size)}MB）`
	}
	const names = files.map((file) => `${file.name}（${formatFileSizeMb(file.size)}MB）`).join('、')
	return `以下文件超过 ${MAX_FILE_SIZE_MB}MB 上限，已跳过：${names}`
}

/**
 * 从 HTTP/axios 错误中提取可读信息。
 * 413 且响应体没有业务文案时（例如 nginx 默认页），给出明确的上限提示。
 */
export function getUploadErrorMessage(error: unknown, fallback = '上传失败'): string {
	const err = error as {
		response?: { status?: number; data?: { message?: string } | string }
		message?: string
	}
	const data = err?.response?.data
	const message =
		typeof data === 'object' && data && typeof data.message === 'string' ? data.message : undefined
	if (message) return message
	if (err?.response?.status === 413) {
		return `文件超过 ${MAX_FILE_SIZE_MB}MB 上限`
	}
	return err?.message || fallback
}

/**
 * 环境变量
 */
export const ENV = {
	DEV: 'development',
	PROD: 'production',
	TEST: 'test',
} as const
