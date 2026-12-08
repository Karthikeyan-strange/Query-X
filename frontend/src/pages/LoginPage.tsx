import { useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, KeyRound, Mail, Phone, Radar, ShieldCheck, Sparkles, UserPlus, UserRound } from 'lucide-react'
import Brand from '../components/auth/Brand'
import FormField from '../components/auth/FormField'
import PasswordField from '../components/auth/PasswordField'
import { ThemeToggle } from '../hooks/useTheme'
import { api, setAuthToken, setStoredUser } from '../api/client'

type Screen = 'login' | 'recovery' | 'recovery-confirmation'
type LoginRole = 'team' | 'customer'
type Touched = { email: boolean; password: boolean }

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function LoginPage() {
  const [screen, setScreen] = useState<Screen>('login')
  const [role, setRole] = useState<LoginRole>('team')
  const [isNewCustomer, setIsNewCustomer] = useState(false)
  const [otpSent, setOtpSent] = useState(false)
  const [otp, setOtp] = useState('')
  const [otpInfo, setOtpInfo] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [touched, setTouched] = useState<Touched>({ email: false, password: false })
  const [apiError, setApiError] = useState('')

  const normalizedEmail = email.trim()
  const emailError = (submitted || touched.email)
    ? !normalizedEmail ? 'Enter your email address.'
      : !emailPattern.test(normalizedEmail) ? 'Enter an email address in the correct format.'
        : ''
    : ''
  const passwordError = role === 'team' && (submitted || touched.password) && !password ? 'Enter your password.' : ''
  const phoneDigits = customerPhone.replace(/\D/g, '')
  const phoneError = role === 'customer' && isNewCustomer && phoneDigits.length > 0 && phoneDigits.length !== 10
    ? 'Enter a valid 10-digit mobile number.'
    : ''

  function resetFormState() {
    setSubmitted(false)
    setTouched({ email: false, password: false })
    setApiError('')
    setOtpSent(false)
    setOtp('')
    setOtpInfo('')
  }

  function openRecovery() {
    resetFormState()
    setScreen('recovery')
  }

  function backToLogin() {
    resetFormState()
    setScreen('login')
  }

  async function handleSendOtp() {
    setSubmitted(true)
    setApiError('')
    if (!normalizedEmail || !emailPattern.test(normalizedEmail)) return
    if (isNewCustomer && !customerName.trim()) {
      setApiError('Please enter your full name to create an account.')
      return
    }
    if (isNewCustomer && phoneDigits.length > 0 && phoneDigits.length !== 10) {
      setApiError('Mobile number must be exactly 10 digits.')
      return
    }

    setLoading(true)
    try {
      const res = await api.auth.sendCustomerOtp({
        email: normalizedEmail,
        name: customerName.trim() || undefined,
        phone: customerPhone.trim() || undefined,
        isNewAccount: isNewCustomer,
      })
      setOtpSent(true)
      setOtpInfo(res?.message || `OTP sent to ${normalizedEmail}. Please check your inbox.`)
    } catch (err: any) {
      setApiError(err?.message || 'Could not send OTP. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    setApiError('')

    if (role === 'team') {
      if (!normalizedEmail || !emailPattern.test(normalizedEmail) || !password) return
      setLoading(true)
      api.auth.teamLogin({ email: normalizedEmail, password })
        .then((data) => {
          setAuthToken(data.token, 'TEAM')
          setStoredUser(data)
          window.location.assign('/agent')
        })
        .catch((err) => {
          setLoading(false)
          setApiError(err.message || 'Login failed. Please check your credentials.')
        })
      return
    }

    if (!otpSent) {
      void handleSendOtp()
      return
    }

    if (!otp.trim()) {
      setApiError('Enter the 6-digit OTP sent to your email.')
      return
    }

    setLoading(true)
    api.auth.verifyCustomerOtp({
      email: normalizedEmail,
      otp: otp.trim(),
      name: customerName.trim() || undefined,
      phone: customerPhone.trim() || undefined,
    })
      .then((data) => {
        setAuthToken(data.token, 'CUSTOMER')
        setStoredUser(data)
        window.location.assign('/customer')
      })
      .catch((err) => {
        setLoading(false)
        setApiError(err.message || 'Invalid OTP. Please check your email and try again.')
      })
  }

  function handleRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitted(true)
    if (!normalizedEmail || !emailPattern.test(normalizedEmail)) return
    setScreen('recovery-confirmation')
  }

  return (
    <main className="login-shell is-revealed">
      <section className="story-panel" aria-labelledby="platform-heading">
        <div className="story-orbit orbit-one" />
        <div className="story-orbit orbit-two" />
        <div className="story-content">
          <Brand />

          <div className="story-copy">
            <p className="eyebrow story-eyebrow"><span className="eyebrow-line" /> DELIVERY EXCEPTIONS, UNDERSTOOD</p>
            <h1 id="platform-heading">Make every<br />delivery delay<br /><em>make sense.</em></h1>
            <p className="story-description">A clearer view of what happened, where it happened, and what to tell the customer.</p>

            <div className="capability-list">
              <div className="capability-item">
                <span className="capability-icon"><Sparkles size={17} strokeWidth={1.7} /></span>
                <span><strong>AI-assisted investigations</strong><small>Connect shipment timelines to credible evidence.</small></span>
              </div>
              <div className="capability-item">
                <span className="capability-icon"><Radar size={17} strokeWidth={1.7} /></span>
                <span><strong>Regional disruption monitoring</strong><small>Surface weather, road and local event signals.</small></span>
              </div>
              <div className="capability-item">
                <span className="capability-icon"><ShieldCheck size={17} strokeWidth={1.7} /></span>
                <span><strong>Evidence-based explanations</strong><small>Keep customer updates grounded in what is known.</small></span>
              </div>
            </div>
          </div>

          <div className="story-bottom">
            <span className="restricted-note"><ShieldCheck size={14} /> AUTHORIZED PERSONNEL ONLY</span>
            <span className="story-coordinates">OPERATIONS INTELLIGENCE <i /></span>
          </div>
        </div>
      </section>

      <section className="form-panel" aria-label="Account access">
        <div className="form-topline">
          <Brand compact />
          <div className="login-top-actions"><span className="access-note"><span className="status-dot" /> SECURE WORKSPACE</span><ThemeToggle /></div>
        </div>

        <div className="form-wrap" key={screen}>
          {screen === 'login' && (
            <>
              <div className="form-heading">
                <p className="eyebrow form-eyebrow">WELCOME BACK</p>
                <h2>
                  {role === 'team'
                    ? <>Sign in to<br /><span>your workspace.</span></>
                    : isNewCustomer
                      ? <>Create your<br /><span>customer account.</span></>
                      : <>Access your<br /><span>deliveries.</span></>}
                </h2>
                <p className="form-subtitle">
                  {role === 'team'
                    ? 'Use your organization credentials to open the logistics workspace.'
                    : isNewCustomer
                      ? 'Register with your email to verify via OTP and access your portal.'
                      : 'Enter your email address—we will send a one-time OTP to verify and show all your orders.'}
                </p>
              </div>

              <div className="login-role-picker" role="group" aria-label="Choose account type">
                <button type="button" className={role === 'team' ? 'role-selected' : ''} aria-pressed={role === 'team'} onClick={() => { setRole('team'); setIsNewCustomer(false); resetFormState() }}><ShieldCheck size={15} /><span>Logistics team</span></button>
                <button type="button" className={role === 'customer' ? 'role-selected' : ''} aria-pressed={role === 'customer'} onClick={() => { setRole('customer'); resetFormState() }}><UserRound size={15} /><span>Customer</span></button>
              </div>

              {role === 'customer' && (
                <div style={{ display: 'flex', gap: '8px', marginBottom: '1rem' }}>
                  <button
                    type="button"
                    onClick={() => { setIsNewCustomer(false); resetFormState() }}
                    style={{
                      flex: 1, padding: '8px 10px', borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                      border: !isNewCustomer ? '1.5px solid #92582b' : '1px solid #dfd5cc',
                      background: !isNewCustomer ? '#fbf4ec' : '#ffffff',
                      color: !isNewCustomer ? '#6b3b17' : '#6b5a50',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    }}
                  >
                    <KeyRound size={13} /> Sign in with OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsNewCustomer(true); resetFormState() }}
                    style={{
                      flex: 1, padding: '8px 10px', borderRadius: '8px', fontSize: '12px', fontWeight: 600, cursor: 'pointer',
                      border: isNewCustomer ? '1.5px solid #92582b' : '1px solid #dfd5cc',
                      background: isNewCustomer ? '#fbf4ec' : '#ffffff',
                      color: isNewCustomer ? '#6b3b17' : '#6b5a50',
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    }}
                  >
                    <UserPlus size={13} /> New user? Create account
                  </button>
                </div>
              )}

              <form onSubmit={handleLogin} noValidate>
                {role === 'customer' && isNewCustomer && !otpSent && (
                  <>
                    <FormField
                      label="Full name"
                      icon={<UserRound size={17} strokeWidth={1.8} />}
                      name="customer-name"
                      type="text"
                      autoComplete="name"
                      placeholder="e.g. Ananya Krishnan"
                      value={customerName}
                      onChange={(event) => setCustomerName(event.target.value)}
                      required={true}
                    />
                    <FormField
                      label="Mobile number (10 digits, optional)"
                      icon={<Phone size={17} strokeWidth={1.8} />}
                      name="customer-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      autoComplete="tel"
                      placeholder="10-digit mobile number"
                      value={customerPhone}
                      onChange={(event) => setCustomerPhone(event.target.value.replace(/\D/g, '').slice(0, 10))}
                      error={phoneError}
                      required={false}
                    />
                  </>
                )}

                {(!otpSent || role === 'team') && (
                  <FormField
                    label={role === 'team' ? 'Work email' : 'Email address'}
                    icon={<Mail size={17} strokeWidth={1.8} />}
                    name="email"
                    type="email"
                    autoComplete={role === 'team' ? 'username' : 'email'}
                    placeholder={role === 'team' ? 'name@company.com' : 'you@gmail.com'}
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    onBlur={() => setTouched((current) => ({ ...current, email: true }))}
                    error={emailError}
                    required={true}
                  />
                )}

                {role === 'customer' && otpSent && (
                  <>
                    {otpInfo && (
                      <div style={{ color: '#065f46', fontSize: '0.82rem', marginBottom: '0.85rem', background: '#ecfdf5', padding: '0.65rem 0.8rem', borderRadius: '0.5rem', border: '1px solid #a7f3d0' }}>
                        {otpInfo}
                      </div>
                    )}
                    <FormField
                      label="6-Digit Verification OTP"
                      icon={<KeyRound size={17} strokeWidth={1.8} />}
                      name="customer-otp"
                      type="text"
                      autoComplete="one-time-code"
                      placeholder="Enter 6-digit code"
                      value={otp}
                      onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      required={true}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.75rem', fontSize: '12px' }}>
                      <button type="button" className="text-link" onClick={() => { setOtpSent(false); setOtp(''); setApiError('') }}>
                        Change email
                      </button>
                      <button type="button" className="text-link" onClick={() => void handleSendOtp()} disabled={loading}>
                        Resend OTP
                      </button>
                    </div>
                  </>
                )}

                {role === 'team' && <>
                  <div className="password-label-row">
                    <span />
                    <button className="text-link" type="button" onClick={openRecovery}>Forgot password?</button>
                  </div>
                  <PasswordField
                    value={password}
                    error={passwordError}
                    onChange={setPassword}
                    onBlur={() => setTouched((current) => ({ ...current, password: true }))}
                  />
                </>}

                {role === 'team' && <label className="remember-row">
                  <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} />
                  <span className="custom-check" aria-hidden="true" />
                  <span>Remember me</span>
                </label>}

                {apiError && (
                  <div style={{ color: '#ef4444', fontSize: '0.875rem', marginBottom: '1rem', background: 'rgba(239, 68, 68, 0.1)', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                    {apiError}
                  </div>
                )}

                <button className="submit-button" type="submit" disabled={loading}>
                  <span>
                    {loading
                      ? (role === 'team' ? 'Opening workspace...' : otpSent ? 'Verifying OTP...' : 'Sending OTP...')
                      : role === 'team'
                        ? 'Sign in to logistics'
                        : otpSent
                          ? 'Verify OTP & Sign in'
                          : isNewCustomer
                            ? 'Create Account & Send OTP'
                            : 'Send OTP to Email'}
                  </span>
                  {loading ? <span className="button-spinner" aria-hidden="true" /> : <ArrowRight size={18} strokeWidth={1.8} />}
                </button>
              </form>

              <div className="roles-note">
                <span>{role === 'team' ? 'LOGISTICS TEAM ACCESS' : 'CUSTOMER PORTAL ACCESS'}</span>
                <p>{role === 'team' ? <>Administrator <i /> Support Agent <i /> Investigator</> : 'Email OTP verification · View all your previous orders & support tickets.'}</p>
              </div>
            </>
          )}

          {screen === 'recovery' && (
            <div className="state-panel">
              <button className="back-link" type="button" onClick={backToLogin}><ArrowLeft size={15} /> Back to sign in</button>
              <div className="state-icon"><Mail size={21} strokeWidth={1.7} /></div>
              <p className="eyebrow form-eyebrow">ACCOUNT RECOVERY</p>
              <h2>Reset your<br /><span>password.</span></h2>
              <p className="form-subtitle state-description">Enter your work email and we’ll prepare the next recovery step.</p>
              <form onSubmit={handleRecovery} noValidate>
                <FormField
                  label="Work email"
                  icon={<Mail size={17} strokeWidth={1.8} />}
                  name="recovery-email"
                  type="email"
                  autoComplete="email"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  onBlur={() => setTouched((current) => ({ ...current, email: true }))}
                  error={emailError}
                  required
                />
                <button className="submit-button recovery-button" type="submit"><span>Continue</span><ArrowRight size={18} /></button>
              </form>
            </div>
          )}

          {screen === 'recovery-confirmation' && (
            <div className="state-panel confirmation-panel">
              <div className="state-icon success-icon"><Check size={22} strokeWidth={2} /></div>
              <p className="eyebrow form-eyebrow">REQUEST READY</p>
              <h2>Check your<br /><span>recovery details.</span></h2>
              <p className="form-subtitle state-description">Your email passed validation. Password reset delivery will be available when an authentication service is connected.</p>
              <button className="submit-button recovery-button" type="button" onClick={backToLogin}><span>Return to sign in</span><ArrowRight size={18} /></button>
            </div>
          )}

          <div className="security-note"><span className="security-icon"><ShieldCheck size={15} /></span><span>Access is restricted to authorized personnel.</span></div>
        </div>

        <footer className="form-footer">
          <span>Regional AI Logistics Intelligence Platform</span>
          <span className="footer-version">SECURE ACCESS</span>
        </footer>
      </section>
    </main>
  )
}
