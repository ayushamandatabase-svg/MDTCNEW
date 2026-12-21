import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, FileText, Image, MessageCircle, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { LOGIN_HERO_IMAGE } from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';

export function LoginView() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in could not be completed.';
      if (msg.includes('popup-closed-by-user')) {
        setError('Sign-in popup was closed before completing.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#0F1B2D]">
      {/* Left Architectural Hero */}
      <div className="relative lg:col-span-7 hidden lg:flex flex-col justify-between p-12 overflow-hidden">
        <img
          src={LOGIN_HERO_IMAGE}
          alt="Luxury bathware showroom"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#09121F]/92 via-[#0F1B2D]/58 to-[#09121F]/65" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="text-white">
            <span className="font-serif text-2xl font-semibold tracking-tight">Jaquar</span>
            <span className="mx-3 text-[#B89352]">·</span>
            <span className="text-xs tracking-widest uppercase text-slate-200">Authorised Dealer Desk</span>
          </div>
        </div>

        <div className="relative z-10 max-w-xl">
          <div className="w-12 h-[2px] bg-[#B89352] mb-5" />
          <h1 className="font-serif text-4xl xl:text-5xl font-semibold text-white leading-[1.12] [text-wrap:balance]">
            Precision bathware estimates, ready on your phone.
          </h1>
          <p className="mt-4 text-sm text-slate-200 leading-relaxed max-w-md">
            Import your Jaquar Excel catalogue, match product images by item code, build series-wise quotations with per-line discounts, and share print-ready A4 PDFs over WhatsApp.
          </p>

          <div className="mt-10 grid grid-cols-3 gap-6 pt-6 border-t border-white/15">
            <div>
              <div className="flex items-center gap-2 text-[#CCA96B] text-xs font-medium">
                <FileText className="w-4 h-4" />
                <span>A4 PDF Cover</span>
              </div>
              <p className="mt-1 text-xs text-slate-300">Repeated headers & totals</p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-[#CCA96B] text-xs font-medium">
                <Image className="w-4 h-4" />
                <span>ZIP Image Sync</span>
              </div>
              <p className="mt-1 text-xs text-slate-300">Auto-matched by code</p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-[#CCA96B] text-xs font-medium">
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp Share</span>
              </div>
              <p className="mt-1 text-xs text-slate-300">Direct PDF or share link</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-in Panel */}
      <div className="lg:col-span-5 flex flex-col justify-between bg-[#F6F6F3] px-6 py-10 sm:px-12 lg:px-14">
        <div className="flex items-center justify-between lg:justify-end">
          <span className="font-serif text-lg font-semibold text-[#0F1B2D] lg:hidden">
            Mathura Dass
          </span>
          <span className="text-xs text-slate-500">Khurja · Bulandshahr</span>
        </div>

        <div className="my-auto max-w-md w-full mx-auto py-8">
          <div className="lg:hidden mb-6 rounded-xl overflow-hidden aspect-[16/9] relative border border-slate-200">
            <img
              src={LOGIN_HERO_IMAGE}
              alt="Bathware showroom"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09121F]/80 via-[#09121F]/25 to-transparent" />
            <div className="absolute bottom-3 left-4 right-4 text-white">
              <p className="font-serif text-lg font-semibold">Jaquar Quotation Desk</p>
            </div>
          </div>

          <div className="w-10 h-[2px] bg-[#B89352] mb-4" />
          <h2 className="font-serif text-3xl font-semibold text-[#0F1B2D] [text-wrap:balance]">
            Mathura Dass Trading Company
          </h2>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Crossing, Kabari Bazar, Khurja 203131, Bulandshahr, Uttar Pradesh · Mobile: 9897648915
          </p>

          <div className="mt-8 bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-semibold text-[#0F1B2D]">Owner Sign In</h3>
            <p className="mt-1 text-xs text-slate-500">
              Sign in with your Google account to access your product catalogue, saved customers, and quotation history.
            </p>

            {error && (
              <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="mt-5 w-full min-h-[48px] flex items-center justify-center gap-3 px-5 py-3 rounded-lg bg-[#0F1B2D] text-white text-sm font-medium hover:bg-[#182942] active:scale-[0.99] transition-all disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
              </svg>
              <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
              {!loading && <ArrowRight className="w-4 h-4 ml-auto opacity-80" />}
            </button>

            <div className="mt-4 flex items-center gap-2 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-[#9C7838] shrink-0" />
              <span>Your quotations and customer records remain private. Shared links are read-only.</span>
            </div>

            <PWAInstallButton variant="subtle" />
          </div>
        </div>

        <div className="text-[11px] text-slate-500 flex items-center justify-between pt-4 border-t border-slate-200">
          <span>Quotation Manager</span>
          <span>INR (₹) · GST Ready</span>
        </div>
      </div>
    </div>
  );
}
