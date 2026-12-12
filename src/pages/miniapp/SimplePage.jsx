import { Link } from "react-router-dom";

export default function SimplePage({ title, description }) {
  return (
    <section className="placeholder-page">
      <span className="placeholder-mark">✦</span>
      <p className="eyebrow">AYEN LOTTERY</p>
      <h1>{title}</h1>
      <p className="muted">{description}</p>
      <Link className="text-link" to="/">
        Back to home →
      </Link>
    </section>
  );
}
