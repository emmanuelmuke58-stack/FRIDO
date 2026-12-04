import React from 'react';
import { useNavigate, useLocation, NavLink } from 'react-router-dom';
import { auth } from '@/src/lib/firebase';
import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { ShieldCheck, ArrowLeft, LogIn } from 'lucide-react';
import { useSettings } from '@/src/lib/SettingsContext';
import { useLanguage } from '@/src/lib/LanguageContext';

export function AdminPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { settings } = useSettings();
  const { t } = useLanguage();
  const [loading, setLoading] = React.useState(true);
  const [signingIn, setSigningIn] = React.useState(false);
  const [errorKey, setErrorKey] = React.useState<string>('');
  const [rawError, setRawError] = React.useState<string>('');

  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    const reason = params.get('error');
    if (reason === 'unverified') {
      setErrorKey('auth.unverifiedErr');
      setRawError('');
    } else if (reason === 'suspended') {
      setErrorKey('auth.suspendedErr');
      setRawError('');
    } else if (reason === 'unauthorized') {
      setErrorKey('auth.unauthorizedErr');
      setRawError('');
    }
  }, [location.search]);

  React.useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (u) => {
      if (u) {
        if (!u.emailVerified) {
          await auth.signOut().catch(() => {});
          setErrorKey('auth.unverifiedErr');
          setRawError('');
          setLoading(false);
          return;
        }
        navigate('/admin', { replace: true });
      } else {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [navigate]);

  const handleLogin = async () => {
    setSigningIn(true);
    setErrorKey('');
    setRawError('');
    try {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      if (!cred.user.emailVerified) {
        await auth.signOut().catch(() => {});
        setErrorKey('auth.unverifiedBeforeSignIn');
        setSigningIn(false);
        return;
      }
      navigate('/admin', { replace: true });
    } catch (e: any) {
      console.error(e);
      if (e?.code === 'auth/popup-blocked') {
        setErrorKey('auth.popupBlocked');
      } else if (e?.message) {
        setRawError(e.message);
      } else {
        setErrorKey('auth.signInFailed');
      }
      setSigningIn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full"/>
      </div>
    );
  }

  const displayError = errorKey ? t(errorKey) : rawError;
  const staffNote = t('auth.googleStaffNote', { email: 'emmanuelmuke58@gmail.com' });
  const staffNoteParts = staffNote.split('emmanuelmuke58@gmail.com');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-2xl sm:rounded-3xl shadow-xl shadow-blue-900/5 border border-slate-100 p-6 sm:p-8 md:p-10 text-center space-y-6 sm:space-y-8 min-w-0">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 bg-[#083D91] rounded-full flex items-center justify-center p-2 shadow-lg">
            <img src={settings.logoUrl} alt={t('common.appName')} className="w-full h-full object-contain"/>
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[#102B4E]">{t('auth.portalTitle')}</h1>
            <p className="text-sm text-slate-500 mt-1">
              {t('auth.managementSubtitle', { name: settings.websiteName })}
            </p>
          </div>
        </div>

        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 text-left flex items-start gap-3 min-w-0">
          <ShieldCheck className="text-teal-600 flex-shrink-0 mt-0.5" size={20} />
          <div className="text-xs text-slate-600 leading-relaxed min-w-0 break-words">
            {staffNoteParts.length > 1 ? (
              <>
                {staffNoteParts[0]}
                <span className="font-bold text-[#102B4E] break-all">emmanuelmuke58@gmail.com</span>
                {staffNoteParts[1]}
              </>
            ) : (
              staffNote
            )}
          </div>
        </div>

        {displayError && (
          <div className="p-3 bg-red-50 border border-red-100 text-red-600 text-xs font-medium rounded-xl">
            {displayError}
          </div>
        )}

        <button
          onClick={handleLogin}
          disabled={signingIn}
          className="min-h-[48px] w-full bg-[#083D91] hover:bg-[#07366D] text-white py-3.5 sm:py-4 px-6 rounded-2xl font-bold flex items-center justify-center gap-3 shadow-lg shadow-blue-900/20 transition-all active:scale-95 disabled:opacity-50">
          {signingIn ? (
            <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full"/>
          ) : (
            <LogIn size={20} />
          )}
          {signingIn ? t('auth.signingIn') : t('auth.googleSignInBtn')}
        </button>

        <NavLink to="/" className="min-h-[44px] inline-flex items-center gap-2 text-xs font-bold text-slate-400 hover:text-[#083D91] transition-colors">
          <ArrowLeft size={14} /> {t('auth.returnPublic')}
        </NavLink>
      </div>
    </div>
  );
}
