import { Link } from "react-router-dom";
import { Box, ArrowRight, Package, MapPin, ScanBarcode, Printer, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

const features = [
  {
    icon: Package,
    title: "Product Catalog",
    description: "Manage products with images, barcodes, categories, and stock levels.",
  },
  {
    icon: MapPin,
    title: "Location Tracking",
    description: "Hierarchical locations from warehouses to bins, rooms to drawers.",
  },
  {
    icon: ScanBarcode,
    title: "Barcode Scanning",
    description: "Quick check-in/out with USB scanners or mobile camera.",
  },
  {
    icon: Printer,
    title: "Label Printing",
    description: "Generate and print professional barcode labels in various sizes.",
  },
];

export default function Index() {
  return (
    <div className="min-h-screen bg-background">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="container mx-auto flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Box className="h-5 w-5" />
            </div>
            <span className="text-xl font-bold">StockNest</span>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/auth">
              <Button variant="ghost">Sign in</Button>
            </Link>
            <Link to="/auth">
              <Button className="gap-2">
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-32 pb-20 px-4">
        <div className="container mx-auto text-center max-w-4xl">
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary mb-6">
            <span className="flex h-2 w-2 rounded-full bg-primary animate-pulse" />
            Now available for households & businesses
          </div>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight mb-6">
            Smart Inventory
            <span className="text-primary"> Management</span>
            <br />
            for Everyone
          </h1>
          <p className="text-xl text-muted-foreground mb-8 max-w-2xl mx-auto">
            From your kitchen pantry to your warehouse floor. Track everything with barcode scanning, 
            location management, and real-time stock levels.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Link to="/auth">
              <Button size="xl" className="gap-2 w-full sm:w-auto">
                Start Free Trial
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/dashboard">
              <Button variant="outline" size="xl" className="w-full sm:w-auto">
                View Demo
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-20 px-4 bg-muted/30">
        <div className="container mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold mb-4">Everything you need</h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Powerful features designed for both home users and business professionals.
            </p>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="rounded-xl border border-border bg-card p-6 hover:shadow-medium transition-all duration-200"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary mb-4">
                  <feature.icon className="h-6 w-6" />
                </div>
                <h3 className="font-semibold mb-2">{feature.title}</h3>
                <p className="text-sm text-muted-foreground">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Use Cases */}
      <section className="py-20 px-4">
        <div className="container mx-auto">
          <div className="grid gap-8 lg:grid-cols-2">
            {/* Household */}
            <div className="rounded-2xl border border-border bg-gradient-to-br from-info/5 to-info/10 p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-info/20 text-info mb-4">
                🏠
              </div>
              <h3 className="text-2xl font-bold mb-4">For Households</h3>
              <p className="text-muted-foreground mb-6">
                Keep track of pantry items, tools, electronics, and more. Never buy duplicates or run out of essentials again.
              </p>
              <ul className="space-y-3">
                {[
                  "Organize by room, cupboard, or drawer",
                  "Simple 'Use item' for quick consumption",
                  "Shopping lists from low stock items",
                  "Family sharing with permissions",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-info shrink-0 mt-0.5" />
                    <span className="text-sm">{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Workshop/Business */}
            <div className="rounded-2xl border border-border bg-gradient-to-br from-primary/5 to-primary/10 p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-primary/20 text-primary mb-4">
                🏭
              </div>
              <h3 className="text-2xl font-bold mb-4">For Workshops & Business</h3>
              <p className="text-muted-foreground mb-6">
                Professional inventory management with warehouse locations, transfers, audits, and detailed reporting.
              </p>
              <ul className="space-y-3">
                {[
                  "Multi-warehouse with bin locations",
                  "Check-in/out with approval workflows",
                  "Transfers between locations",
                  "Cycle counts and stock audits",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <Check className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                    <span className="text-sm">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 px-4 bg-primary text-primary-foreground">
        <div className="container mx-auto text-center">
          <h2 className="text-3xl font-bold mb-4">Ready to get organized?</h2>
          <p className="text-primary-foreground/80 mb-8 max-w-xl mx-auto">
            Start your free trial today. No credit card required.
          </p>
          <Link to="/auth">
            <Button size="xl" variant="secondary" className="gap-2">
              Get Started Free
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-8 px-4">
        <div className="container mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Box className="h-5 w-5 text-primary" />
            <span className="font-semibold">StockNest</span>
          </div>
          <p className="text-sm text-muted-foreground">
            © 2024 StockNest. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
