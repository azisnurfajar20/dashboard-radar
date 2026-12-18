import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth';
import { ProtectedLayout } from './layout';
import { DashboardPage, LogsPage, NotFoundPage, PeriodsPage, SchoolsPage } from './pages';
import { MarketingCalendarPage, MarketingListPage } from './marketing-pages';
import { AdmissionPage } from './admission-pages';
import { LoginPage } from './login';
import './assets/css/theme.css';
import './styles.css';

function App() {
  return <AuthProvider><BrowserRouter><Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route element={<ProtectedLayout />}>
      <Route index element={<DashboardPage />} />
      <Route path="schools" element={<SchoolsPage />} />
      <Route path="visits" element={<MarketingListPage type="visits" />} />
      <Route path="presentations" element={<MarketingListPage type="presentations" />} />
      <Route path="calendar" element={<MarketingCalendarPage />} />
      {['candidates', 'followups', 'students', 'payments'].map(type => <Route key={type} path={type} element={<AdmissionPage type={type} />} />)}
      <Route path="periods" element={<PeriodsPage />} />
      <Route path="logs" element={<LogsPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></BrowserRouter></AuthProvider>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
