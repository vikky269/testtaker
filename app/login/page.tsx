'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'react-hot-toast';
import ClipLoader from 'react-spinners/ClipLoader';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import AuthLayout, {
  AuthError, authButtonClass, authFooterLinkClass, authIconClass, authInputClass,
  authLabelClass, authLinkClass, authToggleClass,
} from '@/app/components/AuthLayout';

export const dynamic = "force-dynamic"

export default function LoginPage() {
  const router  = useRouter();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError('');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setError(error.message);
      toast.error('Login failed');
    } else {
      toast.success('Login successful!');
      router.push('/');
    }
    setLoading(false);
  };

  return (
    <AuthLayout
      headline="Prepare smarter."
      highlight="Score higher."
      description="Timed practice, full mock exams and clear results that show exactly what to work on next."
    >
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Welcome back</h1>
        <p className="mt-1.5 text-sm text-neutral-500">Sign in to continue your assessments.</p>
      </div>

      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label htmlFor="login-email" className={authLabelClass}>
            Email address
          </label>
          <div className="relative">
            <Mail className={authIconClass} />
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={authInputClass}
            />
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="block text-sm font-semibold text-neutral-700">
              Password
            </label>
            <Link href="/forgot-password" className={`text-xs ${authLinkClass}`}>
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Lock className={authIconClass} />
            <input
              id="login-password"
              type={showPw ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className={`${authInputClass} !pr-11`}
            />
            <button
              type="button"
              onClick={() => setShowPw((p) => !p)}
              aria-label={showPw ? 'Hide password' : 'Show password'}
              className={authToggleClass}
            >
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <AuthError message={error} />

        <button type="submit" disabled={loading} className={`mt-2 ${authButtonClass}`}>
          {loading ? (
            <><ClipLoader size={18} color="#fff" /><span>Signing in...</span></>
          ) : (
            <>Sign in <ArrowRight className="h-4 w-4" /></>
          )}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-neutral-500">
        Don&apos;t have an account?{' '}
        <Link href="/signup" className={authLinkClass}>
          Create one free
        </Link>
      </p>

      <div className="mt-8 flex items-center justify-between border-t border-neutral-100 pt-5 text-xs font-medium text-neutral-400">
        <a href="https://smartmathz.com" className={authFooterLinkClass}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Go to SmartMathz
        </a>
        <Link href="/admin/login" className={authFooterLinkClass}>
          <ShieldCheck className="h-3.5 w-3.5" />
          Admin login
        </Link>
      </div>
    </AuthLayout>
  );
}
