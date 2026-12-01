import React from 'react';

import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';

import { App } from '@/page/global/app/App';

import './index.css';
createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <HashRouter><App /></HashRouter>
    </React.StrictMode>,
);
