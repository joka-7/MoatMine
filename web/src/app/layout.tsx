import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import AuthShell from "@/components/AuthShell";
import LocalAlertsRunner from "@/components/LocalAlertsRunner";
import Nav from "@/components/Nav";
import ServerWakeNotice from "@/components/ServerWakeNotice";
import { LanguageProvider } from "@/lib/i18n";
import { ThemeProvider } from "@/lib/theme";
import "modeldispatcher-react-ui/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "MoatMine",
  description: "MoatMine: dig for companies that can't be knocked down. Graded safety scores, your own risk rules, stress tests and an AI analyst.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider>
          <LanguageProvider>
            <AuthShell>
              <div className="shell">
                <Nav />
                <div className="content">
                  <AppHeader />
                  <ServerWakeNotice />
                  <main id="main">{children}</main>
                </div>
                <LocalAlertsRunner />
              </div>
            </AuthShell>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
