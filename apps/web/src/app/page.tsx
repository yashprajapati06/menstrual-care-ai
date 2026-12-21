'use client';

import { useState } from 'react';
import Link from 'next/link';

const views = ['Calendar', 'History', 'Consultation'] as const;
const samplePeriods = [
  { dates: '21–25 October', flow: 'Moderate' },
  { dates: '18–22 September', flow: 'Light' },
  { dates: '20–24 August', flow: 'Moderate' },
];

export default function Home() {
  const [view, setView] = useState<(typeof views)[number]>('Calendar');

  return (
    <main>
      <header className="site-header">
        <a className="brand" href="/" aria-label="Menstrual Care AI home">
          <span className="brand-mark" aria-hidden="true">✿</span> Menstrual Care <strong>AI</strong>
        </a>
        <nav aria-label="Main navigation">
          <a href="#features">Features</a>
          <Link href="/login">Log in</Link>
        </nav>
      </header>

      <section className="hero homepage-entrance" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">Your cycle,<br /><em>in view.</em></h1>
          <p className="lead">Keep track of period dates and symptoms, see how your cycles change over time, and bring a clear summary to your next appointment.</p>
          <div className="hero-actions">
            <Link className="primary" href="/journal">Open my journal</Link>
            <a className="text-link" href="#preview">Explore the preview</a>
          </div>
        </div>

        <section className="preview" id="preview" aria-labelledby="preview-title">
          <div className="preview-heading">
            <h2 id="preview-title">Cycle journal</h2>
            <span>Sample data</span>
          </div>
          <div className="view-picker" role="group" aria-label="Journal view">
            {views.map((option) => (
              <button type="button" key={option} aria-pressed={option === view} onClick={() => setView(option)}>{option}</button>
            ))}
          </div>
          {view === 'Calendar' && (
            <div className="view">
              <h3>October 2026</h3>
              <div className="calendar">
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => <span key={index} className="weekday" aria-hidden="true">{day}</span>)}
                {Array.from({ length: 3 }, (_, index) => <span key={'space-' + index} aria-hidden="true" />)}
                {Array.from({ length: 31 }, (_, index) => {
                  const day = index + 1;
                  const recorded = day >= 21 && day <= 25;
                  return <span key={day} className={recorded ? 'recorded' : undefined} aria-label={recorded ? day + ', recorded period' : undefined}>{day}</span>;
                })}
              </div>
              <p className="legend"><span aria-hidden="true" /> Recorded period</p>
            </div>
          )}
          {view === 'History' && (
            <div className="view">
              <h3>Recent entries</h3>
              <ul className="entries">
                {samplePeriods.map((period) => <li key={period.dates}><strong>{period.dates}</strong><span>{period.flow} flow</span></li>)}
              </ul>
            </div>
          )}
          {view === 'Consultation' && (
            <div className="view">
              <h3>Sample consultation summary</h3>
              <dl className="entries">
                <div><dt>Reporting period</dt><dd>Aug–Oct 2026</dd></div>
                <div><dt>Periods recorded</dt><dd>3</dd></div>
                <div><dt>Latest entry</dt><dd>21–25 October</dd></div>
              </dl>
              <p className="summary-note">An example of the dates and observations you could bring to an appointment.</p>
            </div>
          )}
        </section>
      </section>

      <section id="features" className="features" aria-labelledby="features-title">
        <h2 id="features-title">What we’re building</h2>
        <div className="feature-grid">
          <article><h3>Period and symptom tracking</h3><p>Record dates, flow and symptoms together so you can find them again when you need them.</p></article>
          <article><h3>Cycle patterns</h3><p>Compare recorded cycles and see where missing entries limit the picture.</p></article>
          <article><h3>Consultation reports</h3><p>Bring a summary of your recorded history to a healthcare appointment.</p></article>
        </div>
      </section>
      <footer><span>Menstrual Care AI</span><span>Local prototype · Synthetic preview data</span></footer>
    </main>
  );
}
