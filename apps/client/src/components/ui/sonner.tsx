"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner, ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "dark" } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      position="top-right"
      // Below the room header, so Invite stays reachable
      offset={{ top: 64 }}
      mobileOffset={{ top: 60 }}
      // Inline, because sonner's own stylesheet beats Tailwind classes
      style={
        {
          "--normal-bg": "var(--color-neutral-800)",
          "--normal-text": "var(--color-neutral-50)",
          "--normal-border": "var(--color-neutral-700)",
          fontFamily: "inherit",
        } as React.CSSProperties
      }
      toastOptions={{
        actionButtonStyle: { background: "var(--primary)", color: "var(--primary-foreground)" },
      }}
      {...props}
    />
  );
};

export { Toaster };
