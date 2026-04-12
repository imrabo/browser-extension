# Imrabo Test Run Checklist

Use this checklist during each regression run.

## Run Info

- Date:
- Tester:
- Provider:
- Model:
- Base URL:
- Debug mode:
- Allowlist entries:

## Checklist

- [ ] Casual input returns message with no execution.
- [ ] API GET action executes and renders response.
- [ ] Stringified JSON action is parsed and executed.
- [ ] Markdown JSON action is parsed and executed.
- [ ] Plain text fallback works.
- [ ] Invalid JSON never crashes UI.
- [ ] Dangerous methods require confirmation.
- [ ] Unknown domain blocked (when allowlist is configured).
- [ ] Large response does not freeze UI.
- [ ] Env var resolution works.
- [ ] Multi-step intent remains stable.
- [ ] Invalid method rejected safely.
- [ ] Empty output falls back safely.
- [ ] Thinking/executing states shown correctly.
- [ ] Duplicate send prevented.

## Results Table

| Case | Status (Pass/Fail) | Notes |
|------|---------------------|-------|
| 1 | | |
| 2 | | |
| 3 | | |
| 4 | | |
| 5 | | |
| 6 | | |
| 7 | | |
| 8 | | |
| 9 | | |
| 10 | | |
| 11 | | |
| 12 | | |
| 13 | | |
| 14 | | |
| 15 | | |

## Sign-Off

- Production ready for this run: Yes / No
- Blockers:
- Owner:
- Target fix date:
