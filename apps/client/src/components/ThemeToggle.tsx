"use client";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "./ui/button";

/** Follows the device's own setting until someone presses this. */
export const ThemeToggle = () => {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Switch between light and dark"
      title="Switch between light and dark"
      onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}
      className="size-8 cursor-pointer rounded-full text-neutral-300 hover:text-white"
    >
      {/* CSS picks the icon, because the server can't know the theme */}
      <Moon className="hidden light:block" />
      <Sun className="light:hidden" />
    </Button>
  );
};
