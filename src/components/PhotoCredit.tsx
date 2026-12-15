import { withUtm, type CityPhoto } from "@/lib/cityPhoto";

const link = "underline decoration-white/50 underline-offset-2 hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-white";

/** "Photo by [name] on Unsplash", both linking back with Unsplash's referral params (their guideline). */
export function PhotoCredit({ photo, className = "" }: { photo: CityPhoto; className?: string }) {
  return (
    <p className={`text-xs text-white/85 [text-shadow:0_1px_2px_rgb(0_0_0/0.6)] ${className}`}>
      Photo by{" "}
      <a className={link} href={withUtm(photo.photographerUrl)} target="_blank" rel="noopener noreferrer">
        {photo.photographer}
      </a>{" "}
      on{" "}
      <a className={link} href={withUtm("https://unsplash.com/")} target="_blank" rel="noopener noreferrer">
        Unsplash
      </a>
    </p>
  );
}
