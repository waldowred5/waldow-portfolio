import './index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';

import { initAnalytics } from '@/lib/analytics.ts';
import { BrowserRoutes } from '@/routes.tsx';

initAnalytics();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <BrowserRoutes />
    </BrowserRouter>
  </StrictMode>,
);
