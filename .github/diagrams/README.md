# Kanjo diagrams and banner

The README and static guide use the same exported diagram images in `apps/site/public/diagrams`. With Mermaid CLI and a Chromium browser available, run from the repository root.

```sh
for name in payment system; do
  for mode in light dark; do
    bg='#fafaf7'
    if [ "$mode" = dark ]; then bg='#050505'; fi
    mmdc -i ".github/diagrams/$name.mmd" -o "apps/site/public/diagrams/$name-$mode.png" -c ".github/diagrams/mermaid-$mode.json" -b "$bg" -s 2
  done
done
```

The two banner images use the actual landing page, including the Devnet receipt and market screen. Run the site and use `node .github/diagrams/render-banner.mjs http://localhost:3000` with Playwright Core and Google Chrome available. Check both appearances before publishing.
