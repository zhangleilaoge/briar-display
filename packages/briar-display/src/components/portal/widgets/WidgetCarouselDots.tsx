'use client'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** 与行情卡一致的自动轮播间隔 */
export const WIDGET_CAROUSEL_INTERVAL_MS = 4_500

export type WidgetCarouselDotItem = {
	key: string
	label: string
}

/** 门户小组件共用的轮播指示点：未选中实心灰、选中玫瑰红胶囊（白底对比清晰） */
export function WidgetCarouselDots({
	items,
	activeIndex,
	onSelect,
	ariaLabel,
}: {
	items: WidgetCarouselDotItem[]
	activeIndex: number
	onSelect: (index: number) => void
	ariaLabel: string
}) {
	if (items.length <= 1) return null
	const current = ((activeIndex % items.length) + items.length) % items.length

	return (
		<div
			className="mt-2 flex h-4 shrink-0 items-center justify-center gap-2"
			aria-label={ariaLabel}
			role="tablist"
		>
			{items.map((item, index) => {
				const active = index === current
				return (
					<Button
						key={item.key}
						type="button"
						size="icon-sm"
						variant="ghost"
						role="tab"
						aria-selected={active}
						aria-label={`切换到${item.label}`}
						aria-current={active ? 'true' : undefined}
						className={cn(
							'h-2.5 min-h-0 rounded-full p-0 transition-[width,background-color] hover:opacity-100',
							active
								? 'w-5 bg-[color:var(--rv-rose-deep)] hover:bg-[color:var(--rv-rose-deep)]'
								: 'w-2.5 bg-[#c4c4c4] hover:bg-[#a8a8a8]',
						)}
						onClick={(event) => {
							event.preventDefault()
							event.stopPropagation()
							onSelect(index)
						}}
					/>
				)
			})}
		</div>
	)
}
