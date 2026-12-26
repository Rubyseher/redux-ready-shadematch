import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loginWithEmail, signUpWithEmail, signInWithGoogle } from "@/lib/firebase";
import { ArrowLeft, Shirt, Mail, Lock, Chrome } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

export default function Auth() {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const googleAttempt = useRef(0);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, loading: authLoading, firebaseReady } = useAuth();

  useEffect(() => {
    if (!authLoading && user) {
      navigate("/");
    }
  }, [authLoading, user, navigate]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (isLogin) {
        await loginWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password);
      }
      toast({ title: isLogin ? "Welcome back!" : "Account created!" });
      navigate("/");
    } catch (err: any) {
      toast({
        title: "Error",
        description: err.message || "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  // Google sign-in runs in a popup that may never report back if it is closed
  // or left open, so it has its own state and never locks the rest of the form.
  const handleGoogle = async () => {
    const attempt = ++googleAttempt.current;
    setGooglePending(true);
    try {
      await signInWithGoogle();
      toast({ title: "Signed in with Google!" });
      navigate("/");
    } catch (err: any) {
      // Closing the popup, or starting a second one, is not an error to show.
      const dismissed = ["auth/popup-closed-by-user", "auth/cancelled-popup-request"].includes(err?.code);
      if (!dismissed) {
        toast({
          title: "Error",
          description:
            err?.code === "auth/popup-blocked"
              ? "Your browser blocked the Google window. Allow pop-ups and try again."
              : err.message || "Google sign-in failed",
          variant: "destructive",
        });
      }
    } finally {
      if (attempt === googleAttempt.current) setGooglePending(false);
    }
  };

  if (!firebaseReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="rounded-3xl border border-border/50 bg-card/80 px-8 py-10 text-center text-sm text-muted-foreground shadow-lg">
          Initializing authentication...
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4">
      <Link
        to="/"
        className="flex w-full max-w-md items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </Link>
      <Card className="w-full max-w-md border-border/50 bg-card/80 backdrop-blur-lg">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
            <Shirt className="h-6 w-6 text-primary" />
          </div>
          <CardTitle className="text-2xl font-bold text-foreground">
            {isLogin ? "Welcome Back" : "Create Account"}
          </CardTitle>
          <CardDescription>
            {isLogin
              ? "Sign in to save your outfit matches"
              : "Sign up to save and revisit your color combos"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            variant="outline"
            className="w-full gap-2"
            onClick={handleGoogle}
          >
            <Chrome className="h-4 w-4" />
            {googlePending ? "Waiting for Google… tap to retry" : "Continue with Google"}
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">or</span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="relative">
              <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="pl-9"
                required
              />
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-9"
                required
                minLength={6}
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Please wait..." : isLogin ? "Sign In" : "Sign Up"}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground">
            {isLogin ? "Don't have an account?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => setIsLogin(!isLogin)}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {isLogin ? "Sign up" : "Sign in"}
            </button>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
