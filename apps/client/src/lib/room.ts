export const validatePartialRoomId = (roomId: string) => {
  return /^\d*$/.test(roomId);
};

export const validateFullRoomId = (roomId: string) => {
  return /^[0-9]{6}$/.test(roomId);
};

/** Takes only the room code from a scanned invite, so a scan can never open another site. */
export const getScannedRoomId = (text: string) => /(?:^|\/room\/)(\d{6})(?:$|[/?#])/.exec(text.trim())?.[1] ?? null;

export const createUserId = () => {
  if (window.crypto && crypto.randomUUID) {
    return crypto.randomUUID();
  } else {
    // Fallback for insecure contexts
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
  }
};
