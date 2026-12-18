import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import Dashboard from './pages/Dashboard';
import Resale from './pages/Resale';
import Ingredients from './pages/Ingredients';
import { RecipeDetail, RecipeEditor, RecipesList } from './pages/Recipes';
import PriceList from './pages/PriceList';
import UpdatePrices from './pages/UpdatePrices';
import History from './pages/History';
import Settings from './pages/Settings';

export default function App({ onLogout }: { onLogout?: () => void }) {
  return (
    <HashRouter>
      <Layout onLogout={onLogout}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/revenda" element={<Resale />} />
          <Route path="/ingredientes" element={<Ingredients />} />
          <Route path="/receitas" element={<RecipesList />} />
          <Route path="/receitas/nova" element={<RecipeEditor />} />
          <Route path="/receitas/:id" element={<RecipeDetail />} />
          <Route path="/receitas/:id/editar" element={<RecipeEditor />} />
          <Route path="/precos" element={<PriceList />} />
          <Route path="/atualizar" element={<UpdatePrices />} />
          <Route path="/historico" element={<History />} />
          <Route path="/configuracoes" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </HashRouter>
  );
}
