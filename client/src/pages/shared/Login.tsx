import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { motion } from "framer-motion";
import Logo from "@/components/Logo";
import LoginForm from "@/components/LoginForm";
import ThemeToggle from "@/components/ThemeToggle";
import { SESSION_ENDED_KEY } from "@/services/APIclient";
import { usePageTitle } from "@/hooks/usePageTitle";

const Login = () => {
  usePageTitle("Sign in");
  const [sessionEnded] = useState(() => sessionStorage.getItem(SESSION_ENDED_KEY) === "1");
  useEffect(() => sessionStorage.removeItem(SESSION_ENDED_KEY), []);

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 relative">
      {/* Background glow */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/5 rounded-full blur-3xl" />
      </div>

      <div className="absolute top-4 right-4 z-20"><ThemeToggle /></div>

      <motion.main
        className="w-full max-w-md relative z-10"
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <div className="flex justify-center mb-8">
          <Link to="/"><Logo /></Link>
        </div>

        <div className="bg-card border border-border rounded-lg p-8 shadow-sm">
          <div className="mb-6">
            <h1 className="text-2xl font-bold mb-1">Sign in</h1>
            <p className="text-sm text-muted-foreground">Enter your credentials to access your account</p>
          </div>
          <LoginForm notice={sessionEnded ? "Your session has ended. Please sign in again. Your saved code is still here." : undefined} />
        </div>

        <div className="mt-4 text-center">
          <Link
            to="/"
            className="text-sm text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1"
          >
            <ArrowLeft size={13} />
            Back to home
          </Link>
        </div>
      </motion.main>
    </div>
  );
};

export default Login;
