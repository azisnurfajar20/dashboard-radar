import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthContext } from '../src/auth';
import { ProtectedLayout } from '../src/layout';
import { DashboardPage, LogsPage } from '../src/pages';
import { AdmissionPage } from '../src/admission-pages';
import { MarketingCalendarPage, MarketingListPage } from '../src/marketing-pages';
import '../src/assets/css/theme.css';
import '../src/styles.css';

// This entry point is served only by the local fixture server.
const owner = { id: 'fixture-owner', name: 'Pemilik Uji', email: 'owner@example.test' };
const auth = { user: owner, session: { access_token: 'fixture-owner' }, loading: false, signOut() {} };
createRoot(document.getElementById('root')).render(
  <AuthContext.Provider value={auth}><BrowserRouter><Routes>
    <Route element={<ProtectedLayout />}>
      <Route index element={<DashboardPage />} />
      <Route path="logs" element={<LogsPage />} />
      <Route path="presentations" element={<MarketingListPage type="presentations" />} />
      <Route path="visits" element={<MarketingListPage type="visits" />} />
      <Route path="calendar" element={<MarketingCalendarPage />} />
      {['candidates', 'followups', 'students', 'payments'].map(type => <Route key={type} path={type} element={<AdmissionPage type={type} />} />)}
    </Route>
  </Routes></BrowserRouter></AuthContext.Provider>,
);
