# MoneyLens AI v18 portable source
Source commit: e8e3576aa38768c5f2a33dcba5c047a6c4c001ba
Published app: https://moneylens-spend-review.quirkymangrove16.chatgpt.site
This is a static HTML/CSS/JavaScript application. No npm install is required for serving it.
Run from the extracted MoneyLens_AI directory:
    python -m http.server 8000 --directory dist
Open http://localhost:8000/
For local fixture: use the app’s sample CSV; the fixture contains synthetic data.
Gmail OAuth is testing-only; no API key or client secret is included.
n8n and a secure backend synchronization endpoint are not implemented.
The archive contains the committed app files and household test, but excludes the Site hosting identity and .git history.
