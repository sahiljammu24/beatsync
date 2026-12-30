import { renderShareImage, SHARE_IMAGE_SIZE } from "@/lib/shareImage";

export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/png";
export const alt = "PlayTogether: one song on every device, in time";

export default function Image() {
  return renderShareImage();
}
