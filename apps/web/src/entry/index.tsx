import React from 'react';

import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';

import { App } from '@/page/global/app/App';

import './index.css';
createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <BrowserRouter><App /></BrowserRouter>
    </React.StrictMode>,
);
