function PlanCard({ name, price, featured }: { name: string, price: string, featured?: boolean }) {
  return (
    <article style={{ padding: 24, borderRadius: 16, background: featured ? '#111' : '#f4f4f5', color: featured ? '#fff' : '#111', display: 'flex', flexDirection: 'column', gap: 8 }}>
      <h2 style={{ margin: 0 }}>{name}</h2>
      <p style={{ fontSize: 32, fontWeight: 700, margin: 0 }}>{price}</p>
      <button type="button" style={{ height: 40, border: 0, borderRadius: 8, background: '#00dc82', fontWeight: 600 }}>
        Choose
        {' '}
        {name}
      </button>
    </article>
  )
}

export function App() {
  return (
    <main style={{ maxWidth: 960, margin: '0 auto', padding: '48px 24px', fontFamily: 'system-ui, sans-serif' }}>
      <header>
        <h1>Pricing</h1>
        <p>Press ⌘ C F to open Pintell, or ⌥ + click anything.</p>
      </header>
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        <PlanCard name="Starter" price="$0" />
        <PlanCard name="Pro" price="$12" featured />
        <PlanCard name="Team" price="$40" />
      </section>
    </main>
  )
}
