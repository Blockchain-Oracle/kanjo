# Kanjo diagrams and banner

The README and static guide use the same exported diagram images in `apps/site/public/diagrams`. With Mermaid CLI installed globally and Google Chrome available, run from the repository root. The script loads Google Sans Flex from the web app before Mermaid measures the labels, and uses the v3 light and dark colours.

```sh
node .github/diagrams/render.mjs
```

The two banner images frame three real web app screens (crypto markets, the NVDAx chart and a draft payment request) beside the landing's headline. Check both appearances before publishing.
