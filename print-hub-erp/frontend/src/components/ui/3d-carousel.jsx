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

const IS_SERVER = typeof window === "undefined"

export function useMediaQuery(
  query,
  {
    defaultValue = false,
    initializeWithValue = true,
  } = {}
) {
  const getMatches = (q) => {
    if (IS_SERVER) {
      return defaultValue
    }
    return window.matchMedia(q).matches
  }

  const [matches, setMatches] = useState(() => {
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



const transitionOverlay = { duration: 0.4, ease: [0.32, 0.72, 0, 1] }

const CardFace = ({ imgUrl, index, faceWidth, faceCount, radius, handleClick }) => {
  const [hovered, setHovered] = useState(false)

  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        height: "100%",
        transformOrigin: "center",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: "16px",
        padding: "10px 6px",
        width: `${faceWidth}px`,
        transform: `rotateY(${index * (360 / faceCount)}deg) translateZ(${radius}px)`,
        cursor: "pointer",
      }}
      role="button"
      tabIndex={0}
      aria-label={`Preview design ${index+1}`}
      onKeyDown={event=>{
        if(event.key==='Enter'||event.key===' '){
          event.preventDefault()
          handleClick(imgUrl,index)
        }
      }}
      onClick={() => handleClick(imgUrl, index)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: "14px",
          overflow: "visible",
          boxShadow: hovered
            ? "0 20px 48px rgba(0, 0, 0, 0.6), 0 0 0 2px rgba(212, 165, 116, 0.6)"
            : "0 14px 32px rgba(0, 0, 0, 0.45)",
          border: hovered
            ? "1.5px solid rgba(212, 165, 116, 0.7)"
            : "1.5px solid rgba(212, 165, 116, 0.35)",
          background: "#1c1815",
          transform: hovered ? "scale(1.08)" : "scale(1)",
          transition: "transform 0.3s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.3s ease, border-color 0.3s ease",
        }}
      >
        {/* Plain img — no motion, no layoutId, no layout tracking → no scroll glitch */}
        <img
          src={imgUrl}
          alt={`Wedding Card Design ${index + 1}`}
          style={{
            pointerEvents: "none",
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
            userSelect: "none",
          }}
        />
      </div>
    </div>
  )
}

const Carousel = memo(
  ({
    handleClick,
    controls,
    cards,
    isCarouselActive,
    autoRotate = true,
    speed = 1.0,
  }) => {
    const isScreenSizeSm = useMediaQuery("(max-width: 640px)")
    const cylinderWidth = isScreenSizeSm ? 840 : 1180
    const faceCount = cards.length || 1
    const faceWidth = cylinderWidth / faceCount
    const radius = cylinderWidth / (2 * Math.PI)
    const rotation = useMotionValue(0)
    const [isDragging, setIsDragging] = useState(false)

    const transform = useTransform(
      rotation,
      (value) => `rotate3d(0, 1, 0, ${value}deg)`
    )

    useEffect(() => {
      if (!autoRotate || !isCarouselActive || isDragging) return

      let animationFrameId
      let lastTime = performance.now()

      const animate = (time) => {
        const delta = (time - lastTime) / 1000
        lastTime = time
        rotation.set(rotation.get() - 16 * speed * delta)
        animationFrameId = requestAnimationFrame(animate)
      }

      animationFrameId = requestAnimationFrame(animate)
      return () => cancelAnimationFrame(animationFrameId)
    }, [autoRotate, isCarouselActive, isDragging, speed, rotation])

    return (
      <div
        style={{
          display: "flex",
          height: "100%",
          alignItems: "center",
          justifyContent: "center",
          perspective: "1100px",
          transformStyle: "preserve-3d",
        }}
      >
        <motion.div
          drag={isCarouselActive ? "x" : false}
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
            <CardFace
              key={`face-${i}`}
              imgUrl={imgUrl}
              index={i}
              faceWidth={faceWidth}
              faceCount={faceCount}
              radius={radius}
              handleClick={handleClick}
            />
          ))}
        </motion.div>
      </div>
    )
  }
)

function ThreeDPhotoCarousel({
  images = [],
  height = 380,
  autoRotate = true,
  speed = 1.0,
}) {
  const [activeImg, setActiveImg] = useState(null)
  const [isCarouselActive, setIsCarouselActive] = useState(true)
  const controls = useAnimation()
  const cards = useMemo(() => images, [images])

  const handleClick = React.useCallback((imgUrl) => {
    setActiveImg(imgUrl)
    setIsCarouselActive(false)
    controls.stop()
  }, [controls])

  const closeRef=React.useRef(null)
  useEffect(()=>{
    if(!activeImg)return
    const previous=document.activeElement
    closeRef.current?.focus({preventScroll:true})
    return ()=>previous?.focus({preventScroll:true})
  },[activeImg])

  const handleClose = () => {
    setActiveImg(null)
    setIsCarouselActive(true)
  }

  return (
    <div style={{ position: "relative", width: "100%" }}>
      {/* Lightbox Modal — simple fade, no layout tracking */}
      <AnimatePresence>
        {activeImg && (
          <motion.div
            key="lightbox-overlay"
            role="dialog"
            aria-label="Design preview"
            onKeyDown={e=>{if(e.key==='Escape')handleClose()}}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleClose}
            style={{
              position: "fixed",
              inset: 0,
              backgroundColor: "rgba(0, 0, 0, 0.82)",
              backdropFilter: "blur(10px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 9999,
              cursor: "zoom-out",
            }}
            transition={transitionOverlay}
          >
            <motion.div
              key="lightbox-card"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
              style={{
                position: "relative",
                maxWidth: "90vw",
                maxHeight: "85vh",
                borderRadius: "20px",
                overflow: "hidden",
                boxShadow: "0 24px 60px rgba(0,0,0,0.7)",
                border: "2px solid rgba(212, 165, 116, 0.6)",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={activeImg}
                alt="Selected Wedding Card"
                style={{
                  maxWidth: "100%",
                  maxHeight: "80vh",
                  display: "block",
                  objectFit: "contain",
                }}
              />
              <button ref={closeRef} aria-label="Close preview" type="button"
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
        style={{
          position: "relative",
          height: `${height + 120}px`,
          paddingTop: "60px",
          paddingBottom: "60px",
          width: "100%",
          maxWidth: "680px",
          margin: "0 auto",
          overflow: "visible",
          maskImage: "linear-gradient(to right, transparent, black 12%, black 88%, transparent)",
          WebkitMaskImage: "linear-gradient(to right, transparent, black 12%, black 88%, transparent)",
        }}
      >
        <div style={{ height: `${height}px`, width: "100%" }}>
          <Carousel
            handleClick={handleClick}
            controls={controls}
            cards={cards}
            isCarouselActive={isCarouselActive}
            autoRotate={autoRotate}
            speed={speed}
          />
        </div>
      </div>
    </div>
  )
}

export { ThreeDPhotoCarousel }
export default ThreeDPhotoCarousel
