import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppSidebar";
import { AuthProvider } from "@/contexts/AuthContext";
import { ScanProvider } from "@/components/inventory/ScanProvider";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";

// Pages
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import Products from "./pages/Products";
import Categories from "./pages/Categories";
import Locations from "./pages/Locations";
import CheckIn from "./pages/CheckIn";
import CheckOut from "./pages/CheckOut";
import Transfers from "./pages/Transfers";
import Audits from "./pages/Audits";
import Reports from "./pages/Reports";
import Labels from "./pages/Labels";
import Settings from "./pages/Settings";
import AdminDashboard from "./pages/AdminDashboard";
import InventoryOverview from "./pages/inventory/InventoryOverview";
import InventoryItems from "./pages/inventory/InventoryItems";
import InventoryItemDetail from "./pages/inventory/InventoryItemDetail";
import InventoryScan from "./pages/inventory/InventoryScan";
import InventoryLabels from "./pages/inventory/InventoryLabels";
import InventoryStockIn from "./pages/inventory/InventoryStockIn";
import InventoryRequests from "./pages/inventory/InventoryRequests";
import InventoryHistory from "./pages/inventory/InventoryHistory";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

function AuthenticatedLayout({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute>
      <AppLayout>{children}</AppLayout>
    </ProtectedRoute>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <ScanProvider>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            
            {/* Authenticated routes with sidebar layout */}
            <Route
              path="/dashboard"
              element={
                <AuthenticatedLayout>
                  <Dashboard />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/products"
              element={
                <AuthenticatedLayout>
                  <Products />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/categories"
              element={
                <AuthenticatedLayout>
                  <Categories />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/locations"
              element={
                <AuthenticatedLayout>
                  <Locations />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/check-in"
              element={
                <AuthenticatedLayout>
                  <CheckIn />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/check-out"
              element={
                <AuthenticatedLayout>
                  <CheckOut />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/transfers"
              element={
                <AuthenticatedLayout>
                  <Transfers />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/audits"
              element={
                <AuthenticatedLayout>
                  <Audits />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/reports"
              element={
                <AuthenticatedLayout>
                  <Reports />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/labels"
              element={
                <AuthenticatedLayout>
                  <Labels />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/settings"
              element={
                <AuthenticatedLayout>
                  <Settings />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/admin"
              element={
                <AuthenticatedLayout>
                  <AdminDashboard />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory"
              element={
                <AuthenticatedLayout>
                  <InventoryOverview />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory/items"
              element={
                <AuthenticatedLayout>
                  <InventoryItems />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory/items/:id"
              element={
                <AuthenticatedLayout>
                  <InventoryItemDetail />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory/scan"
              element={
                <AuthenticatedLayout>
                  <InventoryScan />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory/labels"
              element={
                <AuthenticatedLayout>
                  <InventoryLabels />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory/stock-in"
              element={
                <AuthenticatedLayout>
                  <InventoryStockIn />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory/requests"
              element={
                <AuthenticatedLayout>
                  <InventoryRequests />
                </AuthenticatedLayout>
              }
            />
            <Route
              path="/inventory/history"
              element={
                <AuthenticatedLayout>
                  <InventoryHistory />
                </AuthenticatedLayout>
              }
            />
            
            {/* Catch-all */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </ScanProvider>
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
