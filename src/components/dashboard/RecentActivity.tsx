import { ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, Package, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRecentActivity } from "@/hooks/useDashboardStats";
import { formatDistanceToNow } from "date-fns";

const activityIcons = {
  CHECK_IN: ArrowDownToLine,
  CHECK_OUT: ArrowUpFromLine,
  TRANSFER: ArrowLeftRight,
  ADJUSTMENT: Package,
  RETURN_IN: ArrowDownToLine,
  RETURN_OUT: ArrowUpFromLine,
  RESERVE: Package,
  UNRESERVE: Package,
};

const activityColors = {
  CHECK_IN: "bg-success/10 text-success",
  CHECK_OUT: "bg-info/10 text-info",
  TRANSFER: "bg-warning/10 text-warning",
  ADJUSTMENT: "bg-muted text-muted-foreground",
  RETURN_IN: "bg-success/10 text-success",
  RETURN_OUT: "bg-info/10 text-info",
  RESERVE: "bg-purple-500/10 text-purple-500",
  UNRESERVE: "bg-muted text-muted-foreground",
};

export function RecentActivity() {
  const { data: activities = [], isLoading } = useRecentActivity(5);

  return (
    <div className="rounded-xl border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-6 py-4">
        <h3 className="font-semibold">Recent Activity</h3>
      </div>
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : activities.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
          <Package className="h-8 w-8 mb-2 opacity-50" />
          <p className="text-sm">No recent activity</p>
        </div>
      ) : (
        <div className="divide-y divide-border">
          {activities.map((activity) => {
            const Icon = activityIcons[activity.tx_type as keyof typeof activityIcons] || Package;
            const colorClass = activityColors[activity.tx_type as keyof typeof activityColors] || "bg-muted text-muted-foreground";
            const locationText = activity.tx_type === "TRANSFER" 
              ? `${activity.from_location?.name || "Unknown"} → ${activity.to_location?.name || "Unknown"}`
              : activity.to_location?.name || activity.from_location?.name || "Unknown location";

            return (
              <div key={activity.id} className="flex items-start gap-4 px-6 py-4 hover:bg-muted/30 transition-colors">
                <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", colorClass)}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    {activity.tx_type.replace("_", " ").toLowerCase()} {activity.qty} units of {activity.product?.name || "Unknown"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">{locationText}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs text-muted-foreground">
                    {formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
