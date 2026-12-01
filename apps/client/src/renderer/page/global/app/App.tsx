import { lazy, Suspense } from 'react';

import { Route, Routes } from 'react-router';

import { WorkbenchPage } from '@/page/workbench/WorkbenchPage';

const UiPage = lazy(() => import('@/page/ui/UiPage'));

// App 沿用参考项目的顶层路由划分，UI子路由不挂载工作台
export function App() {
    return (
        <Routes>
            <Route path="/ui/*" element={<Suspense fallback={null}><UiPage /></Suspense>} />
            <Route path="*" element={<WorkbenchPage />} />
        </Routes>
    );
}
