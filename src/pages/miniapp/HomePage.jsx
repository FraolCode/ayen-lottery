
import { Link } from "react-router-dom";
import { demoContests, formatETB } from "@/data/demoContests";

export default function HomePage() {
  const featured = demoContests.find(
    (contest) => contest.status === "open"
  );

  const otherContests = demoContests
    .filter((contest) => contest.status === "open" && contest.id !== featured?.id)
    .slice(0, 2);

  return (
    <div className="home-page">

      {/* Welcome */}
      <section className="home-welcome">
        <div>
          <p className="eyebrow">WELCOME TO AYEN</p>
          <h1>
            Your luck.
            <br />
            <span>Your victory.</span>
          </h1>
          <p className="muted">
            Choose your favorite contest and get your lucky numbers.
          </p>
        </div>
      </section>

      {/* Jackpot banner */}
      <section className="jackpot-banner">
        <img
          src="/images/section/our-jackpot.png"
          alt="Golden jackpot treasure chest"
          className="jackpot-banner-image"
        />

        <div className="jackpot-banner-content">
          <span className="banner-label">THE NEXT BIG WIN</span>
          <h2>Are you feeling lucky?</h2>
          <p>One number could change everything.</p>

          <Link to="/contests" className="banner-button">
            Explore contests <span>→</span>
          </Link>
        </div>
      </section>

      {/* Wallet preview */}
      <Link to="/wallet" className="balance-card">
        <div>
          <p className="balance-label">YOUR WALLET BALANCE</p>
          <p className="balance-value">
            ETB <strong>—</strong>
          </p>
          <p className="balance-note">
            Your balance will appear after account setup.
          </p>
        </div>

        <span className="balance-icon">◈</span>
      </Link>

      {/* Featured contest */}
      {featured && (
        <section className="home-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">DON'T MISS OUT</p>
              <h2>Featured contest</h2>
            </div>
            <span className="live-indicator">
              <i /> Live
            </span>
          </div>

          <article className="featured-contest">
            <div className="featured-contest-art">
              <img
                src="/images/section/our-jackpot.png"
                alt="Jackpot prize artwork"
              />
              <span className="contest-tag">{featured.tag}</span>
              <span className="featured-art-caption">AYEN JACKPOT</span>
            </div>

            <div className="featured-contest-body">
              <h3>{featured.title}</h3>

              <p className="prize-label">GRAND PRIZE</p>
              <p className="prize-value">
                {formatETB(featured.prize)}
              </p>

              <div className="contest-meta">
                <span>{formatETB(featured.ticketPrice)} / number</span>
                <span>
                  {featured.sold.toLocaleString()} / {featured.total.toLocaleString()} sold
                </span>
              </div>

              <div className="progress-track">
                <span
                  style={{
                    width: `${(featured.sold / featured.total) * 100}%`,
                  }}
                />
              </div>

              <p className="draw-date">
                Draw date: {featured.drawDate}
              </p>

              <Link
                to={`/contest/${featured.id}`}
                className="primary-button"
              >
                Choose lucky numbers <span>→</span>
              </Link>
            </div>
          </article>
        </section>
      )}

      {/* Other active contests */}
      {otherContests.length > 0 && (
        <section className="home-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">MORE CHANCES TO WIN</p>
              <h2>Other contests</h2>
            </div>

            <Link to="/contests" className="view-all-link">
              View all →
            </Link>
          </div>

          <div className="contest-list">
            {otherContests.map((contest) => (
              <article className="small-contest-card" key={contest.id}>
                <div className="small-contest-icon">✦</div>

                <div className="small-contest-info">
                  <span className="contest-tag">{contest.tag}</span>
                  <h3>{contest.title}</h3>
                  <p>{formatETB(contest.prize)} prize</p>
                  <small>
                    Ticket: {formatETB(contest.ticketPrice)}
                  </small>
                </div>

                <Link
                  to={`/contest/${contest.id}`}
                  className="small-contest-arrow"
                  aria-label={`View ${contest.title}`}
                >
                  →
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}

      <Link to="/results" className="home-results-link">
  <span className="home-results-icon">🏆</span>
  <span>
    <strong>Draw Results</strong>
    <small>Check the latest winning numbers</small>
  </span>
  <span className="home-results-arrow">→</span>
</Link>

      <div className="home-bottom-note">
        <span>✦</span>
        <p>Choose your numbers. Your next chance starts here.</p>
      </div>

      <p className="demo-notice">
        Preview data only. Live contests and ticket information will come from Supabase.
      </p>
    </div>
  );
}
