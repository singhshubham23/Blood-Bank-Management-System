import React, { useContext } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";

export default function Home() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();

  const handleStart = () => {
    if (!user) return navigate("/register");
    if (user.role === "admin") return navigate("/admin/dashboard");
    if (user.role === "organisation" || user.role === "hospital")
      return navigate("/org/dashboard");
    navigate("/dashboard");
  };

  return (
    <div className="home-page">
      <section className="home-hero">
        <div className="home-hero-glow" aria-hidden="true" />
        <div className="home-hero-inner">
          <div className="home-hero-copy home-reveal home-reveal-copy">
            <span className="home-eyebrow"><i className="bi bi-heart-pulse-fill" /> CARE THAT CONNECTS US</span>
            <h1>One community.<br /><span>Second chances, together.</span></h1>
            <p>
              Make it easier to find blood, offer support, and bring donors and
              care teams together when every moment matters.
            </p>
            <div className="home-hero-actions">
              {!user ? (
                <>
                  <Link className="home-primary-action" to="/register">Join the community <i className="bi bi-arrow-right" /></Link>
                  <Link className="home-secondary-action" to="/login">Sign in</Link>
                </>
              ) : (
                <button onClick={handleStart} className="home-primary-action">Go to your workspace <i className="bi bi-arrow-right" /></button>
              )}
            </div>
            <div className="home-trust-row">
              <span><i className="bi bi-shield-check" /> Community-led care</span>
              <span><i className="bi bi-lightning-charge" /> Real-time coordination</span>
            </div>
          </div>
          <div className="home-hero-art home-reveal home-reveal-art" aria-hidden="true">
            <div className="home-art-ring home-art-ring-one" />
            <div className="home-art-ring home-art-ring-two" />
            <img
              className="home-donation-visual"
              src="/hero.png"
              alt="Hands holding a blood donation bag, with messages about saving lives and community impact"
            />
            <div className="home-art-float home-art-float-top"><i className="bi bi-heart-fill" /> Every donation matters</div>
            <div className="home-art-float home-art-float-bottom"><i className="bi bi-people-fill" /> Care, together</div>
          </div>
        </div>
      </section>

      <section className="home-content">
        <div className="home-section-intro">
          <span className="home-section-kicker">A BETTER WAY TO SHOW UP</span>
          <h2>Small actions. Meaningful impact.</h2>
          <p>Find the tools you need to support your community, all in one place.</p>
        </div>
        <div className="home-feature-grid">
          {[
            { icon: "bi-droplet-half", title: "Know what’s available", desc: "See blood inventory and availability with clear, up-to-date information.", tone: "rose", link: "/global-inventory", action: "Explore inventory" },
            { icon: "bi-arrow-left-right", title: "Coordinate with confidence", desc: "Submit and follow requests through a straightforward, transparent process.", tone: "amber", link: "/register", action: "Get started" },
            { icon: "bi-geo-alt", title: "Find nearby care", desc: "Locate nearby blood banks and hospital services when you need them.", tone: "plum", link: "/nearby-help", action: "Find a facility" },
          ].map((feature) => (
            <Link to={feature.link} key={feature.title} className="home-feature-card">
              <span className={`home-feature-icon ${feature.tone}`}><i className={`bi ${feature.icon}`} /></span>
              <h3>{feature.title}</h3>
              <p>{feature.desc}</p>
              <span className="home-feature-link">{feature.action} <i className="bi bi-arrow-up-right" /></span>
            </Link>
          ))}
        </div>

        <section className="home-process">
          <div className="home-process-heading">
            <span className="home-section-kicker">GETTING STARTED</span>
            <h2>Support, made simple.</h2>
            <p>Each step brings people and care teams closer together.</p>
          </div>
          <div className="home-process-steps">
            {[
              ["01", "Create your account", "Join as a community member or care organization."],
              ["02", "Share what’s needed", "Make a donation or submit a blood request."],
              ["03", "Coordinate care", "Organizations review requests and manage availability."],
            ].map(([number, title, description]) => (
              <article className="home-process-step" key={number}>
                <span>{number}</span><h3>{title}</h3><p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="home-join-card">
          <div>
            <span className="home-section-kicker">SHOW UP FOR SOMEONE</span>
            <h2>Be there when your community needs you.</h2>
            <p>Join donors and care teams working together to make blood support easier to find.</p>
          </div>
          {!user ? (
            <Link to="/register" className="home-primary-action">Join BloodBank <i className="bi bi-arrow-right" /></Link>
          ) : (
            <button onClick={handleStart} className="home-primary-action">Open your workspace <i className="bi bi-arrow-right" /></button>
          )}
        </section>
      </section>

      <footer className="home-footer">
        <Link to="/" className="home-footer-brand"><i className="bi bi-droplet-fill" /> BloodBank</Link>
        <span>Helping communities care for one another.</span>
        <a href="tel:108"><i className="bi bi-telephone" /> Emergency? Call 108</a>
      </footer>
    </div>
  );
}
