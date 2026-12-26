import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { LogIn } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { apiErrorMessage } from "@/lib/apiError";
import { dashboardPathForRole } from "@/lib/authToken";
import { cn } from "@/lib/utils";
import { loginUser } from "@/services/AuthService";

const problemWith = (email: string, password: string): string | null => {
  if (!email) return "Email is required";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Please enter a valid email address";
  if (!password) return "Password is required";
  return null;
};

/** The sign-in form of the front page and of /login. `notice` is shown until there is an error to show. */
const LoginForm = ({ notice }: { notice?: string }) => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);

  const fail = (message: string) => {
    setError(message);
    setShake(true);
    setTimeout(() => setShake(false), 600);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = problemWith(email, password);
    if (problem) return fail(problem);

    setIsLoading(true);
    try {
      const user = await loginUser({ email, password });
      toast.success("Welcome back!");
      navigate(dashboardPathForRole(user.role));
    } catch (err) {
      fail(apiErrorMessage(err, "Could not reach the server. Please try again."));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {error ? (
        <Alert variant="destructive" className={cn("mb-5", shake && "animate-shake")}>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : notice ? (
        <Alert className="mb-5"><AlertDescription>{notice}</AlertDescription></Alert>
      ) : null}

      <form onSubmit={handleLogin} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            disabled={isLoading}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Password</Label>
          <PasswordInput
            id="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            disabled={isLoading}
          />
        </div>
        <Button type="submit" className="w-full gap-2" disabled={isLoading}>
          {isLoading
            ? <div className="h-4 w-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            : <LogIn size={16} />}
          {isLoading ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      <p className="mt-5 text-center text-sm text-muted-foreground">
        Forgot your password? Ask your instructor for a new one.
      </p>
    </>
  );
};

export default LoginForm;
