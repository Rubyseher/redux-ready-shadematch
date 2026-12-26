import { useRef, useState, useCallback, useEffect } from "react";
import { Camera, X, CameraOff, SwitchCamera } from "lucide-react";

interface CameraCaptureProps {
  onCapture: (img: HTMLImageElement) => void;
}

type Facing = "environment" | "user";

export default function CameraCapture({ onCapture }: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [facing, setFacing] = useState<Facing>("environment");
  const [error, setError] = useState<string | null>(null);

  // Attach the stream once the video element exists, and release the camera
  // whenever the stream changes or the component goes away.
  useEffect(() => {
    if (!stream) return;
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
    return () => stream.getTracks().forEach((t) => t.stop());
  }, [stream]);

  const openCamera = useCallback(async (mode: Facing) => {
    setError(null);
    // Phones only allow one camera at a time, so release the current one first.
    stream?.getTracks().forEach((t) => t.stop());
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      setFacing(mode);
      setStream(mediaStream);
    } catch (err) {
      setStream(null);
      setError(
        (err as DOMException)?.name === "NotAllowedError"
          ? "Camera access is blocked. Allow it in your browser, then tap to retry."
          : "Couldn't open the camera. Tap to retry, or upload a photo instead."
      );
    }
  }, [stream]);

  const stopCamera = useCallback(() => setStream(null), []);

  const capturePhoto = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(video, 0, 0);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      onCapture(img);
      stopCamera();
    };
    img.src = dataUrl;
  }, [onCapture, stopCamera]);

  if (error) {
    return (
      <button
        onClick={() => setError(null)}
        className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive transition-colors hover:bg-destructive/10"
      >
        <CameraOff className="h-4 w-4" />
        {error}
      </button>
    );
  }

  if (!stream) {
    return (
      <button
        onClick={() => openCamera(facing)}
        className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium text-foreground shadow-sm transition-all hover:border-primary/40 hover:shadow-md"
      >
        <Camera className="h-4 w-4 text-primary" />
        Use Camera
      </button>
    );
  }

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border-2 border-primary bg-card shadow-xl">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full rounded-t-xl ${facing === "user" ? "-scale-x-100" : ""}`}
      />
      <canvas ref={canvasRef} className="hidden" />

      {/* Controls */}
      <div className="flex items-center justify-center gap-4 bg-card p-4">
        <button
          onClick={stopCamera}
          className="rounded-full bg-muted p-3 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          aria-label="Close camera"
        >
          <X className="h-5 w-5" />
        </button>
        <button
          onClick={capturePhoto}
          className="rounded-full bg-primary p-4 text-primary-foreground shadow-lg shadow-primary/30 transition-all hover:scale-105 hover:shadow-xl"
          aria-label="Take photo"
        >
          <Camera className="h-6 w-6" />
        </button>
        <button
          onClick={() => openCamera(facing === "environment" ? "user" : "environment")}
          className="rounded-full bg-muted p-3 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
          aria-label={facing === "environment" ? "Switch to front camera" : "Switch to back camera"}
          title={facing === "environment" ? "Switch to front camera" : "Switch to back camera"}
        >
          <SwitchCamera className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
