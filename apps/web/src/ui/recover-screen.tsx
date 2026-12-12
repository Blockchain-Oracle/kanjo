export function RecoverScreen() {
  return (
    <main className="stack desk-narrow" style={{ padding: 24, margin: '12vh auto' }}>
      <h1 className="title">This screen couldn’t load</h1>
      <p className="body-sm">Reload to try again. If you just approved a payment, check Activity before paying again.</p>
      <button className="button" onClick={() => window.location.reload()}>
        Reload
      </button>
      <a className="button secondary" href="/">
        Go home
      </a>
    </main>
  )
}
