import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { X, Camera, SwitchCamera } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface BarcodeScannerProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (barcode: string) => void;
}

export function BarcodeScanner({ isOpen, onClose, onScan }: BarcodeScannerProps) {
  const [error, setError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [currentCameraIndex, setCurrentCameraIndex] = useState(0);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const initScanner = async () => {
      try {
        const devices = await Html5Qrcode.getCameras();
        if (devices && devices.length > 0) {
          setCameras(devices);
          startScanning(devices[0].id);
        } else {
          setError("No cameras found on this device");
        }
      } catch (err) {
        console.error("Error getting cameras:", err);
        setError("Unable to access camera. Please ensure camera permissions are granted.");
      }
    };

    initScanner();

    return () => {
      stopScanning();
    };
  }, [isOpen]);

  const startScanning = async (cameraId: string) => {
    if (scannerRef.current) {
      await stopScanning();
    }

    try {
      scannerRef.current = new Html5Qrcode("barcode-scanner-container");
      await scannerRef.current.start(
        cameraId,
        {
          fps: 10,
          qrbox: { width: 250, height: 150 },
          aspectRatio: 1.777778,
        },
        (decodedText) => {
          onScan(decodedText);
          handleClose();
        },
        () => {
          // Ignore errors during scanning
        }
      );
      setError(null);
    } catch (err) {
      console.error("Error starting scanner:", err);
      setError("Failed to start camera. Please try again.");
    }
  };

  const stopScanning = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (err) {
        console.error("Error stopping scanner:", err);
      }
      scannerRef.current = null;
    }
  };

  const handleClose = async () => {
    await stopScanning();
    onClose();
  };

  const switchCamera = () => {
    if (cameras.length > 1) {
      const nextIndex = (currentCameraIndex + 1) % cameras.length;
      setCurrentCameraIndex(nextIndex);
      startScanning(cameras[nextIndex].id);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden">
        <DialogHeader className="p-4 pb-2">
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-5 w-5" />
            Scan Barcode
          </DialogTitle>
        </DialogHeader>
        
        <div className="relative">
          <div
            id="barcode-scanner-container"
            ref={containerRef}
            className="w-full aspect-video bg-black"
          />
          
          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted/90">
              <p className="text-sm text-destructive text-center px-4">{error}</p>
            </div>
          )}

          {/* Scanning overlay */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-40 border-2 border-primary rounded-lg">
              <div className="absolute -top-0.5 -left-0.5 w-4 h-4 border-t-2 border-l-2 border-primary rounded-tl-lg" />
              <div className="absolute -top-0.5 -right-0.5 w-4 h-4 border-t-2 border-r-2 border-primary rounded-tr-lg" />
              <div className="absolute -bottom-0.5 -left-0.5 w-4 h-4 border-b-2 border-l-2 border-primary rounded-bl-lg" />
              <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 border-b-2 border-r-2 border-primary rounded-br-lg" />
            </div>
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white text-sm bg-black/50 px-3 py-1 rounded-full">
              Align barcode within frame
            </div>
          </div>
        </div>

        <div className="flex justify-between items-center p-4 pt-2">
          <Button variant="outline" onClick={handleClose}>
            <X className="h-4 w-4 mr-2" />
            Cancel
          </Button>
          {cameras.length > 1 && (
            <Button variant="outline" onClick={switchCamera}>
              <SwitchCamera className="h-4 w-4 mr-2" />
              Switch Camera
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
