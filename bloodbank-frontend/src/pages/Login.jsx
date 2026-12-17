import React, { useContext } from "react";
import AuthForm from "../components/AuthForm";
import { AuthContext } from "../context/AuthContext";
import { useNavigate, Link } from "react-router-dom";

export default function Login() {
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleLogin = async ({ email, password }) => {
    try {
      await login(email, password);
      navigate("/dashboard");
    } catch (err) {
      alert(err?.response?.data?.error || "Login failed");
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <section className="auth-story">
          <Link to="/" className="auth-brand"><i className="bi bi-droplet-fill" /> BloodBank</Link>
          <span className="auth-kicker">WELCOME BACK</span>
          <h1>Your community<br />is counting on you.</h1>
          <p>Sign in to manage requests, check availability, and stay connected to the care happening around you.</p>
          <div className="auth-story-note"><i className="bi bi-shield-check" /> A safer way to coordinate community care</div>
        </section>
        <section className="auth-panel">
          <div className="auth-panel-heading">
            <span className="auth-icon"><i className="bi bi-person-check" /></span>
            <h2>Sign in to BloodBank</h2>
            <p>Enter your details to continue to your account.</p>
          </div>
          <AuthForm mode="login" onSubmit={handleLogin} />
          <div className="auth-switch">
            New to BloodBank? <Link to="/register">Create an account</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
