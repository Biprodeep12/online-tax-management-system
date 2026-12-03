import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { apiRequest, getToken, setToken, registerSessionExpiredHandler } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [assessmentYear, setAssessmentYear] = useState('AY 2026-27');
  const [availableYears, setAvailableYears] = useState([
    { assessment_year: 'AY 2026-27', financial_year: 'FY 2025-26', due_date: '2026-07-31' },
    { assessment_year: 'AY 2025-26', financial_year: 'FY 2024-25', due_date: '2025-07-31' },
  ]);
  const [toast, setToast] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sessionSecondsLeft, setSessionSecondsLeft] = useState(15 * 60);
  const lastInteractionRef = useRef(Date.now());

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const logout = useCallback(async (reason) => {
    try {
      if (getToken()) {
        await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
      }
    } finally {
      setToken(null);
      setUser(null);
      setNotifications([]);
      setUnreadCount(0);
      if (reason) showToast(reason, 'warning');
    }
  }, [showToast]);

  useEffect(() => {
    registerSessionExpiredHandler((msg) => {
      setUser(null);
      showToast(msg || 'Session expired after 15 minutes of inactivity.', 'warning');
    });
  }, [showToast]);

  const refreshNotifications = useCallback(async () => {
    if (!getToken()) return;
    try {
      const data = await apiRequest('/api/notices/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore
    }
  }, []);

  const refreshYears = useCallback(async () => {
    if (!getToken()) return;
    try {
      const data = await apiRequest('/api/tax/years');
      if (data.years?.length) setAvailableYears(data.years);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    async function bootstrap() {
      if (!getToken()) {
        setLoading(false);
        return;
      }
      try {
        const res = await apiRequest('/api/auth/me');
        setUser(res.user);
        await Promise.all([refreshNotifications(), refreshYears()]);
      } catch {
        setToken(null);
      } finally {
        setLoading(false);
      }
    }
    bootstrap();
  }, [refreshNotifications, refreshYears]);

  // 15-minute client inactivity tracker (FR-1.7)
  useEffect(() => {
    if (!user) return;
    const resetTimer = () => {
      lastInteractionRef.current = Date.now();
    };
    const events = ['mousemove', 'keydown', 'click', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));

    const interval = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - lastInteractionRef.current) / 1000);
      const remaining = Math.max(0, 15 * 60 - elapsedSec);
      setSessionSecondsLeft(remaining);
      if (remaining === 0) {
        logout('Session expired after 15 minutes of inactivity (FR-1.7).');
      }
    }, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
      clearInterval(interval);
    };
  }, [user, logout]);

  const loginSuccess = useCallback(
    async (token, loggedUser) => {
      setToken(token);
      setUser(loggedUser);
      lastInteractionRef.current = Date.now();
      setSessionSecondsLeft(15 * 60);
      await Promise.all([refreshNotifications(), refreshYears()]);
    },
    [refreshNotifications, refreshYears]
  );

  const markNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notices/notifications/read', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    setUnreadCount(0);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        assessmentYear,
        setAssessmentYear,
        availableYears,
        toast,
        showToast,
        loginSuccess,
        logout,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationsRead,
        sessionSecondsLeft,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
