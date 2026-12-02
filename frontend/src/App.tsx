import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { ImagesPage } from './pages/ImagesPage';
import { ContentsPage } from './pages/ContentsPage';
import { GroupsPage } from './pages/GroupsPage';
import { CreateCampaignPage } from './pages/CreateCampaignPage';
import { PostingPage } from './pages/PostingPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/images" element={<ImagesPage />} />
          <Route path="/contents" element={<ContentsPage />} />
          <Route path="/groups" element={<GroupsPage />} />
          <Route path="/campaigns/new" element={<CreateCampaignPage />} />
          <Route path="/posting" element={<PostingPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
};

export default App;
