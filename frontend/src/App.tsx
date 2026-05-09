import { BrowserRouter, Routes, Route } from 'react-router-dom';
import UploadPage from './pages/UploadPage';
import ReceiptPage from './pages/ReceiptPage';
import ReceiptsListPage from './pages/ReceiptsListPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<UploadPage />} />
        <Route path="/receipts" element={<ReceiptsListPage />} />
        <Route path="/receipts/:id" element={<ReceiptPage />} />
      </Routes>
    </BrowserRouter>
  );
}
