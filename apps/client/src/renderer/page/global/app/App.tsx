import { lazy, Suspense, useLayoutEffect } from 'react';

import { Route, Routes, useLocation, useNavigate } from 'react-router';

import { WorkbenchPage } from '@/page/workbench/WorkbenchPage';
import { saveSqlHistory } from '@/service/sqlHistory';

const UiPage = lazy(() => import('@/page/ui/UiPage'));
const SqlHistoryPage = lazy(() => import('@/page/history/SqlHistoryPage'));

// App 沿用参考项目的顶层路由划分，UI子路由不挂载工作台
export function App() {
    const navigate = useNavigate();
    useLayoutEffect(() => window.tuskbase?.history?.onRecord(record => { void saveSqlHistory(record); }), []);
    useLayoutEffect(() => window.tuskbase?.navigation?.onSqlHistory(() => navigate('/history')), [navigate]);
    return (
        <Routes>
            <Route path="/ui/*" element={<Suspense fallback={null}><UiPage /></Suspense>} />
            <Route path="*" element={<Workspace />} />
        </Routes>
    );
}

function Workspace() {
    const navigate = useNavigate();
    const historyVisible = useLocation().pathname === '/history';
    useLayoutEffect(() => {
        if (historyVisible) window.dispatchEvent(new Event('tuskbase:leave-workbench'));
    }, [historyVisible]);
    return <>
        <div hidden={historyVisible} inert={historyVisible}><WorkbenchPage active={!historyVisible} /></div>
        {historyVisible && <Suspense fallback={<div className="p-5">正在加载…</div>}>
            <SqlHistoryPage onBack={() => navigate('/')} />
        </Suspense>}
    </>;
}
