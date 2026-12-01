import { lazy, Suspense } from 'react';

import { Navigate, NavLink, Route, Routes } from 'react-router';

import { cn } from '@/utils/cn';

const ButtonPage = lazy(() => import('./button/ButtonPage'));
const InputPage = lazy(() => import('./input/InputPage'));
const SelectPage = lazy(() => import('./select/SelectPage'));
const FieldPage = lazy(() => import('./field/FieldPage'));
const items = ['button', 'input', 'select', 'field'];

// UiPage 沿用Agentism的独立导航、子路由和滚动展示区域
export default function UiPage() {
    return (
        <main className="grid h-dvh min-h-0 grid-cols-[18.2857143rem_minmax(0,1fr)] overflow-hidden bg-panel text-ink">
            {/* 左侧只保留UI标题和组件链接 */}
            <aside className="min-h-0 overflow-y-auto px-3 py-5">
                <div className="px-3 pb-4 text-sm font-semibold">UI</div>
                <nav aria-label="组件导航">
                    {
                        items.map((item) => (
                            <NavLink
                                key={item}
                                to={`/ui/${item}`}
                                className={({ isActive }) => cn(
                                    'flex h-9 items-center rounded-md px-3 text-sm text-muted outline-none',
                                    'hover:bg-gray-200 hover:text-ink focus-visible:bg-gray-200 focus-visible:text-ink',
                                    isActive && 'bg-gray-200 text-ink',
                                )}
                            >
                                {item.charAt(0).toUpperCase() + item.slice(1)}
                            </NavLink>
                        ))
                    }
                </nav>
            </aside>

            {/* 右侧页面独立滚动，结构与参考项目一致 */}
            <div className="relative min-h-0 min-w-0 overflow-y-auto border-l border-line bg-white">
                <Suspense fallback={null}>
                    <Routes>
                        <Route index element={<Navigate to="/ui/button" replace />} />
                        <Route path="button" element={<ButtonPage />} />
                        <Route path="input" element={<InputPage />} />
                        <Route path="select" element={<SelectPage />} />
                        <Route path="field" element={<FieldPage />} />
                        <Route path="*" element={<Navigate to="/ui/button" replace />} />
                    </Routes>
                </Suspense>
            </div>
        </main>
    );
}
