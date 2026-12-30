import { renderShareImage, SHARE_IMAGE_SIZE } from "@/lib/shareImage";

export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/png";
export const alt = "An invitation to a PlayTogether room";

export default async function Image({ params }: { params: Promise<{ roomId: string }> }) {
  return renderShareImage((await params).roomId);
}
