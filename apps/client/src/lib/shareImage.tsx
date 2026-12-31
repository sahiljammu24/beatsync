import { ImageResponse } from "next/og";
import { validateFullRoomId } from "./room";

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };

// The image renderer reads neither Tailwind nor oklch, so the theme's colors are repeated as hex
const BLACK = "#120e0d";
const CORAL = "#ff7a50";
const PAPER = "#fbf7fc";

/** The picture chat apps show under a PlayTogether link. */
export const renderShareImage = (roomId?: string) => {
  const isRoom = !!roomId && validateFullRoomId(roomId);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: BLACK,
        color: PAPER,
        position: "relative",
      }}
    >
      {[620, 480, 340, 200].map((size, index) => (
        <div
          key={size}
          style={{
            position: "absolute",
            width: size,
            height: size,
            right: 130 - size / 2,
            top: 315 - size / 2,
            borderRadius: size,
            background: index % 2 ? BLACK : CORAL,
          }}
        />
      ))}
      <div style={{ fontSize: 40 }}>PlayTogether</div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ fontSize: isRoom ? 56 : 88, lineHeight: 1.1, maxWidth: 700 }}>
          {isRoom ? "Listen with me in room" : "One song on every device, in time"}
        </div>
        {isRoom && <div style={{ fontSize: 168, lineHeight: 1.1, color: CORAL }}>{roomId}</div>}
      </div>
      <div style={{ fontSize: 32 }}>Open the link, then press Start listening</div>
    </div>,
    SHARE_IMAGE_SIZE
  );
};
