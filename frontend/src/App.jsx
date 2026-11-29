import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CaissePage } from './features/caissiere';
import { AdminPage } from './features/admin';
import AccueilPage from './pages/AccueilPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<AccueilPage />} />
        <Route path="/caisse" element={<CaissePage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
