'use client'

import { ADMIN_LAST_TAB_KEY, AdminShell } from '@/components/admin/AdminLayout'
import { ADMIN_ROUTES } from '@/components/admin/adminRoutes'
import {
	SectionOutlet,
	type SectionRoute,
	SectionRouterProvider,
	useSectionPath,
	useSectionRouter,
} from '@/components/common/SectionRouter'
import { MediaTaskProvider } from '@/components/tools/MediaTaskProvider'
import { TOOLS_LAST_TAB_KEY, ToolsShell } from '@/components/tools/ToolsLayout'
import { TOOL_ROUTES } from '@/components/tools/toolRoutes'
import { readHiddenToolsCache } from '@/components/tools/toolsVisibility'
import { RibbonSidebar } from '@/components/ui/ribbon-sidebar'
import { MARKETS_SECTION, sectionTitle } from '@/config/site-routes'
import { PermissionProvider } from '@/contexts/PermissionContext'
import { themeClass, themeForPath } from '@/lib/theme'
import { MARKET_IDS } from '@briar/shared'
import { type ReactNode, lazy, useEffect } from 'react'

interface SiteRoute extends SectionRoute {
	section?: 'tools' | 'admin'
}

function restoreLastRoute(key: string, routes: SectionRoute[], fallback: string) {
	try {
		const last = localStorage.getItem(key)
		if (last && routes.some((route) => route.path === last)) return last
	} catch {
		// 存储不可用时使用默认子页。
	}
	return fallback
}

/** 工具箱入口：跳过个人中心「设置」里隐藏的工具 */
function restoreToolRoute() {
	let routes = TOOL_ROUTES
	try {
		const hidden = new Set(
			readHiddenToolsCache(
				localStorage,
				TOOL_ROUTES.map((route) => route.path),
			) ?? [],
		)
		const visible = TOOL_ROUTES.filter((route) => !hidden.has(route.path))
		if (visible.length > 0) routes = visible
	} catch {
		// 存储不可用时不过滤。
	}
	return restoreLastRoute(TOOLS_LAST_TAB_KEY, routes, routes[0].path)
}

const MarketSectorsRoute = lazy(async () => {
	const { default: MarketSectorsPage } = await import('../markets/MarketSectorsPage')
	return {
		default: function MarketSectorsRoute() {
			const router = useSectionRouter()
			const market = MARKET_IDS.find((id) => router?.path === `/briar/markets/${id}`)
			return market ? <MarketSectorsPage market={market} /> : null
		},
	}
})

const MARKET_ROUTES: SiteRoute[] = MARKETS_SECTION.children.map((sub) => ({
	path: sub.path,
	title: sectionTitle(MARKETS_SECTION, sub),
	component: MarketSectorsRoute,
	viewKey: 'market-sectors',
}))

export const SITE_ROUTES: SiteRoute[] = [
	{ path: '/briar', title: 'xiaobuzi', component: lazy(() => import('../pages/PortalPage')) },
	{
		path: '/briar/style',
		title: '风格 · xiaobuzi',
		component: lazy(() => import('../style/StylePage')),
	},
	{
		path: '/briar/tools',
		title: '工具箱',
		section: 'tools',
		redirect: restoreToolRoute,
	},
	...TOOL_ROUTES.map((route) => ({ ...route, section: 'tools' as const })),
	{
		path: '/briar/files',
		title: '文件',
		component: lazy(() => import('../files/FileManagerPage')),
	},
	{
		path: '/briar/thoughts',
		title: '想法 - xiaobuzi',
		component: lazy(() => import('../pages/ThoughtsPage')),
	},
	{
		path: '/briar/markets',
		title: '行情',
		component: lazy(() => import('../markets/MarketsOverviewPage')),
	},
	...MARKET_ROUTES,
	{
		path: '/briar/admin',
		title: '管理后台',
		section: 'admin',
		redirect: () => restoreLastRoute(ADMIN_LAST_TAB_KEY, ADMIN_ROUTES, ADMIN_ROUTES[0].path),
	},
	...ADMIN_ROUTES.map((route) => ({ ...route, section: 'admin' as const })),
	{
		path: '/briar/profile',
		title: '个人中心 - xiaobuzi',
		component: lazy(() => import('../pages/ProfilePage')),
	},
]

const Fallback = () => <div className="min-h-[50vh] w-full animate-pulse rounded-md bg-muted/40" />

function renderSiteLayout(route: SiteRoute, children: ReactNode) {
	if (route.section === 'tools') {
		return <ToolsShell currentPath={route.path}>{children}</ToolsShell>
	}
	if (route.section === 'admin') {
		return (
			<AdminShell currentPath={route.path} fullWidth={route.fullWidth}>
				{children}
			</AdminShell>
		)
	}
	return children
}

export default function SiteApp({ initialPath }: { initialPath: string }) {
	const { path, route, navigate } = useSectionPath(initialPath, SITE_ROUTES)

	useEffect(() => {
		document.body.classList.remove('theme-scrapbook', 'theme-arcane')
		document.body.classList.add(themeClass(themeForPath(path)))
	}, [path])

	return (
		<PermissionProvider>
			<SectionRouterProvider path={path} navigate={navigate} globalShell>
				<MediaTaskProvider>
					<RibbonSidebar currentPath={path} />
					<SectionOutlet route={route} fallback={<Fallback />} renderLayout={renderSiteLayout} />
				</MediaTaskProvider>
			</SectionRouterProvider>
		</PermissionProvider>
	)
}
