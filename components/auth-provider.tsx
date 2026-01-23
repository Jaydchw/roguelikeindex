"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  ReactNode,
} from "react";
import { LoginModal } from "@/components/ui/login-modal";

interface UserStats {
  favorites: number;
  owned: number;
  reviews: number;
}

interface User {
  id: string;
  email: string;
  name: string | null;
  stats: UserStats;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  openLoginModal: () => void;
  requireAuth: (action: () => void) => void;
  refreshUser: () => void;
  updateUserStats: (updates: Partial<UserStats>) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const pendingActionRef = useRef<(() => void) | null>(null);
  const initialFetchDoneRef = useRef(false);

  useEffect(() => {
    if (initialFetchDoneRef.current) return;
    initialFetchDoneRef.current = true;

    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        setUser(data.user);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (user && pendingActionRef.current) {
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      action();
    }
  }, [user]);

  const openLoginModal = useCallback(() => setIsModalOpen(true), []);

  const requireAuth = useCallback(
    (action: () => void) => {
      if (user) {
        action();
      } else {
        pendingActionRef.current = action;
        openLoginModal();
      }
    },
    [user, openLoginModal]
  );

  const refreshUser = useCallback(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((data) => {
        setUser(data.user);
      })
      .catch(console.error);
  }, []);

  const updateUserStats = useCallback((updates: Partial<UserStats>) => {
    setUser((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        stats: {
          ...prev.stats,
          ...updates,
        },
      };
    });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        openLoginModal,
        requireAuth,
        refreshUser,
        updateUserStats,
      }}
    >
      {children}
      <LoginModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          if (!user) pendingActionRef.current = null;
        }}
      />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
