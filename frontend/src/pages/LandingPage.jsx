import {
  ArrowRight,
  CheckCircle2,
  ShoppingBag,
  ShoppingCart,
  Boxes,
  Users,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { navigate } from '../route.js';
import './landing.css';

const CURRENT_YEAR = new Date().getFullYear();

const CAPABILITIES = [
  {
    Icon: ShoppingBag,
    title: 'Sales Lifecycle',
    desc: 'From Sales Orders to Deliveries, Invoices, Payments, and Returns — with automatic quantity tracking and safe revisions.',
  },
  {
    Icon: ShoppingCart,
    title: 'Purchase Operations',
    desc: 'End-to-end supplier orders, goods receipts, bills, payments, and debit notes designed for clean procurement control.',
  },
  {
    Icon: Boxes,
    title: 'Inventory & Stock Moves',
    desc: 'Real-time multi-warehouse balances, moving-average valuation, adjustments, disposals, and transfers in one unified ledger.',
  },
  {
    Icon: Users,
    title: 'Customers & Suppliers',
    desc: 'Store unlimited contacts per company with a single primary contact auto-filling every order, delivery, and invoice.',
  },
  {
    Icon: ShieldCheck,
    title: 'Audit-Safe Revisions',
    desc: 'Never lose financial history. Submitted entries cancel and revise cleanly with linked /1, /2, /3 trails and offsetting reversals.',
  },
  {
    Icon: Building2,
    title: 'Dedicated Company Workspace',
    desc: 'Every company gets its own isolated workspace provisioned automatically at sign up, accessible from one simple login URL.',
  },
];

export default function LandingPage() {
  return (
    <div className="ec-site">
      <header className="ec-nav">
        <div className="ec-nav-inner">
          <a
            href="/"
            className="ec-brand"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
          >
            <span className="ec-brand-mark" aria-hidden="true">EC</span>
            <span>ERP Core</span>
          </a>

          <nav className="ec-nav-links" aria-label="Primary">
            <a href="#features" className="ec-nav-link">Features</a>
            <a href="#how-it-works" className="ec-nav-link">How It Works</a>
            <a href="#security" className="ec-nav-link">Security</a>
          </nav>

          <div className="ec-nav-actions">
            <button
              type="button"
              className="ec-btn ec-btn-ghost"
              onClick={() => navigate('/login')}
            >
              Login
            </button>
            <button
              type="button"
              className="ec-btn ec-btn-primary"
              onClick={() => navigate('/signup')}
            >
              Sign Up
            </button>
          </div>
        </div>
      </header>

      <section className="ec-hero">
        <div className="ec-hero-inner">
          <div>
            <div className="ec-eyebrow">Modern Business Operations Platform</div>
            <h1 className="ec-hero-title">
              Run your entire company from{' '}
              <span className="ec-hero-accent">one crisp ERP workspace</span>.
            </h1>
            <p className="ec-hero-sub">
              ERP Core brings Sales, Purchase, Inventory, Stock Moves, and multi-contact
              Customer &amp; Supplier management together — built for speed, accuracy, and
              complete data isolation for every company.
            </p>
            <div className="ec-hero-ctas">
              <button
                type="button"
                className="ec-btn ec-btn-primary ec-btn-lg"
                onClick={() => navigate('/signup')}
              >
                <span>Create Company Account</span>
                <ArrowRight size={17} />
              </button>
              <button
                type="button"
                className="ec-btn ec-btn-outline ec-btn-lg"
                onClick={() => navigate('/login')}
              >
                Login to Workspace
              </button>
            </div>
            <div className="ec-trust-row">
              <span className="ec-trust-item">
                <CheckCircle2 size={15} color="#10b981" />
                Instant company setup
              </span>
              <span className="ec-trust-item">
                <CheckCircle2 size={15} color="#10b981" />
                Isolated company data
              </span>
              <span className="ec-trust-item">
                <CheckCircle2 size={15} color="#10b981" />
                Audit-safe revisions
              </span>
            </div>
          </div>

          <div className="ec-preview-card" aria-hidden="true">
            <div className="ec-preview-top">
              <div className="ec-preview-dots">
                <span /><span /><span />
              </div>
              <span className="ec-preview-pill">ERP Core Workspace</span>
            </div>

            <div className="ec-preview-stats">
              <div className="ec-preview-stat">
                <div className="ec-preview-stat-label">Active Modules</div>
                <div className="ec-preview-stat-val">5 Core Suites</div>
              </div>
              <div className="ec-preview-stat">
                <div className="ec-preview-stat-label">Company Isolation</div>
                <div className="ec-preview-stat-val">100% Dedicated</div>
              </div>
            </div>

            <div className="ec-preview-list">
              <div className="ec-preview-row">
                <span>Sales Order → Delivery → Invoice</span>
                <span className="ec-preview-row-badge">Connected</span>
              </div>
              <div className="ec-preview-row">
                <span>Purchase Order → Receipt → Bill</span>
                <span className="ec-preview-row-badge">Connected</span>
              </div>
              <div className="ec-preview-row">
                <span>Unified Stock Moves &amp; Valuation</span>
                <span className="ec-preview-row-badge">Live</span>
              </div>
              <div className="ec-preview-row">
                <span>Team Access via One Login URL</span>
                <span className="ec-preview-row-badge">Ready</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="ec-section">
        <div className="ec-section-head">
          <h2 className="ec-section-title">Everything growing teams need, nothing they don’t</h2>
          <p className="ec-section-sub">
            Clean workflows crafted for daily operations across sales, procurement, warehouse
            stock, and master contacts.
          </p>
        </div>

        <div className="ec-grid-3">
          {CAPABILITIES.map(({ Icon, title, desc }) => (
            <article key={title} className="ec-card">
              <div className="ec-card-icon">
                <Icon size={20} />
              </div>
              <h3>{title}</h3>
              <p>{desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="how-it-works" className="ec-steps-band">
        <div className="ec-section">
          <div className="ec-section-head">
            <h2 className="ec-section-title">Up and running in three steps</h2>
            <p className="ec-section-sub">
              One simple platform URL for your entire organization — no complex setup required.
            </p>
          </div>

          <div className="ec-grid-3">
            <div className="ec-card">
              <span className="ec-step-num">1</span>
              <h3>Sign up your company</h3>
              <p>
                Enter your company name, owner details, and preferred currency to register your
                organization on ERP Core.
              </p>
            </div>
            <div className="ec-card">
              <span className="ec-step-num">2</span>
              <h3>Automatic workspace setup</h3>
              <p>
                ERP Core automatically creates a dedicated, isolated environment with default
                warehouses and all business modules ready.
              </p>
            </div>
            <div className="ec-card">
              <span className="ec-step-num">3</span>
              <h3>Invite team &amp; log in anywhere</h3>
              <p>
                Add team members from your Users page. Everyone signs in at the exact same URL
                and is routed straight to your company workspace.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="security" className="ec-section" style={{ paddingBottom: '48px' }}>
        <div className="ec-cta-box">
          <h2>Built for clarity, control, and company privacy</h2>
          <p>
            Start your dedicated ERP Core workspace today and manage Sales, Purchase,
            Inventory, Customers, and Suppliers in one fast, reliable system.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="ec-btn ec-btn-primary ec-btn-lg"
              onClick={() => navigate('/signup')}
            >
              <span>Get Started Free</span>
              <ArrowRight size={17} />
            </button>
            <button
              type="button"
              className="ec-btn ec-btn-outline ec-btn-lg"
              onClick={() => navigate('/login')}
            >
              Sign In
            </button>
          </div>
        </div>
      </section>

      <footer className="ec-footer">
        <div className="ec-footer-inner">
          <div className="ec-brand">
            <span className="ec-brand-mark" aria-hidden="true">EC</span>
            <span>ERP Core</span>
          </div>
          <span>© {CURRENT_YEAR} ERP Core · www.erpcore.com</span>
        </div>
      </footer>
    </div>
  );
}
