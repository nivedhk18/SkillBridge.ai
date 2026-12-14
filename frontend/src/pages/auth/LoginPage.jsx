import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Footer } from '../../components/common/Footer';
import { ROLE_DEFAULT_ROUTES } from '../../data/navigation';
import { useAuth } from '../../hooks/useAuth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * SkillBridge.ai sign-in page connected to Supabase Auth and FastAPI /api/auth/me.
 */
export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({ email: '', password: '', form: '' });

  const validateForm = () => {
    const nextErrors = { email: '', password: '', form: '' };
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = 'Please enter your email address.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }

    if (!password.trim()) {
      nextErrors.password = 'Please enter your password.';
    }

    if (nextErrors.email || nextErrors.password) {
      nextErrors.form = 'Please correct the highlighted fields before continuing.';
      setErrors(nextErrors);
      return false;
    }

    setErrors({ email: '', password: '', form: '' });
    return true;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    setErrors({ email: '', password: '', form: '' });

    try {
      const authenticatedUser = await login(email, password);
      navigate(ROLE_DEFAULT_ROUTES[authenticatedUser.role] || '/', {
        replace: true,
      });
    } catch (err) {
      setErrors({
        email: '',
        password: '',
        form: err?.message || 'Unable to sign in. Please verify your credentials.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--bg-canvas)] text-[var(--color-text)]">
      <div className="mx-auto flex w-full max-w-[1280px] flex-1 items-center justify-center px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        {/* Main Rounded White Frame */}
        <div className="w-full rounded-[28px] border border-[var(--color-border)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6 lg:p-8">
          {/* Minimal Top Bar inside Frame */}
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] pb-5">
            <BrandLogo />
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--bg-canvas)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-text-secondary)]">
              <span className="h-2 w-2 rounded-full bg-[var(--color-primary)]" aria-hidden="true" />
              <span>AI Workforce &amp; Task Platform</span>
            </div>
          </header>

          {/* Asymmetrical Two-Column Layout */}
          <div className="mt-6 grid grid-cols-1 items-stretch gap-6 lg:mt-8 lg:grid-cols-12">
            {/* Left Soft-Lime Highlight */}
            <section
              aria-label="Platform overview"
              className="flex flex-col justify-between lg:col-span-6"
            >
              <div className="flex flex-1 flex-col justify-between rounded-3xl bg-[var(--color-accent)] p-6 sm:p-8">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-primary)] px-3 py-1 text-xs font-semibold text-white">
                    <Sparkles className="h-3.5 w-3.5 text-[var(--color-accent)]" aria-hidden="true" />
                    <span>Skill-Driven Allocation</span>
                  </span>

                  <h1 className="mt-5 text-3xl leading-[1.15] font-extrabold tracking-tight text-[var(--color-text)] sm:text-4xl">
                    Match{' '}
                    <span className="inline-block rounded-xl bg-white px-2.5 py-0.5 text-[var(--color-primary)]">
                      verified skills
                    </span>{' '}
                    to every project.
                  </h1>

                  <p className="mt-4 max-w-md text-sm leading-relaxed text-[var(--color-primary)]/90">
                    Connect employee competencies, balance team capacity, and route tasks
                    intelligently across your organization from one unified workspace.
                  </p>
                </div>

                <div className="mt-8 flex flex-wrap gap-2.5">
                  <span className="inline-flex items-center rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--color-text)]">
                    AI Task Matching
                  </span>
                  <span className="inline-flex items-center rounded-full bg-[var(--color-primary)] px-3.5 py-1.5 text-xs font-semibold text-white">
                    Workload Balance
                  </span>
                  <span className="inline-flex items-center rounded-full bg-white/75 px-3.5 py-1.5 text-xs font-semibold text-[var(--color-primary)]">
                    Skill Gap Insights
                  </span>
                </div>
              </div>
            </section>

            {/* Right Login Form Panel */}
            <main className="flex flex-col justify-center rounded-3xl border border-[var(--color-border)] bg-[var(--bg-canvas)]/65 p-6 sm:p-9 lg:col-span-6">
              <div className="mx-auto w-full max-w-[400px]">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-[var(--color-text)] sm:text-[26px]">
                    Welcome back
                  </h2>
                  <p className="mt-1.5 text-sm text-[var(--color-text-secondary)]">
                    Sign in to your SkillBridge.ai account
                  </p>
                </div>

                {errors.form && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3.5 py-3 text-xs font-medium text-[var(--status-error-text)]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{errors.form}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-[var(--color-text)]"
                    >
                      Email
                    </label>
                    <div className="relative mt-1.5">
                      <Mail
                        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="login-email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        disabled={isSubmitting}
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (errors.email || errors.form) {
                            setErrors((prev) => ({ ...prev, email: '', form: '' }));
                          }
                        }}
                        placeholder="name@company.com"
                        aria-invalid={Boolean(errors.email)}
                        aria-describedby={errors.email ? 'email-error' : undefined}
                        className={`h-11 w-full rounded-xl border bg-[var(--bg-surface)] pr-3.5 pl-10 text-sm text-[var(--color-text)] placeholder:text-[var(--color-muted)] transition-colors duration-150 focus:outline-2 disabled:opacity-65 ${
                          errors.email
                            ? 'border-[#DC2626] focus:border-[#DC2626] focus:outline-[#DC2626]/20'
                            : 'border-[var(--color-border)] focus:border-[var(--color-primary)] focus:outline-[var(--color-accent)]/60'
                        }`}
                      />
                    </div>
                    {errors.email && (
                      <p
                        id="email-error"
                        className="mt-1.5 text-xs font-medium text-[var(--status-error-text)]"
                      >
                        {errors.email}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[var(--color-text)]"
                    >
                      Password
                    </label>
                    <div className="relative mt-1.5">
                      <Lock
                        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--color-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        id="login-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        disabled={isSubmitting}
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          if (errors.password || errors.form) {
                            setErrors((prev) => ({ ...prev, password: '', form: '' }));
                          }
                        }}
                        placeholder="Enter your password"
                        aria-invalid={Boolean(errors.password)}
                        aria-describedby={errors.password ? 'password-error' : undefined}
                        className={`h-11 w-full rounded-xl border bg-[var(--bg-surface)] pr-10 pl-10 text-sm text-[var(--color-text)] placeholder:text-[var(--color-muted)] transition-colors duration-150 focus:outline-2 disabled:opacity-65 ${
                          errors.password
                            ? 'border-[#DC2626] focus:border-[#DC2626] focus:outline-[#DC2626]/20'
                            : 'border-[var(--color-border)] focus:border-[var(--color-primary)] focus:outline-[var(--color-accent)]/60'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[var(--color-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {errors.password && (
                      <p
                        id="password-error"
                        className="mt-1.5 text-xs font-medium text-[var(--status-error-text)]"
                      >
                        {errors.password}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--color-primary-hover)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        <span>Signing in...</span>
                      </>
                    ) : (
                      <>
                        <span>Login</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>
              </div>
            </main>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
}
