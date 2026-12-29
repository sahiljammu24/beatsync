import { useEffect, useState } from "react";

const leave = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
};

/** Fills the page, and the whole screen where the browser allows it (iPhones don't). */
export const useFullScreen = () => {
  const [isOn, setIsOn] = useState(false);

  useEffect(() => {
    const handleChange = () => setIsOn(!!document.fullscreenElement);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOn(false);
    };
    document.addEventListener("fullscreenchange", handleChange);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("fullscreenchange", handleChange);
      document.removeEventListener("keydown", handleKeyDown);
      leave();
    };
  }, []);

  const toggle = () => {
    setIsOn(!isOn);
    if (isOn) leave();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return { isOn, toggle };
};
