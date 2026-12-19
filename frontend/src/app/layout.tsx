import { AppProviders } from "../components/providers";
import type { ReactNode } from "react";
import "@fontsource-variable/manrope/wght.css";
import "react-day-picker/style.css";
import "../styles/global.css";

export const metadata = {
  title: "Formline | Fitness session management",
  description: "Plan, manage, and track your fitness training sessions.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body><AppProviders>{children}</AppProviders></body>
    </html>
  );
}
