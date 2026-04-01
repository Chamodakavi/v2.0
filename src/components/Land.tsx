"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import styled, { keyframes } from "styled-components";
import {
  Camera,
  RefreshCw,
  Download,
  Upload,
  Loader2,
  Target,
} from "lucide-react";
import { Box, Typography } from "@mui/material";

// Import TensorFlow and BodyPix for background removal
import * as tf from "@tensorflow/tfjs";
import * as bodyPix from "@tensorflow-models/body-pix";

// Animations & Styled Components
const spin = keyframes`
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
`;

const SpinningIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  animation: ${spin} 1s linear infinite;
`;

const WebcamContainer = styled.div<{ $isCaptured: boolean }>`
  position: relative;
  width: 100%;
  max-width: ${(props) => (props.$isCaptured ? "400px" : "280px")};
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow: hidden;
  border-radius: 12px;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.2);
  background-color: #000;
  transition: max-width 0.4s ease-in-out;
`;

const WebcamVideo = styled.video`
  width: 100%;
  aspect-ratio: 9/16;
  border-radius: 12px;
  transform: scaleX(-1);
  object-fit: cover;
`;

const PreviewImg = styled.img`
  width: 100%;
  aspect-ratio: 9/16;
  border-radius: 12px;
  object-fit: contain;
  background-color: #fff;
`;

const WebcamCanvas = styled.canvas`
  display: none;
`;

// Hidden img element to hold processed foreground image for final compositing
const ProcessedForeground = styled.img`
  display: none;
`;

const ButtonContainer = styled.div`
  position: absolute;
  bottom: 15px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 15px;
  background: rgba(0, 0, 0, 0.6);
  padding: 10px;
  border-radius: 30px;
`;

const IconButton = styled.button<{
  disabled?: boolean;
  $isCoreAction?: boolean;
}>`
  background-color: ${(props) => (props.disabled ? "#6c757d" : "#007bff")};
  color: white;
  border: none;
  border-radius: 50%;
  width: ${(props) => (props.$isCoreAction ? "65px" : "55px")};
  height: ${(props) => (props.$isCoreAction ? "65px" : "55px")};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  cursor: ${(props) => (props.disabled ? "not-allowed" : "pointer")};
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.3);
  transition: all 0.3s ease;

  &:hover {
    background-color: ${(props) => (props.disabled ? "#6c757d" : "#339dff")};
  }

  &:active {
    transform: ${(props) => (props.disabled ? "none" : "scale(0.9)")};
  }
`;

const FileInput = styled.input`
  display: none;
`;

const WebcamCapture = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const processedForegroundRef = useRef<HTMLImageElement>(null);

  // Ref to track the stream for cleanup purposes
  const streamRef = useRef<MediaStream | null>(null);

  // Ref to hold the loaded BodyPix model
  const bodyPixNetRef = useRef<bodyPix.BodyPix | null>(null);

  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isClient, setIsClient] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [modelLoadingState, setModelLoadingState] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");

  const overlayImage = "/art.png"; // Your 1080x1920 overlay PNG (WinMart logo/details)
  const fullWinMartBackground = "/winmart_promo_bg.jpg"; // NEW full details background (1080x1920)

  const OUTPUT_WIDTH = 1080;
  const OUTPUT_HEIGHT = 1920;

  // Function to load the AI model
  const loadBodyPixModel = useCallback(async () => {
    if (bodyPixNetRef.current || modelLoadingState === "loading") return;
    setModelLoadingState("loading");

    try {
      // First, ensure TensorFlow backend is initialized
      await tf.ready();
      // Load the model. 'mobileNetV1' is balanced for performance on mobile/web
      const net = await bodyPix.load({
        architecture: "MobileNetV1",
        outputStride: 16,
        multiplier: 0.75,
        quantBytes: 2,
      });
      bodyPixNetRef.current = net;
      setModelLoadingState("loaded");
      startWebcam(); // Autostart camera once model is ready
    } catch (error) {
      console.error("Error loading BodyPix model", error);
      setModelLoadingState("error");
      alert("සමාවන්න, AI මාදිලිය සක්‍රිය කිරීමට නොහැකි විය.");
    }
  }, [modelLoadingState]);

  useEffect(() => {
    setIsClient(true);
    // Initialize the AI model on mount
    loadBodyPixModel();

    // MEMORY LEAK FIX: Cleanup function
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [loadBodyPixModel]);

  const startWebcam = async () => {
    if (
      typeof navigator !== "undefined" &&
      navigator.mediaDevices?.getUserMedia
    ) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
        });

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        streamRef.current = stream; // Save to ref for cleanup
      } catch (error) {
        console.error("Error accessing webcam", error);
      }
    } else {
      console.error("navigator.mediaDevices.getUserMedia is not available");
    }
  };

  const stopWebcam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const captureImage = async () => {
    if (
      !videoRef.current ||
      !canvasRef.current ||
      isProcessing ||
      !bodyPixNetRef.current
    )
      return;

    setIsProcessing(true); // Start processing state

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const context = canvas.getContext("2d");

    if (context && video.videoWidth && video.videoHeight) {
      const template = new Image();
      template.src = overlayImage;
      const brandedBackground = new Image();
      brandedBackground.src = fullWinMartBackground;

      template.onload = async () => {
        brandedBackground.onload = async () => {
          canvas.width = OUTPUT_WIDTH;
          canvas.height = OUTPUT_HEIGHT;
          context.clearRect(0, 0, canvas.width, canvas.height);

          // 1. Core Logic (Cover)
          const scale = Math.max(
            OUTPUT_WIDTH / video.videoWidth,
            OUTPUT_HEIGHT / video.videoHeight,
          );
          const imgWidth = video.videoWidth * scale;
          const imgHeight = video.videoHeight * scale;

          // Create an offscreen canvas for mirroring
          const tempCanvas = document.createElement("canvas");
          tempCanvas.width = imgWidth;
          tempCanvas.height = imgHeight;
          const tempCtx = tempCanvas.getContext("2d");
          if (!tempCtx) return;

          // Draw mirrored video to offscreen canvas
          tempCtx.save();
          tempCtx.translate(imgWidth / 2, imgHeight / 2);
          tempCtx.scale(-1, 1);
          tempCtx.drawImage(
            video,
            -imgWidth / 2,
            -imgHeight / 2,
            imgWidth,
            imgHeight,
          );
          tempCtx.restore();

          // AI Segment foreground
          const net = bodyPixNetRef.current;
          if (!net) return;
          const segmentation = await net.segmentPerson(tempCanvas, {
            internalResolution: "medium",
            segmentationThreshold: 0.6,
          });

          // Create Foreground Mask
          const maskBackground = { r: 0, g: 0, b: 0, a: 0 };
          const maskForeground = { r: 255, g: 255, b: 255, a: 255 };
          const foregroundMask = bodyPix.toMask(
            segmentation,
            maskBackground,
            maskForeground,
          );

          const maskCanvas = document.createElement("canvas");
          maskCanvas.width = imgWidth;
          maskCanvas.height = imgHeight;
          const maskCtx = maskCanvas.getContext("2d");
          if (!maskCtx) return;
          maskCtx.putImageData(foregroundMask, 0, 0);

          // Extract foreground image
          const foregroundCanvas = document.createElement("canvas");
          foregroundCanvas.width = imgWidth;
          foregroundCanvas.height = imgHeight;
          const foregroundCtx = foregroundCanvas.getContext("2d");
          if (!foregroundCtx) return;

          foregroundCtx.drawImage(tempCanvas, 0, 0);
          foregroundCtx.globalCompositeOperation = "destination-in";
          foregroundCtx.drawImage(maskCanvas, 0, 0);
          foregroundCtx.globalCompositeOperation = "source-over";

          // Save processing state
          if (processedForegroundRef.current) {
            processedForegroundRef.current.src =
              foregroundCanvas.toDataURL("image/png");
          }

          // 2. Composite Final high-res branded image
          // Layer 1: Background
          context.drawImage(
            brandedBackground,
            0,
            0,
            OUTPUT_WIDTH,
            OUTPUT_HEIGHT,
          );

          // Layer 2: User Foreground (Centered)
          if (processedForegroundRef.current) {
            const finalScale = Math.min(
              OUTPUT_WIDTH / imgWidth,
              OUTPUT_HEIGHT / imgHeight,
            );
            const finalWidth = imgWidth * finalScale;
            const finalHeight = imgHeight * finalScale;
            context.drawImage(
              processedForegroundRef.current,
              (OUTPUT_WIDTH - finalWidth) / 2,
              (OUTPUT_HEIGHT - finalHeight) / 2,
              finalWidth,
              finalHeight,
            );
          }

          // Layer 3: Details Overlay
          context.drawImage(template, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

          // Save final high-res JPEG
          const imageDataUrl = canvas.toDataURL("image/jpeg", 0.9);
          setCapturedImage(imageDataUrl);
          stopWebcam();
          setIsProcessing(false); // End processing state
        };
      };

      template.onerror = () => {
        alert(
          "සමාවන්න, අන්තර්ජාල සම්බන්ධතාවයේ දෝෂයක්. කරුණාකර පිටුව Refresh කරන්න.",
        );
        setIsProcessing(false);
      };
    } else {
      setIsProcessing(false);
    }
  };

  const resetState = () => {
    setCapturedImage(null);
    startWebcam();
  };

  const saveImage = () => {
    if (capturedImage) {
      const link = document.createElement("a");
      link.href = capturedImage;
      link.download = "winmart-capture.jpg";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && canvasRef.current && !isProcessing && bodyPixNetRef.current) {
      setIsProcessing(true); // Start processing state

      const reader = new FileReader();
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");

      reader.onload = () => {
        const uploadedImage = new Image();
        uploadedImage.src = reader.result as string;

        uploadedImage.onload = async () => {
          if (!context) {
            setIsProcessing(false);
            return;
          }

          const template = new Image();
          template.src = overlayImage;
          const brandedBackground = new Image();
          brandedBackground.src = fullWinMartBackground;

          template.onload = async () => {
            brandedBackground.onload = async () => {
              canvas.width = OUTPUT_WIDTH;
              canvas.height = OUTPUT_HEIGHT;
              context.clearRect(0, 0, canvas.width, canvas.height);

              // 1. Core Logic (Cover)
              const scale = Math.max(
                OUTPUT_WIDTH / uploadedImage.width,
                OUTPUT_HEIGHT / uploadedImage.height,
              );
              const imgWidth = uploadedImage.width * scale;
              const imgHeight = uploadedImage.height * scale;

              const tempCanvas = document.createElement("canvas");
              tempCanvas.width = imgWidth;
              tempCanvas.height = imgHeight;
              const tempCtx = tempCanvas.getContext("2d");
              if (!tempCtx) return;

              // Center image (NO flipping for file uploads)
              const imgX = (tempCanvas.width - imgWidth) / 2;
              const imgY = (tempCanvas.height - imgHeight) / 2;
              tempCtx.drawImage(uploadedImage, imgX, imgY, imgWidth, imgHeight);

              // AI Segment foreground
              const net = bodyPixNetRef.current;
              if (!net) return;
              const segmentation = await net.segmentPerson(tempCanvas, {
                internalResolution: "medium",
                segmentationThreshold: 0.6,
              });

              // Create Foreground Mask
              const maskBackground = { r: 0, g: 0, b: 0, a: 0 };
              const maskForeground = { r: 255, g: 255, b: 255, a: 255 };
              const foregroundMask = bodyPix.toMask(
                segmentation,
                maskBackground,
                maskForeground,
              );

              const maskCanvas = document.createElement("canvas");
              maskCanvas.width = imgWidth;
              maskCanvas.height = imgHeight;
              const maskCtx = maskCanvas.getContext("2d");
              if (!maskCtx) return;
              maskCtx.putImageData(foregroundMask, 0, 0);

              // Extract foreground image
              const foregroundCanvas = document.createElement("canvas");
              foregroundCanvas.width = imgWidth;
              foregroundCanvas.height = imgHeight;
              const foregroundCtx = foregroundCanvas.getContext("2d");
              if (!foregroundCtx) return;

              foregroundCtx.drawImage(tempCanvas, 0, 0);
              foregroundCtx.globalCompositeOperation = "destination-in";
              foregroundCtx.drawImage(maskCanvas, 0, 0);
              foregroundCtx.globalCompositeOperation = "source-over";

              // Save processing state
              if (processedForegroundRef.current) {
                processedForegroundRef.current.src =
                  foregroundCanvas.toDataURL("image/png");
              }

              // 2. Composite Final high-res branded image
              context.drawImage(
                brandedBackground,
                0,
                0,
                OUTPUT_WIDTH,
                OUTPUT_HEIGHT,
              );

              if (processedForegroundRef.current) {
                const finalScale = Math.min(
                  OUTPUT_WIDTH / imgWidth,
                  OUTPUT_HEIGHT / imgHeight,
                );
                const finalWidth = imgWidth * finalScale;
                const finalHeight = imgHeight * finalScale;
                context.drawImage(
                  processedForegroundRef.current,
                  (OUTPUT_WIDTH - finalWidth) / 2,
                  (OUTPUT_HEIGHT - finalHeight) / 2,
                  finalWidth,
                  finalHeight,
                );
              }

              context.drawImage(template, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

              const imageDataUrl = canvas.toDataURL("image/jpeg", 0.9);
              setCapturedImage(imageDataUrl);
              stopWebcam();
              setIsProcessing(false); // End processing state
            };
          };

          template.onerror = () => {
            alert(
              "සමාවන්න, අන්තර්ජාල සම්බන්ධතාවයේ දෝෂයක්. කරුණාකර පිටුව Refresh කරන්න.",
            );
            setIsProcessing(false);
          };
        };
      };

      reader.onerror = () => {
        alert("ෆොටෝ එක ලබාගැනීමට නොහැකි විය. කරුණාකර නැවත උත්සාහ කරන්න.");
        setIsProcessing(false);
      };

      reader.readAsDataURL(file);
    }
  };

  if (!isClient) return null;

  return (
    <Box>
      <WebcamContainer $isCaptured={!!capturedImage}>
        {capturedImage ? (
          <>
            <PreviewImg src={capturedImage} alt="Branded capture preview" />
            <ButtonContainer>
              <IconButton onClick={resetState} color="#FF4D4D">
                <RefreshCw size={28} />
              </IconButton>
              <IconButton onClick={saveImage} color="#4CAF50" $isCoreAction>
                <Download size={32} />
              </IconButton>
            </ButtonContainer>
          </>
        ) : (
          <>
            <WebcamVideo ref={videoRef} autoPlay muted playsInline />
            <WebcamCanvas ref={canvasRef} />
            <ProcessedForeground
              ref={processedForegroundRef}
              alt="Foreground for processing"
            />
            <ButtonContainer>
              <IconButton
                onClick={captureImage}
                color="#007BFF"
                disabled={isProcessing || modelLoadingState !== "loaded"}
                $isCoreAction
              >
                {isProcessing ? (
                  <SpinningIcon>
                    <Loader2 size={36} />
                  </SpinningIcon>
                ) : modelLoadingState === "idle" ||
                  modelLoadingState === "loading" ? (
                  <SpinningIcon>
                    <Loader2 size={36} />
                  </SpinningIcon>
                ) : (
                  <Camera size={36} />
                )}
              </IconButton>
              <label>
                <FileInput
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  disabled={isProcessing || modelLoadingState !== "loaded"}
                />
                <IconButton
                  as="span"
                  color="#6A1B9A"
                  disabled={isProcessing || modelLoadingState !== "loaded"}
                  style={{
                    backgroundColor:
                      isProcessing || modelLoadingState !== "loaded"
                        ? "#6c757d"
                        : "#6A1B9A",
                  }}
                >
                  {isProcessing ? (
                    <SpinningIcon>
                      <Loader2 size={28} />
                    </SpinningIcon>
                  ) : modelLoadingState === "idle" ||
                    modelLoadingState === "loading" ? (
                    <SpinningIcon>
                      <Loader2 size={28} />
                    </SpinningIcon>
                  ) : (
                    <Upload size={28} />
                  )}
                </IconButton>
              </label>
            </ButtonContainer>
          </>
        )}
      </WebcamContainer>
      <Box
        mt={10}
        p={3}
        sx={{ backgroundColor: "#f8f9fa", borderRadius: 2, boxShadow: 3 }}
      >
        <Typography variant="h5" fontWeight="bold" color="primary" gutterBottom>
          WinMart ත්‍යාග ලබා දීම වෙත සාදරයෙන් පිළිගනිමු.
        </Typography>
        <Typography variant="body1" sx={{ lineHeight: 1.8 }}>
          {modelLoadingState === "loaded"
            ? " AI මාදිලිය සක්‍රිය වී ඇත! ඔබට සහභාගී විය හැක."
            : modelLoadingState === "idle" || modelLoadingState === "loading"
              ? " AI මාදිලිය සක්‍රිය වෙමින් පවතී... කරුණාකර මොහොතක් රැඳී සිටින්න."
              : " AI මාදිලිය සක්‍රිය කිරීමට නොහැකි විය. කරුණාකර පිටුව Refresh කරන්න."}
        </Typography>
        {modelLoadingState === "loaded" && (
          <>
            <Typography variant="body1" sx={{ lineHeight: 1.8 }} mt={1}>
              සහභාගී වීමට මෙම පියවර සහ මඟ පෙන්වීම අනුගමනය කරන්න.
            </Typography>
            <Box mt={2}>
              <Typography variant="body1" p={2}>
                <strong>පියවර 1 :</strong> ඔබගේ ඡායාරූපයක් උඩුගත(Upload) කර හෝ
                ග්‍රහණය(Capture) කරන්න. අපගේ AI ඔබගේ පසුබිම(Background) ඉවත්
                කරනු ඇත.
              </Typography>
              <Typography variant="body1" p={2}>
                <strong>පියවර 2 :</strong> රූපය සැකසෙමින් පවතී...
                (Processing...) පණිවිඩය පෙන්වන තෙක් මොහොතක් රැඳී සිටින්න.
              </Typography>
              <Typography variant="body1" p={2}>
                <strong>පියවර 3 :</strong> අවසාන ප්‍රවර්ධන කාඩ්පත (Branded
                Promotional Card) පෙන්වන විට, <strong>Download</strong> කරගන්න.
              </Typography>
              <Typography variant="body1" p={2}>
                <strong>පියවර 4 :</strong> <strong>Download</strong> කරගත් රූපය
                අපගේ WinMart පේජය ටැග් කර facebook මත පළ කරන්න. <br />
                <strong style={{ color: "red" }}>
                  (අපගේ ෆේස්බුක් පිටුවට <strong>Like</strong> කර තිබීම අනිවාර්ය
                  වේ.)
                </strong>
              </Typography>
            </Box>
          </>
        )}
      </Box>
    </Box>
  );
};

export default WebcamCapture;
