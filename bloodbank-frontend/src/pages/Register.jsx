import React, { useContext, useState } from "react";
import AuthForm from "../components/AuthForm";
import { AuthContext } from "../context/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import authErrorMessage from "../utils/authErrorMessage";

export default function Register() {
  const { register } = useContext(AuthContext);
  const nav = useNavigate();
  const [errorMessage, setErrorMessage] = useState("");

  const handleRegister = async (data) => {
    setErrorMessage("");
    try {
      await register(data);
      alert("Registered successfully. Please login.");
      nav("/login");
    } catch (err) {
      setErrorMessage(authErrorMessage(err, "register"));
    }
  };

  return (
    <div className="auth-page auth-page-register">
      <div className="auth-shell">
        <section className="auth-story">
          <Link to="/" className="auth-brand"><i className="bi bi-droplet-fill" /> BloodBank</Link>
          <span className="auth-kicker">MAKE A DIFFERENCE</span>
          <h1>Good things happen<br />when we show up.</h1>
          <p>Create your account to connect with local donors, care organizations, and the people who make help possible.</p>
          <div className="auth-story-note"><i className="bi bi-heart-pulse" /> Your next step could help save a life</div>
        </section>
        <section className="auth-panel auth-panel-register">
          <div className="auth-panel-heading">
            <span className="auth-icon"><i className="bi bi-person-plus" /></span>
            <h2>Create your account</h2>
            <p>Tell us a little about yourself to get started.</p>
          </div>
          <AuthForm mode="register" onSubmit={handleRegister} error={errorMessage} />
          <div className="auth-switch">
            Already have an account? <Link to="/login">Sign in</Link>
          </div>
        </section>
      </div>
    </div>
  );
}
