'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase, withTimeout } from '@/lib/supabaseClient';
import { toast } from 'react-hot-toast';
import ClipLoader from 'react-spinners/ClipLoader';
import {
  ArrowLeft, ArrowRight, Check, ChevronDown, Eye, EyeOff, Lock, Mail, User, Users, X,
} from 'lucide-react';
import Link from 'next/link';
import AuthLayout, {
  AuthError, authButtonClass, authFooterLinkClass, authIconClass, authInputClass,
  authLabelClass, authLinkClass, authToggleClass,
} from '@/app/components/AuthLayout';

// const GRADE_OPTIONS = [
//   'Pre-K', 'Kindergarten', '1st Grade', '2nd Grade', '3rd Grade', '4th Grade',
//   '5th Grade', '6th Grade', '7th Grade', '8th Grade', '9th Grade', '10th Grade',
//   '11th Grade', '12th Grade',
// ];

const GENDER_OPTIONS = ['Male', 'Female'];

const STEPS = ['Your info', 'Set password'];

export default function SignUpPage() {
  const router = useRouter();
  const [formData, setFormData] = useState({
    fullName: '', email: '', grade: '', gender: '', password: '', confirmPassword: '',
  });
  const [showPw, setShowPw]   = useState(false);
  const [showCPw, setShowCPw] = useState(false);
  const [error, setError]     = useState('');
  const [loading, setLoading] = useState(false);
  const [step, setStep]       = useState<1 | 2>(1);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleNext = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName || !formData.email || !formData.gender) {
      setError('Please fill in all fields to continue.');
      return;
    }
    setError('');
    setStep(2);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);

    if (!formData.password || !formData.confirmPassword) {
      setError('Please fill in all fields.');
      setLoading(false); return;
    }
    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match.');
      setLoading(false); return;
    }
    if (formData.password.length < 6) {
      setError('Password must be at least 6 characters.');
      setLoading(false); return;
    }

    const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
      email: formData.email,
      password: formData.password,
      options: {
        data: {
          full_name: formData.fullName,
          grade: formData.grade,
          gender: formData.gender || '',
        },
      },
    });

    if (signUpError) {
      setError(signUpError.message.includes('already registered')
        ? 'This email is already in use. Please log in instead.'
        : signUpError.message);
      setLoading(false);
      router.push('/login');
      return;
    }

   // const { data: { session }, error: sessionError } = await supabase.auth.getSession();
   const result = await withTimeout(supabase.auth.getSession());
      const session = result?.data?.session ?? null;
    if (!session) {
      setError('Session not found after signup. Please try logging in.');
      setLoading(false); return;
    }

    const { error: profileError } = await supabase.from('student_profile').insert([{
      id: session.user.id,
      full_name: formData.fullName,
      email: formData.email,
      grade: formData.grade,
      gender: formData.gender || '',
    }]);

    if (profileError) {
      setError(`Profile error: ${profileError.message}`);
      setLoading(false); return;
    }

    await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/notify-new-student`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({
        fullName: formData.fullName,
        email: formData.email,
        grade: formData.grade,
        gender: formData.gender,
      }),
    });

    toast.success('Account created! Please log in.', { duration: 4000 });
    toast.success('A confirmation email has been sent.', { duration: 8000 });
    router.push('/login');
    setLoading(false);
  };

  const strength = formData.password.length >= 12 ? 4
    : formData.password.length >= 8 ? 3
    : formData.password.length >= 6 ? 2 : 1;
  const strengthColor = strength >= 4 ? 'bg-green-500'
    : strength >= 3 ? 'bg-[#7FB509]'
    : strength >= 2 ? 'bg-amber-400' : 'bg-rose-400';
  const passwordsMatch = formData.password === formData.confirmPassword;

  return (
    <AuthLayout
      headline="Join SmartMathz."
      highlight="Start for free."
      description="Create your free account and start preparing for your assessments right away."
    >
      <div className="mb-6 [@media(max-height:700px)]:mb-4">
        <h1 className="text-3xl font-bold tracking-tight text-neutral-900">Create account</h1>
        <p className="mt-1.5 text-sm text-neutral-500">Fill in your details to get started.</p>
      </div>

      <ol className="mb-6 grid [@media(max-height:700px)]:mb-4 grid-cols-2 gap-3">
        {STEPS.map((label, i) => {
          const s = i + 1;
          const active = step >= s;
          return (
            <li key={label} aria-current={step === s ? 'step' : undefined}>
              <div className={`h-1 rounded-full transition-colors duration-300 ${active ? 'bg-[#7FB509]' : 'bg-neutral-100'}`} />
              <p className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${active ? 'text-[#5a8508]' : 'text-neutral-400'}`}>
                {step > s ? <Check className="h-3.5 w-3.5" /> : <span>{s}.</span>}
                {label}
              </p>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <form key="info" onSubmit={handleNext} noValidate className="space-y-4">
          <div>
            <label htmlFor="signup-name" className={authLabelClass}>Full name</label>
            <div className="relative">
              <User className={authIconClass} />
              <input
                id="signup-name"
                type="text"
                name="fullName"
                autoComplete="name"
                value={formData.fullName}
                onChange={handleChange}
                placeholder="e.g. Jane Smith"
                className={authInputClass}
              />
            </div>
          </div>

          <div>
            <label htmlFor="signup-email" className={authLabelClass}>Email address</label>
            <div className="relative">
              <Mail className={authIconClass} />
              <input
                id="signup-email"
                type="email"
                name="email"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                className={authInputClass}
              />
            </div>
          </div>

          {/* <div>
            <label className={authLabelClass}>Grade level</label>
            <select name="grade" value={formData.grade} onChange={handleChange} className={authInputClass}>
              <option value="">Select grade</option>
              {GRADE_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div> */}

          <div>
            <label htmlFor="signup-gender" className={authLabelClass}>Gender</label>
            <div className="relative">
              <Users className={authIconClass} />
              <select
                id="signup-gender"
                name="gender"
                value={formData.gender}
                onChange={handleChange}
                className={`${authInputClass} cursor-pointer appearance-none !pr-11 ${formData.gender ? '' : '!text-neutral-400'}`}
              >
                <option value="">Select gender</option>
                {GENDER_OPTIONS.map((g) => <option key={g} value={g} className="text-neutral-900">{g}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            </div>
          </div>

          <AuthError message={error} />

          <button type="submit" className={`mt-2 ${authButtonClass}`}>
            Continue <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      )}

      {step === 2 && (
        <form key="password" onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="signup-password" className={authLabelClass}>Password</label>
            <div className="relative">
              <Lock className={authIconClass} />
              <input
                id="signup-password"
                type={showPw ? 'text' : 'password'}
                name="password"
                autoComplete="new-password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Min. 6 characters"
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
            {formData.password && (
              <div className="mt-2 flex gap-1.5" aria-hidden>
                {[1, 2, 3, 4].map((lvl) => (
                  <div
                    key={lvl}
                    className={`h-1 flex-1 rounded-full transition-all duration-300 ${lvl <= strength ? strengthColor : 'bg-neutral-100'}`}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="signup-confirm" className={authLabelClass}>Confirm password</label>
            <div className="relative">
              <Lock className={authIconClass} />
              <input
                id="signup-confirm"
                type={showCPw ? 'text' : 'password'}
                name="confirmPassword"
                autoComplete="new-password"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="Repeat your password"
                className={`${authInputClass} !pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowCPw((p) => !p)}
                aria-label={showCPw ? 'Hide confirm password' : 'Show confirm password'}
                className={authToggleClass}
              >
                {showCPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {formData.confirmPassword && (
              <p className={`mt-2 flex items-center gap-1 text-xs font-semibold ${passwordsMatch ? 'text-[#5a8508]' : 'text-rose-600'}`}>
                {passwordsMatch ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
              </p>
            )}
          </div>

          <AuthError message={error} />

          <div className="mt-2 flex gap-3">
            <button
              type="button"
              onClick={() => { setStep(1); setError(''); }}
              disabled={loading}
              className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-5 py-3 text-sm font-semibold text-neutral-600 transition-colors hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
            <button type="submit" disabled={loading} className={`flex-1 ${authButtonClass}`}>
              {loading ? (
                <><ClipLoader size={18} color="#fff" /><span>Creating...</span></>
              ) : (
                <>Create account <ArrowRight className="h-4 w-4" /></>
              )}
            </button>
          </div>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-neutral-500">
        Already have an account?{' '}
        <Link href="/login" className={authLinkClass}>Sign in</Link>
      </p>

      <div className="mt-8 flex justify-center [@media(max-height:700px)]:mt-5 border-t border-neutral-100 pt-5 text-xs font-medium text-neutral-400">
        <a href="https://smartmathz.com" className={authFooterLinkClass}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Go to SmartMathz
        </a>
      </div>
    </AuthLayout>
  );
}
