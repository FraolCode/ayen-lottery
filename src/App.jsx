
import { Navigate, Route, Routes } from "react-router-dom";

import MiniAppLayout from "@/components/miniapp/MiniAppLayout";
import TelegramAuthBootstrap from "@/components/miniapp/TelegramAuthBootstrap";

import HomePage from "@/pages/miniapp/HomePage";
import ContestsPage from "@/pages/miniapp/ContestsPage";
import ContestDetailsPage from "@/pages/miniapp/ContestDetailsPage";
import MyTicketsPage from "@/pages/miniapp/MyTicketsPage";
import WalletPage from "@/pages/miniapp/WalletPage";
import ProfilePage from "@/pages/miniapp/ProfilePage";
import ResultsPage from "@/pages/miniapp/ResultsPage";
import NotificationsPage from "@/pages/miniapp/NotificationsPage";

import "@/styles/miniapp.scss";

export default function App() {
  return (
    <TelegramAuthBootstrap>
      <Routes>
        <Route element={<MiniAppLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/contests" element={<ContestsPage />} />
          <Route path="/contest/:contestId" element={<ContestDetailsPage />} />
          <Route path="/tickets" element={<MyTicketsPage />} />
          <Route path="/results" element={<ResultsPage />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </TelegramAuthBootstrap>
  );
}
