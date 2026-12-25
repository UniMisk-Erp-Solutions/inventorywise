import { ArrowDownToLine, ArrowUpFromLine, Package, ScanBarcode, QrCode, Printer } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

interface QuickActionsProps {
  onAddProduct?: () => void;
  onScanBarcode?: () => void;
}

export function QuickActions({ onAddProduct, onScanBarcode }: QuickActionsProps) {
  const navigate = useNavigate();

  const actions = [
    {
      title: "Check In",
      description: "Receive new stock",
      href: "/check-in",
      icon: ArrowDownToLine,
      color: "bg-success/10 text-success hover:bg-success/20",
    },
    {
      title: "Check Out",
      description: "Issue stock",
      href: "/check-out",
      icon: ArrowUpFromLine,
      color: "bg-info/10 text-info hover:bg-info/20",
    },
    {
      title: "Add Product",
      description: "Create new product",
      onClick: onAddProduct || (() => navigate("/products")),
      icon: Package,
      color: "bg-primary/10 text-primary hover:bg-primary/20",
    },
    {
      title: "Scan Barcode",
      description: "Quick lookup",
      onClick: onScanBarcode || (() => navigate("/products")),
      icon: ScanBarcode,
      color: "bg-warning/10 text-warning hover:bg-warning/20",
    },
    {
      title: "Generate Barcode",
      description: "Create labels",
      href: "/labels",
      icon: QrCode,
      color: "bg-purple-500/10 text-purple-500 hover:bg-purple-500/20",
    },
    {
      title: "Print Labels",
      description: "Label center",
      href: "/labels",
      icon: Printer,
      color: "bg-orange-500/10 text-orange-500 hover:bg-orange-500/20",
    },
  ];

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h3 className="font-semibold mb-4">Quick Actions</h3>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {actions.map((action) => {
          const content = (
            <>
              <action.icon className="h-6 w-6" />
              <div className="text-center">
                <p className="text-sm font-medium">{action.title}</p>
                <p className="text-xs opacity-70">{action.description}</p>
              </div>
            </>
          );

          if (action.onClick) {
            return (
              <button
                key={action.title}
                onClick={action.onClick}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl p-4 transition-all duration-200",
                  action.color
                )}
              >
                {content}
              </button>
            );
          }

          return (
            <Link
              key={action.title}
              to={action.href!}
              className={cn(
                "flex flex-col items-center gap-2 rounded-xl p-4 transition-all duration-200",
                action.color
              )}
            >
              {content}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
