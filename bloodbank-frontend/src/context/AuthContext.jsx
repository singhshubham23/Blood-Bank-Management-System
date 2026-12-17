import React, { createContext, useState, useEffect, useRef } from "react";
import api from "../api/axios";

export const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("user");
    return saved ? JSON.parse(saved) : null;
  });

  const [token, setToken] = useState(() => localStorage.getItem("token"));
  const [loadingAuth, setLoadingAuth] = useState(true);
  const profileRequestToken = useRef(null);

  useEffect(() => {
    if (token) {
      api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    } else {
      delete api.defaults.headers.common["Authorization"];
    }
  }, [token]);

  useEffect(() => {
    const handleUnauthorized = () => {
      setToken(null);
      setUser(null);
      setLoadingAuth(false);
      profileRequestToken.current = null;
      delete api.defaults.headers.common["Authorization"];
    };
    window.addEventListener("bloodbank:unauthorized", handleUnauthorized);
    return () => window.removeEventListener("bloodbank:unauthorized", handleUnauthorized);
  }, []);

  const fetchProfile = async () => {
    if (!token) {
      setLoadingAuth(false);
      return;
    }

    // Avoid duplicate /auth/me calls when login updates the token and the
    // token effect runs at the same time (especially in React Strict Mode).
    if (profileRequestToken.current === token) return;
    profileRequestToken.current = token;

    try {
      const res = await api.get("/auth/me");

      // Save ONLY actual user object
      const actualUser = res.data.user;
      setUser(actualUser);
      localStorage.setItem("user", JSON.stringify(actualUser));
    } catch (err) {
      if (err?.response?.status === 401) {
        setToken(null);
        setUser(null);
        localStorage.removeItem("token");
        localStorage.removeItem("user");
        delete api.defaults.headers.common["Authorization"];
      } else {
        console.error("Profile fetch failed:", err);
      }
    } finally {
      setLoadingAuth(false);
      if (profileRequestToken.current === token) {
        profileRequestToken.current = null;
      }
    }
  };

  useEffect(() => {
    fetchProfile();
  }, [token]);

  const login = async (email, password) => {
    try {
      const res = await api.post("/auth/login", { email, password });

      const newToken = res.data.token;
      if (!newToken) throw new Error("Login response did not contain an authentication token.");
      setLoadingAuth(true);
      setToken(newToken);
      localStorage.setItem("token", newToken);

      api.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;

      return true;
    } catch (err) {
      console.error("❌ Login failed:", err);
      throw err;
    }
  };

  const register = async (formData) => {
    try {
      await api.post("/auth/register", formData);
      return true;
    } catch (err) {
      console.error("❌ Register failed:", err);
      throw err;
    }
  };

  const logout = () => {
    setToken(null);
    setUser(null);

    localStorage.removeItem("token");
    localStorage.removeItem("user");

    delete api.defaults.headers.common["Authorization"];
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        token,
        login,
        register,
        logout,
        loadingAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
