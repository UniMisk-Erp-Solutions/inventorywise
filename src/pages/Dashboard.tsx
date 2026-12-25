import { useState } from "react";
import { Package, MapPin, ArrowDownToLine, AlertTriangle, Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { StatCard } from "@/components/dashboard/StatCard";
import { RecentActivity } from "@/components/dashboard/RecentActivity";
import { LowStockAlert } from "@/components/dashboard/LowStockAlert";
import { QuickActions } from "@/components/dashboard/QuickActions";
import { useDashboardStats, useStockByCategory } from "@/hooks/useDashboardStats";
import { useAuth } from "@/contexts/AuthContext";

export default function Dashboard() {
  const { currentOrg } = useAuth();
  const navigate = useNavigate();
  const { data: stats, isLoading } = useDashboardStats();
  const { data: categoryData = [] } = useStockByCategory();

  const handleAddProduct = () => {
    navigate("/products?action=add");
  };

  const handleScanBarcode = () => {
    navigate("/products?action=scan");
  };

  if (!currentOrg) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <Package className="h-12 w-12 text-muted-foreground mb-4" />
        <h2 className="text-xl font-semibold mb-2">No Organization Selected</h2>
        <p className="text-muted-foreground">Create or join an organization to get started.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
        <p className="text-muted-foreground">Welcome back! Here's an overview of your inventory.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Total Products" value={stats?.totalProducts.toString() || "0"} icon={Package} iconColor="primary" />
        <StatCard title="Active Locations" value={stats?.activeLocations.toString() || "0"} icon={MapPin} iconColor="info" />
        <StatCard title="Items Received Today" value={stats?.itemsReceivedToday.toString() || "0"} icon={ArrowDownToLine} iconColor="success" />
        <StatCard title="Low Stock Items" value={stats?.lowStockItems.toString() || "0"} icon={AlertTriangle} iconColor="warning" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <RecentActivity />
          <LowStockAlert />
        </div>
        <div className="space-y-6">
          <QuickActions onAddProduct={handleAddProduct} onScanBarcode={handleScanBarcode} />
          <div className="rounded-xl border border-border bg-card p-6">
            <h3 className="font-semibold mb-4">Stock by Category</h3>
            {categoryData.length === 0 ? (
              <p className="text-sm text-muted-foreground">No category data available.</p>
            ) : (
              <div className="space-y-3">
                {categoryData.map((category) => (
                  <div key={category.name}>
                    <div className="flex items-center justify-between text-sm mb-1">
                      <span className="text-muted-foreground">{category.name}</span>
                      <span className="font-medium">{category.percentage}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${category.percentage}%`, backgroundColor: category.color }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
