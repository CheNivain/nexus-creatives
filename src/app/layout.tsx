import "@fontsource-variable/dm-sans/index.css";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "./global.css";
import { Toast } from "@/components/utils";
export const metadata = {
  title: "Nexus Creatives · Create. Collaborate. Approve.",
  description:
    "Manage creative requests, artwork feedback and production approvals in one workspace.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark')}catch{}",
          }}
        />
        {children}
        <Toast />
      </body>
    </html>
  );
}
