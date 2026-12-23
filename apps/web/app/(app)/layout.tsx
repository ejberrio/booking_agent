import { FloatingChat } from "@/components/chat/floating-chat";
import { ConnectionBanner } from "@/components/connection/connection-banner";
import { Sidebar } from "@/components/layout/sidebar";
import { TermsGate } from "@/components/legal/terms-gate";
import { NativeBridge } from "@/components/native/native-bridge";
import { ChatProvider } from "@/lib/chat-store";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ChatProvider>
      <div className="min-h-screen">
        <Sidebar />
        <main className="px-4 pb-24 pt-5 md:ml-60 md:px-8 md:pb-10 md:pt-8">
          <ConnectionBanner />
          {children}
        </main>
      </div>
      {/* Asistente desde cualquier pantalla, con la misma conversación que la sección Chat (feature 024). */}
      <FloatingChat />
      {/* Solo dentro de la app móvil: botón atrás y avisos (feature 025). */}
      <NativeBridge />
      {/* Términos y Privacidad vigentes sin aceptar → pantalla de aceptación (feature 028). */}
      <TermsGate />
    </ChatProvider>
  );
}
