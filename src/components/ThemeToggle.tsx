import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export default function ThemeToggle() {
  // Light unless the user has picked dark with this button. The older "theme"
  // key was written automatically from the device setting, so it is ignored.
  const [dark, setDark] = useState(
    () => typeof window !== "undefined" && localStorage.getItem("theme-choice") === "dark"
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const toggle = () => {
    localStorage.setItem("theme-choice", dark ? "light" : "dark");
    setDark(!dark);
  };

  return (
    <button
      onClick={toggle}
      className="flex items-center gap-1.5 rounded-full border border-border bg-card p-2 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:px-3"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      <span className="hidden sm:inline">{dark ? "Light" : "Dark"}</span>
    </button>
  );
}
