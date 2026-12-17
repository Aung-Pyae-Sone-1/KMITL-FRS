"use client";

import { useEffect, useRef, useState } from "react";
import { useNotify } from "./notifications";
import Link from "next/link";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";
import type { UserRole } from "@/lib/types";
import { 
  GraduationCap, Mail, Lock, User, Chrome, 
  ShieldCheck, CheckCircle2, XCircle, Eye, EyeOff, ArrowLeft 
} from "lucide-react";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void;
  renderButton: (
    parent: HTMLElement,
    options: { theme: "outline" | "filled_black"; size: "large"; width: number; text: "signin_with" | "signup_with" },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: GoogleAccountsId;
      };
    };
  }
}

interface LoginProps {
  onLogin: (user: { _id?: string; name: string; email: string; image?: string; role: UserRole }) => void;
}

export function Login({ onLogin }: LoginProps) {
  const notify = useNotify();
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false); // Added for toggle
  const [showPassword, setShowPassword] = useState(false); // Controls both boxes
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [googleReady, setGoogleReady] = useState(false);
  const googleBox = useRef<HTMLDivElement>(null);
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  // Load Google's script once. It stays on the page, so coming back to this screen reuses it.
  useEffect(() => {
    if (!googleClientId) return;
    let script = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    if (!script) {
      script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      document.head.appendChild(script);
    }
    const ready = () => setGoogleReady(true);
    const timer = window.google?.accounts?.id ? setTimeout(ready) : undefined;
    script.addEventListener("load", ready);
    return () => {
      clearTimeout(timer);
      script.removeEventListener("load", ready);
    };
  }, [googleClientId]);

  // Google draws its own button into the box. The box is recreated when the form changes.
  useEffect(() => {
    const google = window.google?.accounts?.id;
    const box = googleBox.current;
    if (!googleReady || !googleClientId || !google || !box) return;

    google.initialize({
      client_id: googleClientId,
      callback: async (response: GoogleCredentialResponse) => {
        try {
          if (!response.credential) {
            notify("Google login failed. No credential received.", "error");
            return;
          }
          const apiRes = await fetch("/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential: response.credential }),
          });
          const data = await apiRes.json();
          if (!apiRes.ok) {
            notify(data.message || "Google login failed", "error");
            return;
          }
          onLogin(data.user);
        } catch (error) {
          console.error(error);
          notify("Google login failed", "error");
        }
      },
    });

    box.replaceChildren();
    google.renderButton(box, {
      theme: "filled_black",
      size: "large",
      width: Math.min(box.offsetWidth || 320, 400), // Google's maximum is 400
      text: isSignUp ? "signup_with" : "signin_with",
    });
  }, [googleReady, googleClientId, isSignUp, isForgotPassword, notify, onLogin]);

  const getStrength = (pw: string) => {
    if (!pw) return { label: "", color: "bg-gray-200", width: "0%" };
    if (pw.length < MIN_PASSWORD_LENGTH) return { label: "Weak", color: "bg-red-500", width: "30%" };
    if (pw.length < 10) return { label: "Medium", color: "bg-yellow-500", width: "60%" };
    return { label: "Strong", color: "bg-green-500", width: "100%" };
  };

  const strength = getStrength(formData.password);
  const passwordsMatch = formData.confirmPassword !== "" && formData.password === formData.confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSignUp && formData.password.length < MIN_PASSWORD_LENGTH) {
      notify(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`, "error");
      return;
    }
    if (isSignUp && formData.password !== formData.confirmPassword) {
      notify("Passwords do not match!", "error");
      return;
    }

    try {
      const endpoint = isSignUp ? "/api/register" : "/api/login";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await response.json();
      if (!response.ok) {
        notify(data.message || "Something went wrong", "error");
        return;
      }
      if (data.notice) notify(data.notice, "info");
      onLogin(data.user);
    } catch (error) {
      console.error(error);
      notify("Connection failed!", "error");
    }
  };

  // Added handler for your forgot-password API
  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const response = await fetch("/api/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: formData.email }),
      });
      const data = await response.json();
      notify(data.message, response.ok ? "success" : "error");
      if (response.ok) setIsForgotPassword(false);
    } catch {
      notify("Error sending request", "error");
    }
  };

  // NEW VIEW: Forgot Password Form
  if (isForgotPassword) {
    return (
      <div className="aurora-bg min-h-screen w-full flex items-center justify-center p-4">
        <div className="glass-panel w-full max-w-md rounded-2xl p-8">
          <button 
            onClick={() => setIsForgotPassword(false)}
            className="flex items-center gap-2 text-sm font-bold text-gray-400 hover:text-blue-600 mb-6 transition-colors"
          >
            <ArrowLeft size={16} /> Back to Sign In
          </button>
          
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Reset Password</h2>
          <p className="text-gray-500 text-sm mb-6">Enter your email. There is no email service, so the reset link is printed in the server terminal (the window running <code>npm run dev</code>). The link works for 15 minutes.</p>
          
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input 
                  type="email" 
                  required 
                  value={formData.email} 
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })} 
                  className="w-full pl-10 pr-4 py-2.5 border rounded-lg outline-none focus:border-blue-500 text-sm" 
                  placeholder="Email" 
                />
              </div>
            </div>
            <button type="submit" className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 transition-colors shadow-md">
              Send Reset Request
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="aurora-bg relative min-h-screen w-full flex items-center justify-center p-4">
      <Link
        href="/guide"
        className="absolute top-5 right-6 font-mono text-base font-semibold tracking-wide text-green-500 hover:text-green-400 hover:underline underline-offset-4"
      >
        Demo guide
      </Link>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-white rounded-full mb-4 shadow-lg">
            <GraduationCap className="w-12 h-12 text-blue-600" />
          </div>
          <h1 className="text-white text-3xl font-bold mb-2">KMITL <span className="text-orange-500">FRS</span></h1>
          <p className="text-blue-50/90 font-medium text-lg">Facility Reservation System</p>
        </div>

        <div className="glass-panel rounded-2xl p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-2 text-center">
            {isSignUp ? "Create Account" : "Welcome Back"}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Full Name</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input type="text" required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} className="w-full pl-10 pr-4 py-2.5 border rounded-lg outline-none focus:border-blue-500 text-sm" placeholder="Full name" />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-1">Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-700" />
                <input type="email" required value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} className="w-full pl-10 pr-4 py-2.5 border rounded-lg outline-none focus:border-blue-500 text-sm text-gray-700" placeholder="Email" />
              </div>
            </div>

            {/* Password Box */}
            <div>
              <div className="flex justify-between">
                <label className="block text-sm font-semibold text-gray-700 mb-1">Password</label>
                {!isSignUp && (
                  <button 
                    type="button" 
                    onClick={() => setIsForgotPassword(true)} 
                    className="text-xs text-blue-600 font-bold hover:underline"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-700" />
                <input 
                  type={showPassword ? "text" : "password"} 
                  required 
                  value={formData.password} 
                  onChange={(e) => setFormData({ ...formData, password: e.target.value })} 
                  className="w-full pl-10 pr-10 py-2.5 border rounded-lg outline-none focus:border-blue-500 text-sm text-gray-700" 
                  placeholder="Password" 
                />
                <button 
                  type="button" 
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {isSignUp && (
                <div className="mt-2">
                  <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                    <div className={`h-full transition-all duration-500 ${strength.color}`} style={{ width: strength.width }}></div>
                  </div>
                  <p className="text-[10px] mt-1 text-gray-400 uppercase font-bold">Strength: {strength.label}</p>
                  <p className="text-[10px] mt-1 text-gray-400">At least {MIN_PASSWORD_LENGTH} characters.</p>
                </div>
              )}
            </div>

            {/* Confirm Password Box (Identical Design) */}
            {isSignUp && (
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Confirm Password</label>
                <div className="relative">
                  <ShieldCheck className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                  <input 
                    type={showPassword ? "text" : "password"} 
                    required 
                    value={formData.confirmPassword} 
                    onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })} 
                    className={`w-full pl-10 pr-12 py-2.5 border rounded-lg outline-none transition-all text-sm ${formData.confirmPassword && !passwordsMatch ? 'border-red-500' : 'border-gray-200 focus:border-blue-500'}`} 
                    placeholder="Repeat password" 
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
                    {/* Identical Eye Toggle for Confirm Box */}
                    <button 
                      type="button" 
                      onClick={() => setShowPassword(!showPassword)}
                      className="text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                    {formData.confirmPassword && (
                      passwordsMatch ? <CheckCircle2 size={16} className="text-green-500" /> : <XCircle size={16} className="text-red-500" />
                    )}
                  </div>
                </div>
                
                {/* Strength Meter in Confirm Field */}
                <div className="mt-2">
                  <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                    <div className={`h-full transition-all duration-500 ${strength.color}`} style={{ width: strength.width }}></div>
                  </div>
                  <div className="flex justify-between items-center mt-1">
                    <p className="text-[10px] text-gray-400 uppercase font-bold">Strength: {strength.label}</p>
                    {formData.confirmPassword && !passwordsMatch && (
                       <p className="text-[10px] text-red-500 font-bold uppercase tracking-tighter">Mismatch</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <button type="submit" className="w-full py-3 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 transition-colors mt-2 shadow-md">
              {isSignUp ? "Sign Up" : "Sign In"}
            </button>

            <div className="relative flex items-center py-2">
                <div className="grow border-t border-gray-200"></div>
                <span className="shrink mx-4 text-gray-700 text-xs uppercase font-medium">Or</span>
                <div className="grow border-t border-gray-200"></div>
            </div>

            {googleClientId ? (
              <div ref={googleBox} className="flex min-h-11 w-full justify-center [color-scheme:light]" />
            ) : (
              <button type="button" onClick={() => notify("Google Client ID is not configured.", "error")} className="w-full py-3 border border-gray-300 text-gray-700 rounded-lg font-bold flex items-center justify-center gap-2 hover:bg-gray-50 transition-colors">
                <Chrome className="w-5 h-5 text-red-500" />
                {isSignUp ? "Sign up with Google" : "Sign in with Google"}
              </button>
            )}
            
            {/* Added Note for Google Users */}
            {isSignUp && (
              <p className="mt-4 text-[11px] text-gray-400 text-center leading-relaxed">
                Using Google? You can later set a manual password via 
                <button 
                  type="button" 
                  onClick={() => setIsForgotPassword(true)} 
                  className="text-blue-500 hover:underline ml-1 font-semibold"
                >
                  Forgot Password
                </button> to log in without Google.
              </p>
            )}
          </form>

          <div className="mt-6 text-center">
            <button className="text-blue-600 font-bold hover:underline" onClick={() => {
              setIsSignUp(!isSignUp);
              setFormData({ name: "", email: "", password: "", confirmPassword: "" });
            }}>
              {isSignUp ? "Already have an account? Sign In" : "Don't have an account? Sign Up"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
