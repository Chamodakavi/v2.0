"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import styled, { keyframes } from "styled-components";
import { Camera, RefreshCw, Download, Upload, Loader2 } from "lucide-react";
import { Box, Typography } from "@mui/material";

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

// Helper function to safely load images
const loadImage = (src: string): Promise<HTMLImageElement> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(
        new Error(
          `Image failed to load: ${src}. Check spelling and public folder!`,
        ),
      );
    img.src = src;
  });
};

const WebcamCapture = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const bodyPixNetRef = useRef<bodyPix.BodyPix | null>(null);

  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isClient, setIsClient] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [modelLoadingState, setModelLoadingState] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");

  const overlayImage = "/art.png";
  const fullWinMartBackground = "/bg1.avif";

  const OUTPUT_WIDTH = 1080;
  const OUTPUT_HEIGHT = 1920;

  const loadBodyPixModel = useCallback(async () => {
    if (bodyPixNetRef.current || modelLoadingState === "loading") return;
    setModelLoadingState("loading");

    try {
      await tf.ready();
      const net = await bodyPix.load({
        architecture: "MobileNetV1",
        outputStride: 16,
        multiplier: 1.0,
        quantBytes: 2,
      });
      bodyPixNetRef.current = net;
      setModelLoadingState("loaded");
      startWebcam();
    } catch (error) {
      console.error("Error loading BodyPix model", error);
      setModelLoadingState("error");
      alert("සමාවන්න, AI මාදිලිය සක්‍රිය කිරීමට නොහැකි විය.");
    }
  }, [modelLoadingState]);

  useEffect(() => {
    setIsClient(true);
    loadBodyPixModel();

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
        streamRef.current = stream;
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

    setIsProcessing(true);

    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");

      if (!context) throw new Error("Canvas context not found");

      const [template, brandedBackground] = await Promise.all([
        loadImage(overlayImage),
        loadImage(fullWinMartBackground),
      ]);

      canvas.width = OUTPUT_WIDTH;
      canvas.height = OUTPUT_HEIGHT;
      context.clearRect(0, 0, canvas.width, canvas.height);

      const scale = Math.max(
        OUTPUT_WIDTH / video.videoWidth,
        OUTPUT_HEIGHT / video.videoHeight,
      );
      const imgWidth = video.videoWidth * scale;
      const imgHeight = video.videoHeight * scale;

      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = imgWidth;
      tempCanvas.height = imgHeight;
      const tempCtx = tempCanvas.getContext("2d");
      if (!tempCtx) throw new Error("Temp canvas context not found");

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

      const net = bodyPixNetRef.current;

      // AI Processing
      const segmentation = await net.segmentPerson(tempCanvas, {
        internalResolution: "high",
        segmentationThreshold: 0.75,
      });

      // ---> FIX IS HERE: Fore/Background colors swapped correctly! <---
      const foregroundColor = { r: 255, g: 255, b: 255, a: 255 }; // Solid white for the person
      const backgroundColor = { r: 0, g: 0, b: 0, a: 0 }; // Transparent for the background
      const foregroundMask = bodyPix.toMask(
        segmentation,
        foregroundColor,
        backgroundColor,
      );

      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = imgWidth;
      maskCanvas.height = imgHeight;
      const maskCtx = maskCanvas.getContext("2d");
      if (!maskCtx) throw new Error("Mask canvas context not found");
      maskCtx.putImageData(foregroundMask, 0, 0);

      const foregroundCanvas = document.createElement("canvas");
      foregroundCanvas.width = imgWidth;
      foregroundCanvas.height = imgHeight;
      const foregroundCtx = foregroundCanvas.getContext("2d");
      if (!foregroundCtx)
        throw new Error("Foreground canvas context not found");

      foregroundCtx.filter = "blur(1px)";

      foregroundCtx.drawImage(tempCanvas, 0, 0);
      foregroundCtx.globalCompositeOperation = "destination-in";
      foregroundCtx.drawImage(maskCanvas, 0, 0);
      foregroundCtx.globalCompositeOperation = "source-over";

      // Draw Final Layers
      context.drawImage(brandedBackground, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

      const finalScale = Math.min(
        OUTPUT_WIDTH / imgWidth,
        OUTPUT_HEIGHT / imgHeight,
      );
      const finalWidth = imgWidth * finalScale;
      const finalHeight = imgHeight * finalScale;

      context.drawImage(
        foregroundCanvas,
        (OUTPUT_WIDTH - finalWidth) / 2,
        (OUTPUT_HEIGHT - finalHeight) / 2,
        finalWidth,
        finalHeight,
      );

      context.drawImage(template, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

      const imageDataUrl = canvas.toDataURL("image/jpeg", 0.9);
      setCapturedImage(imageDataUrl);
      stopWebcam();
    } catch (error) {
      console.error("Error during capture/processing:", error);
      alert(
        "සමාවන්න, අන්තර්ජාල සම්බන්ධතාවයේ දෝෂයක් හෝ රූප සැකසීමේ දෝෂයක්. කරුණාකර නැවත උත්සාහ කරන්න.",
      );
    } finally {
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

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file || !canvasRef.current || isProcessing || !bodyPixNetRef.current)
      return;

    setIsProcessing(true);

    try {
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas context not found");

      const uploadedImage = await new Promise<HTMLImageElement>(
        (resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = reader.result as string;
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        },
      );

      const [template, brandedBackground] = await Promise.all([
        loadImage(overlayImage),
        loadImage(fullWinMartBackground),
      ]);

      canvas.width = OUTPUT_WIDTH;
      canvas.height = OUTPUT_HEIGHT;
      context.clearRect(0, 0, canvas.width, canvas.height);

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
      if (!tempCtx) throw new Error("Temp canvas context not found");

      const imgX = (tempCanvas.width - imgWidth) / 2;
      const imgY = (tempCanvas.height - imgHeight) / 2;
      tempCtx.drawImage(uploadedImage, imgX, imgY, imgWidth, imgHeight);

      const net = bodyPixNetRef.current;

      const segmentation = await net.segmentPerson(tempCanvas, {
        internalResolution: "medium",
        segmentationThreshold: 0.6,
      });

      // ---> FIX IS HERE TOO <---
      const foregroundColor = { r: 255, g: 255, b: 255, a: 255 }; // Solid white for the person
      const backgroundColor = { r: 0, g: 0, b: 0, a: 0 }; // Transparent for the background
      const foregroundMask = bodyPix.toMask(
        segmentation,
        foregroundColor,
        backgroundColor,
      );

      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = imgWidth;
      maskCanvas.height = imgHeight;
      const maskCtx = maskCanvas.getContext("2d");
      if (!maskCtx) throw new Error("Mask canvas context not found");
      maskCtx.putImageData(foregroundMask, 0, 0);

      const foregroundCanvas = document.createElement("canvas");
      foregroundCanvas.width = imgWidth;
      foregroundCanvas.height = imgHeight;
      const foregroundCtx = foregroundCanvas.getContext("2d");
      if (!foregroundCtx)
        throw new Error("Foreground canvas context not found");

      foregroundCtx.drawImage(tempCanvas, 0, 0);
      foregroundCtx.globalCompositeOperation = "destination-in";
      foregroundCtx.drawImage(maskCanvas, 0, 0);
      foregroundCtx.globalCompositeOperation = "source-over";

      context.drawImage(brandedBackground, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

      const finalScale = Math.min(
        OUTPUT_WIDTH / imgWidth,
        OUTPUT_HEIGHT / imgHeight,
      );
      const finalWidth = imgWidth * finalScale;
      const finalHeight = imgHeight * finalScale;

      context.drawImage(
        foregroundCanvas,
        (OUTPUT_WIDTH - finalWidth) / 2,
        (OUTPUT_HEIGHT - finalHeight) / 2,
        finalWidth,
        finalHeight,
      );

      context.drawImage(template, 0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);

      const imageDataUrl = canvas.toDataURL("image/jpeg", 0.9);
      setCapturedImage(imageDataUrl);
      stopWebcam();
    } catch (error) {
      console.error("Error during upload/processing:", error);
      alert(
        "ෆොටෝ එක ලබාගැනීමට හෝ සැකසීමට නොහැකි විය. කරුණාකර නැවත උත්සාහ කරන්න.",
      );
    } finally {
      setIsProcessing(false);
      event.target.value = "";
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
