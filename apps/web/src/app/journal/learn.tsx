export function Learn() {
  return (
    <section id="learn" className="journal-card journal-section" aria-labelledby="learn-heading">
      <h2 id="learn-heading">Learn &amp; help</h2>
      <details><summary>How do I record daily flow?</summary>
        <p>Open <a href="#cycle-calendar">Calendar</a>, select the day and pick a flow level. Choose <strong>None</strong> to record that there was no bleeding. Choose <strong>Not recorded</strong> to remove that day’s flow entry.</p>
      </details>
      <details><summary>How does the journal count cycle length?</summary>
        <p>It counts the days from one recorded period start to the next. Period duration counts the days of bleeding, including the saved start and end dates. <a href="https://www.nhs.uk/symptoms/irregular-periods/" rel="noreferrer">NHS guide to cycle timing</a></p>
      </details>
      <details><summary>What does the next period estimate mean?</summary>
        <p>The range uses recent recorded gaps to help with planning. Missing entries and changing gaps can make it unreliable. It does not estimate ovulation or assess whether you have a health condition.</p>
      </details>
      <details><summary>How do I share a report?</summary>
        <p>In <a href="#consultation-report">Reports</a>, choose the dates, review the preview, and opt in to creating a link. You can revoke the link later. Files already downloaded stay with the recipient. A localhost link only works on this device.</p>
      </details>
    </section>
  );
}
