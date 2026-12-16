import React from "react"
import { ThreeDPhotoCarousel } from "@/components/ui/3d-carousel"
import { usePrivateCarousel } from "@/assets/cards"

export function ThreeDPhotoCarouselDemo() {
  const images = usePrivateCarousel()
  return (
    <div className="w-full max-w-4xl">
      <div className="min-h-[500px] flex flex-col justify-center border border-dashed rounded-lg space-y-4">
        <div className="p-2">
          <ThreeDPhotoCarousel images={images} />
        </div>
      </div>
    </div>
  )
}

export default ThreeDPhotoCarouselDemo

