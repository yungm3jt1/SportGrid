// Tymczasowa strona startowa (Agent 2) — Agent 1 zastępuje ją właściwym UI.
export default function Home() {
  return (
    <main style={{ fontFamily: "system-ui", padding: 24, maxWidth: 720 }}>
      <h1>SPORTGRID</h1>
      <p>Backend API v1 działa pod <code>/api/v1</code>. Dane są syntetyczne (demo) — nie są danymi MOSiR.</p>
      <ul>
        <li><a href="/api/v1/meta">/api/v1/meta</a> — pochodzenie danych</li>
        <li><a href="/api/v1/facilities">/api/v1/facilities</a> — obiekty</li>
      </ul>
    </main>
  );
}
