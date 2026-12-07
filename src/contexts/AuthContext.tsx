import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api, ApiError, ApiUser, getToken, setToken } from '@/lib/api';

interface AuthContextValue {
  user: ApiUser | null;
  loading: boolean;
  signUp: (username: string, password: string) => Promise<{ error: string | null; loggedIn: boolean }>;
  signIn: (username: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const translateAuthError = (e: unknown): string => {
  const code = e instanceof ApiError ? e.code : '';
  switch (code) {
    case 'invalid_credentials': return 'اسم المستخدم أو كلمة المرور غير صحيحة، تحقق من بياناتك وحاول مجدداً.';
    case 'username_taken': return 'اسم المستخدم مسجّل مسبقاً، جرّب اسماً آخر أو سجّل دخولك.';
    case 'weak_password': return 'كلمة المرور يجب أن تكون 6 أحرف على الأقل.';
    case 'invalid_username': return 'اسم المستخدم يجب أن يكون بين 3 و20 حرفاً (أحرف إنجليزية، أرقام، أو شرطة سفلية)';
    case 'rate_limited': return 'عدد المحاولات تجاوز الحد المسموح، انتظر قليلاً ثم حاول مجدداً.';
    case 'network': return 'تعذّر الاتصال بالخادم، تحقق من اتصالك بالإنترنت.';
    default: return 'حدث خطأ غير متوقع، حاول مجدداً.';
  }
};

type AuthResponse = { token: string; user: ApiUser };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { setLoading(false); return; }
    api<{ user: ApiUser }>('/auth/me')
      .then(({ user }) => setUser(user))
      .catch((e) => {
        // رمز منتهٍ أو غير صالح → تسجيل خروج. أما انقطاع الشبكة فنُبقي الرمز
        if (e instanceof ApiError && e.status === 401) setToken(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const authenticate = async (path: string, username: string, password: string) => {
    const res = await api<AuthResponse>(path, { method: 'POST', body: { username, password } });
    setToken(res.token);
    setUser(res.user);
  };

  const signUp = async (username: string, password: string) => {
    try {
      await authenticate('/auth/signup', username, password);
      return { error: null, loggedIn: true };
    } catch (e) {
      return { error: translateAuthError(e), loggedIn: false };
    }
  };

  const signIn = async (username: string, password: string) => {
    try {
      await authenticate('/auth/login', username, password);
      return { error: null };
    } catch (e) {
      return { error: translateAuthError(e) };
    }
  };

  const signOut = async () => {
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
