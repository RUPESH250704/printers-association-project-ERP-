"use client"

import React, { memo, useEffect, useLayoutEffect, useMemo, useState } from "react"
import {
  AnimatePresence,
  motion,
  useAnimation,
  useMotionValue,
  useTransform,
} from "framer-motion"

export const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect

type UseMediaQueryOptions = {
  defaultValue?: boolean
  initializeWithValue?: boolean
}

const IS_SERVER = typeof window === "undefined"

export function useMediaQuery(
  query: string,
  {
    defaultValue = false,
    initializeWithValue = true,
  }: UseMediaQueryOptions = {}
): boolean {
  const getMatches = (query: string): boolean => {
    if (IS_SERVER) {
      return defaultValue
    }
    return window.matchMedia(query).matches
  }

  const [matches, setMatches] = useState<boolean>(() => {
    if (initializeWithValue) {
      return getMatches(query)
    }
    return defaultValue
  })

  const handleChange = () => {
    setMatches(getMatches(query))
  }

  useIsomorphicLayoutEffect(() => {
    const matchMedia = window.matchMedia(query)
    handleChange()

    matchMedia.addEventListener("change", handleChange)

    return () => {
      matchMedia.removeEventListener("change", handleChange)
    }
  }, [query])

  return matches
}

import CAROUSEL_CARDS from '@/assets/cards';

const DEFAULT_WEDDING_IMAGES = CAROUSEL_CARDS;

const duration = 0.15
const transition = { duration, ease: [0.32, 0.72, 0, 1], filter: "blur(4px)" }
const transitionOverlay = { duration: 0.5, ease: [0.32, 0.72, 0, 1] }

interface CarouselProps {
  handleClick: (imgUrl: string, index: number) => void
  controls: any
  cards: string[]
  isCarouselActive: boolean
  autoRotate?: boolean
  speed?: number
}

const Carousel = memo(
  ({
    handleClick,
    controls,
    cards,
    isCarouselActive,
    autoRotate = true,
    speed = 1.0,
  }: CarouselProps) => {
    const isScreenSizeSm = useMediaQuery("(max-width: 640px)")
    const cylinderWidth = isScreenSizeSm ? 850 : 1350
    const faceCount = cards.length || 1
    const faceWidth = cylinderWidth / faceCount
    const radius = cylinderWidth / (2 * Math.PI)
    const rotation = useMotionValue(0)
    const [isDragging, setIsDragging] = useState(false)
    const [isHovered, setIsHovered] = useState(false)

    const transform = useTransform(
      rotation,
      (value) => `rotate3d(0, 1, 0, ${value}deg)`
    )

    // Smooth continuous auto-rotation loop
    useEffect(() => {
      if (!autoRotate || !isCarouselActive || isDragging || isHovered) return

      let animationFrameId: number
      let lastTime = performance.now()

      const animate = (time: number) => {
        const delta = (time - lastTime) / 1000
        lastTime = time

        const step = 16 * speed * delta
        rotation.set(rotation.get() - step)

        animationFrameId = requestAnimationFrame(animate)
      }

      animationFrameId = requestAnimationFrame(animate)
      return () => cancelAnimationFrame(animationFrameId)
    }, [autoRotate, isCarouselActive, isDragging, isHovered, speed, rotation])

    return (
      <div
        className="flex h-full items-center justify-center bg-transparent"
        style={{
          display: "flex",
          height: "100%",
          alignItems: "center",
          justifyContent: "center",
          perspective: "1100px",
          transformStyle: "preserve-3d",
          willChange: "transform",
        }}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        <motion.div
          drag={isCarouselActive ? "x" : false}
          className="relative flex h-full origin-center cursor-grab justify-center active:cursor-grabbing"
          style={{
            position: "relative",
            display: "flex",
            height: "100%",
            transformOrigin: "center",
            justifyContent: "center",
            cursor: "grab",
            transform,
            rotateY: rotation,
            width: cylinderWidth,
            transformStyle: "preserve-3d",
          }}
          onDragStart={() => setIsDragging(true)}
          onDrag={(_, info) => {
            if (isCarouselActive) {
              rotation.set(rotation.get() + info.offset.x * 0.05)
            }
          }}
          onDragEnd={(_, info) => {
            setIsDragging(false)
            if (isCarouselActive) {
              controls.start({
                rotateY: rotation.get() + info.velocity.x * 0.05,
                transition: {
                  type: "spring",
                  stiffness: 100,
                  damping: 30,
                  mass: 0.1,
                },
              })
            }
          }}
          animate={controls}
        >
          {cards.map((imgUrl, i) => (
            <motion.div
              key={`key-${imgUrl}-${i}`}
              className="absolute flex h-full origin-center items-center justify-center rounded-xl p-2"
              style={{
                position: "absolute",
                display: "flex",
                height: "100%",
                transformOrigin: "center",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "16px",
                padding: "6px",
                width: `${faceWidth}px`,
                transform: `rotateY(${
                  i * (360 / faceCount)
                }deg) translateZ(${radius}px)`,
                cursor: "pointer",
              }}
              onClick={() => handleClick(imgUrl, i)}
            >
              <div
                style={{
                  width: "100%",
                  height: "92%",
                  borderRadius: "14px",
                  overflow: "hidden",
                  boxShadow: "0 14px 32px rgba(0, 0, 0, 0.45), 0 0 1px rgba(212, 165, 116, 0.4)",
                  border: "1.5px solid rgba(212, 165, 116, 0.35)",
                  background: "#1c1815",
                  transition: "transform 0.25s ease, border-color 0.25s ease",
                }}
              >
                <motion.img
                  src={imgUrl}
                  alt={`Wedding Card Design ${i + 1}`}
                  layoutId={`img-${imgUrl}`}
                  className="pointer-events-none w-full h-full object-cover"
                  style={{
                    pointerEvents: "none",
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    aspectRatio: "3/4",
                    display: "block",
                  }}
                  initial={{ filter: "blur(4px)" }}
                  layout="position"
                  animate={{ filter: "blur(0px)" }}
                  transition={transition}
                />
              </div>
            </motion.div>
          ))}
        </motion.div>
      </div>
    )
  }
)

interface ThreeDPhotoCarouselProps {
  images?: string[]
  height?: number
  initialAutoRotate?: boolean
  initialSpeed?: number
}

function ThreeDPhotoCarousel({
  images = DEFAULT_WEDDING_IMAGES,
  height = 310,
  initialAutoRotate = true,
  initialSpeed = 1.0,
}: ThreeDPhotoCarouselProps) {
  const [activeImg, setActiveImg] = useState<string | null>(null)
  const [isCarouselActive, setIsCarouselActive] = useState(true)
  const [autoRotate, setAutoRotate] = useState(initialAutoRotate)
  const [speed, setSpeed] = useState(initialSpeed)
  const controls = useAnimation()
  const cards = useMemo(() => images, [images])

  const handleClick = (imgUrl: string) => {
    setActiveImg(imgUrl)
    setIsCarouselActive(false)
    controls.stop()
  }

  const handleClose = () => {
    setActiveImg(null)
    setIsCarouselActive(true)
  }

  return (
    <motion.div layout className="relative w-full" style={{ position: "relative", width: "100%" }}>
      {/* Lightbox Modal */}
      <AnimatePresence mode="sync">
        {activeImg && (
          <motion.div
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0 }}
            layoutId={`img-container-${activeImg}`}
            layout="position"
            onClick={handleClose}
            className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-50 p-4"
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(0, 0, 0, 0.8)",
              backdropFilter: "blur(10px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
              cursor: "zoom-out",
              willChange: "opacity",
            }}
            transition={transitionOverlay}
          >
            <motion.div
              style={{
                position: "relative",
                maxWidth: "90vw",
                maxHeight: "85vh",
                borderRadius: "20px",
                overflow: "hidden",
                boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
                border: "2px solid rgba(212, 165, 116, 0.6)",
              }}
            >
              <motion.img
                layoutId={`img-${activeImg}`}
                src={activeImg}
                alt="Selected Wedding Card"
                style={{
                  maxWidth: "100%",
                  maxHeight: "80vh",
                  display: "block",
                  objectFit: "contain",
                }}
                initial={{ scale: 0.5 }}
                animate={{ scale: 1 }}
                transition={{
                  delay: 0.15,
                  duration: 0.4,
                  ease: [0.25, 0.1, 0.25, 1],
                }}
              />
              <button
                onClick={handleClose}
                style={{
                  position: "absolute",
                  top: "12px",
                  right: "12px",
                  width: "36px",
                  height: "36px",
                  borderRadius: "50%",
                  border: "none",
                  background: "rgba(0,0,0,0.65)",
                  color: "#ffffff",
                  fontSize: "18px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3D Cylinder Container */}
      <div
        className="relative w-full overflow-hidden"
        style={{
          position: "relative",
          height: `${height}px`,
          width: "100%",
          overflow: "hidden",
          maskImage: "linear-gradient(to right, transparent, black 12%, black 88%, transparent)",
          WebkitMaskImage: "linear-gradient(to right, transparent, black 12%, black 88%, transparent)",
        }}
      >
        <Carousel
          handleClick={handleClick}
          controls={controls}
          cards={cards}
          isCarouselActive={isCarouselActive}
          autoRotate={autoRotate}
          speed={speed}
        />
      </div>

      {/* Auto-Rotate & Speed Control Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          marginTop: "6px",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => setAutoRotate(!autoRotate)}
          title={autoRotate ? "Pause Auto-Rotate" : "Start Auto-Rotate"}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "7px",
            padding: "5px 14px",
            borderRadius: "20px",
            border: "1px solid rgba(212, 165, 116, 0.35)",
            background: autoRotate ? "rgba(212, 165, 116, 0.18)" : "rgba(255, 255, 255, 0.05)",
            color: autoRotate ? "#f5e6d3" : "#8c8c91",
            fontSize: "12px",
            fontWeight: 600,
            cursor: "pointer",
            transition: "all 0.2s ease",
            backdropFilter: "blur(6px)",
          }}
        >
          <span
            style={{
              width: "6px",
              height: "6px",
              borderRadius: "50%",
              backgroundColor: autoRotate ? "#4ade80" : "#8c8c91",
              boxShadow: autoRotate ? "0 0 6px #4ade80" : "none",
            }}
          />
          <span>{autoRotate ? "Auto Rotate: ON" : "Auto Rotate: PAUSED"}</span>
        </button>

        {/* Speed Adjustment Selector */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "4px",
            padding: "3px 6px",
            borderRadius: "16px",
            background: "rgba(0, 0, 0, 0.45)",
            border: "1px solid rgba(212, 165, 116, 0.25)",
            backdropFilter: "blur(6px)",
          }}
        >
          <span style={{ fontSize: "11px", color: "#a89484", marginRight: "4px", fontWeight: 500, paddingLeft: "4px" }}>
            Speed:
          </span>
          {[
            { label: "0.5x", val: 0.5 },
            { label: "1x", val: 1.0 },
            { label: "1.5x", val: 1.5 },
            { label: "2x", val: 2.0 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setSpeed(preset.val)
                if (!autoRotate) setAutoRotate(true)
              }}
              style={{
                padding: "3px 9px",
                borderRadius: "12px",
                border: "none",
                background: speed === preset.val && autoRotate ? "#d4a574" : "transparent",
                color: speed === preset.val && autoRotate ? "#2b1810" : "#8c8c91",
                fontSize: "11px",
                fontWeight: 700,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>
    </motion.div>
  )
}

export { ThreeDPhotoCarousel }
export default ThreeDPhotoCarousel
