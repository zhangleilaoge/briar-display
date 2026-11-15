'use client'

/**
 * 全站客户端路由：全局侧栏与分区壳常驻，只切换页面内容。
 * URL 用 history 同步，支持刷新、深链与前进后退；路由表外链接保持整页跳转。
 */
import {
	type ComponentType,
	type LazyExoticComponent,
	type ReactNode,
	Suspense,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useState,
} from 'react'

export interface SectionRoute {
	path: string
	title: string
	component?: LazyExoticComponent<ComponentType>
	/** 同组详情页共用视图实例，避免仅参数变化时重挂整个页面 */
	viewKey?: string
	/** 访问后保留页面实例，切走仅隐藏，刷新仍按浏览器行为销毁 */
	keepAlive?: boolean
	/** 分区根路径在客户端恢复上次子页，不产生额外历史记录 */
	redirect?: () => string
	/** 内容区占满宽度（管理后台用） */
	fullWidth?: boolean
}

interface SectionRouterValue {
	/** 当前路径（不含尾部斜杠） */
	path: string
	/** 能被当前路由表接管则 pushState 切换并返回 true，否则返回 false */
	navigate: (href: string) => boolean
	/** 全局外壳已提供常驻侧栏，页面壳不再重复挂载 */
	globalShell?: boolean
}

const SectionRouterContext = createContext<SectionRouterValue | null>(null)

export function useSectionRouter(): SectionRouterValue | null {
	return useContext(SectionRouterContext)
}

/** 跳转：路由表内走客户端路由，否则整页跳转 */
export function useNavigate(): (href: string) => void {
	const router = useSectionRouter()
	return useCallback(
		(href: string) => {
			if (router?.navigate(href)) return
			window.location.href = href
		},
		[router],
	)
}

const normalize = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)

export function useSectionPath<T extends SectionRoute>(initialPath: string, routes: T[]) {
	const [path, setPath] = useState(() => normalize(initialPath))

	const find = useCallback((p: string) => routes.find((r) => r.path === normalize(p)), [routes])

	const navigate = useCallback(
		(href: string) => {
			let url: URL
			try {
				url = new URL(href, window.location.href)
			} catch {
				return false
			}
			if (url.origin !== window.location.origin || !find(url.pathname)) return false
			const next = normalize(url.pathname)
			const isSamePageAnchor =
				next === normalize(window.location.pathname) &&
				url.search === window.location.search &&
				Boolean(url.hash)
			// 同页锚点交给浏览器原生定位；拦截后 preventDefault 会让点击完全不滚动。
			if (isSamePageAnchor) return false
			if (next !== normalize(window.location.pathname) || url.search !== window.location.search) {
				window.history.pushState({ section: true }, '', `${next}${url.search}${url.hash}`)
			}
			setPath(next)
			return true
		},
		[find],
	)

	// 浏览器前进/后退
	useEffect(() => {
		const onPop = () => {
			if (find(window.location.pathname)) setPath(normalize(window.location.pathname))
			else window.location.reload()
		}
		window.addEventListener('popstate', onPop)
		return () => window.removeEventListener('popstate', onPop)
	}, [find])

	const route = find(path)

	useEffect(() => {
		if (route?.redirect) {
			const next = route.redirect()
			if (find(next)) {
				window.history.replaceState({ section: true }, '', next)
				setPath(normalize(next))
			}
			return
		}
		if (route) document.title = route.title
		window.scrollTo({ top: 0 })
	}, [route, find])

	return { path, route, navigate }
}

/** 拦截普通 <a> 点击（不含新窗口/修饰键/下载） */
function onLinkClick(e: React.MouseEvent, navigate: (href: string) => boolean) {
	if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
		return
	const a = (e.target as HTMLElement).closest?.('a')
	if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return
	if (navigate(a.href)) e.preventDefault()
}

export function SectionRouterProvider({
	path,
	navigate,
	globalShell = false,
	children,
}: SectionRouterValue & { children: ReactNode }) {
	return (
		<SectionRouterContext.Provider value={{ path, navigate, globalShell }}>
			<div className="contents" onClick={(e) => onLinkClick(e, navigate)}>
				{children}
			</div>
		</SectionRouterContext.Provider>
	)
}

/**
 * 内容区：首屏（SSR + 水合）只渲染占位，挂载后再按需懒加载当前子页，避免水合不一致；
 * 默认按路径重挂并播放入场动效，keepAlive 页面首次访问后仅切换显示状态。
 */
export function SectionOutlet<T extends SectionRoute>({
	route,
	fallback,
	renderLayout,
}: {
	route?: T
	fallback: ReactNode
	renderLayout?: (route: T, children: ReactNode) => ReactNode
}) {
	const [mounted, setMounted] = useState(false)
	const [cachedRoutes, setCachedRoutes] = useState<T[]>([])
	useEffect(() => setMounted(true), [])
	useEffect(() => {
		if (!route?.keepAlive || !route.component) return
		setCachedRoutes((current) =>
			current.some((cached) => cached.path === route.path) ? current : [...current, route],
		)
	}, [route])

	if (!mounted) return <>{fallback}</>

	const keepAliveRoutes =
		route?.keepAlive &&
		route.component &&
		!cachedRoutes.some((cached) => cached.path === route.path)
			? [...cachedRoutes, route]
			: cachedRoutes
	const activeKeepAlive = Boolean(route?.keepAlive && route.component)
	const renderPage = (pageRoute: T) => {
		const Page = pageRoute.component
		if (!Page) return null
		return (
			<div
				key={pageRoute.viewKey ?? pageRoute.path}
				className="rv-page-enter flex min-h-0 w-full flex-1 flex-col"
			>
				<Suspense fallback={fallback}>
					<Page />
				</Suspense>
			</div>
		)
	}
	const renderWithLayout = (pageRoute: T) => {
		const page = renderPage(pageRoute)
		return renderLayout ? renderLayout(pageRoute, page) : page
	}

	return (
		<>
			{!activeKeepAlive && (route?.component ? renderWithLayout(route) : fallback)}
			{keepAliveRoutes.map((cachedRoute) => {
				const active = route?.path === cachedRoute.path
				return (
					<div
						key={`keep-alive:${cachedRoute.viewKey ?? cachedRoute.path}`}
						className="contents"
						style={{ display: active ? 'contents' : 'none' }}
					>
						{renderWithLayout(cachedRoute)}
					</div>
				)
			})}
		</>
	)
}
