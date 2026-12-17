import axios from "axios";

const configuredBaseURL = (import.meta.env.VITE_API_URL?.trim() || "http://localhost:5000/api").replace(/\/+$/, "");
const baseURL = /\/api$/i.test(configuredBaseURL)
  ? configuredBaseURL
  : `${configuredBaseURL}/api`;

const api = axios.create({
  baseURL,
  withCredentials: true,
});

// Request interceptor: attach token
api.interceptors.request.use((config) => {
  try {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Local storage can be unavailable in restricted browser contexts.
  }
  return config;
}, (err) => Promise.reject(err));

// Response interceptor: can handle global errors
api.interceptors.response.use((res) => res, (err) => {
  // Remove credentials when the backend rejects an expired/invalid session.
  if (err?.response?.status === 401) {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("bloodbank:unauthorized"));
    }
  }
  return Promise.reject(err);
});

export default api;
