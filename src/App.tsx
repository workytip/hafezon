import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { PomodoroProvider } from "./contexts/PomodoroContext";
import { AuthProvider } from "./contexts/AuthContext";
import { AppNav, NavLinks } from "./components/AppNav";
import { InstallPWA } from "./components/InstallPWA";
import { lazy, Suspense } from "react";

// كل صفحة تُحمَّل عند فتحها فقط، لتسريع أول تحميل
const Index = lazy(() => import("./pages/Index"));
const Ramadan = lazy(() => import("./pages/Ramadan"));
const DailyMuslim = lazy(() => import("./pages/DailyMuslim"));
const Pomodoro = lazy(() => import("./pages/Pomodoro"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Contact = lazy(() => import("./pages/Contact"));
const NotFound = lazy(() => import("./pages/NotFound"));

const PageLoading = () => (
  <div className="flex min-h-[50vh] items-center justify-center">
    <div className="animate-pulse text-primary">جاري التحميل...</div>
  </div>
);

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <AuthProvider>
      <PomodoroProvider>
      <BrowserRouter>
        <NavLinks />
        <div className="pb-20 md:pb-0 md:pt-14">
          <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/ramadan" element={<Ramadan />} />
            <Route path="/daily-muslim" element={<DailyMuslim />} />
            <Route path="/pomodoro" element={<Pomodoro />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/contact" element={<Contact />} />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </div>
        <AppNav />
        <InstallPWA />
      </BrowserRouter>
      </PomodoroProvider>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
