"use client";

import { useState } from "react";
import AuthCard from "./AuthCard";

interface SignupViewProps {
  onSubmit?: () => void;
  loading?: boolean;
  error?: string;
}

export default function SignupView({
  onSubmit,
  loading = false,
  error,
}: SignupViewProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  return (
    <AuthCard
      title="Create your IIHub Account"
      subtitle="Join IIHub and get access to our community and opportunities."
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit?.();
        }}
        className="space-y-4"
      >
        {/* Full Name */}
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Full Name
          </label>

          <input
            type="text"
            placeholder="Enter your full name"
            minLength={3}
            maxLength={25}
            onInput={(e) => {
              e.currentTarget.value = e.currentTarget.value.replace(
                /[^a-zA-Z\s]/g,
                ""
              );
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-900"
          />
        </div>

        {/* Email */}
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Email Address
          </label>

          <input
            type="email"
            placeholder="Enter your email"
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-900"
          />
        </div>

        {/* Password */}
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Password
          </label>

          <div className="relative">
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Enter your password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-12 text-sm outline-none focus:border-slate-900"
            />

            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>

          <p className="mt-1.5 text-xs text-slate-500">
            Minimum 8 characters with uppercase, lowercase, digit and special
            character.
          </p>
        </div>

        {/* Confirm Password */}
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Confirm Password
          </label>

          <div className="relative">
            <input
              type={showConfirmPassword ? "text" : "password"}
              placeholder="Confirm your password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 pr-12 text-sm outline-none focus:border-slate-900"
            />

            <button
              type="button"
              onClick={() =>
                setShowConfirmPassword(!showConfirmPassword)
              }
              className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500"
            >
              {showConfirmPassword ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        {/* Mobile Number */}
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">
            Mobile Number
          </label>

          <input
            type="tel"
            maxLength={10}
            placeholder="Enter 10-digit mobile number"
            onInput={(e) => {
              e.currentTarget.value = e.currentTarget.value.replace(
                /[^0-9]/g,
                ""
              );
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-slate-900"
          />
        </div>

        {/* Error */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
            {error}
          </div>
        )}

        {/* Terms */}
        <label className="flex items-start gap-2 text-xs text-slate-600">
          <input type="checkbox" className="mt-0.5" />

          <span>
            I agree to the{" "}
            <a
              href="#"
              className="font-medium text-slate-900 underline"
            >
              Terms & Conditions
            </a>
          </span>
        </label>

        {/* Create Account */}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? "Creating Account..." : "Create Account"}
        </button>

        {/* Login */}
        <p className="text-center text-sm text-slate-600">
          Already have an account?{" "}
          <a
            href="#"
            className="font-semibold text-slate-900 underline"
          >
            Sign in
          </a>
        </p>
      </form>
    </AuthCard>
  );
}